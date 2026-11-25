import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PhotoStorage, PhotoStore } from '../../common/photo-storage.js';
import { PrismaService } from '../../common/prisma.service.js';
import type { Env } from '../../config/env.js';
import type { PrismaClient } from '../../generated/prisma/client.js';

export interface MigrationReport { moved: number; failed: number; remaining: number }

/**
 * Move event photos still held in Postgres into R2, oldest first.
 *
 * Safe to run again and again, and alongside live traffic: each photo is
 * uploaded, its size checked against the bytes in the database, and only then
 * is the row switched to the R2 key and its bytes dropped. A row that changed
 * meanwhile (replaced or deleted) is left alone and the upload is removed.
 */
export async function migratePhotosToR2(
  prisma: Pick<PrismaClient, 'activityPhoto'>,
  storage: PhotoStore,
  options: { batch?: number; limit?: number; dryRun?: boolean; log?: (line: string) => void } = {},
): Promise<MigrationReport> {
  if (!storage.enabled) throw new Error('R2 is not configured: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.');
  const { batch = 20, limit = Infinity, dryRun = false, log = () => undefined } = options;
  const pending = { storageKey: null, data: { not: null } } as const;
  const failedIds: string[] = [];
  let moved = 0;

  while (moved + failedIds.length < limit) {
    const rows = await prisma.activityPhoto.findMany({
      where: { ...pending, id: { notIn: failedIds } },
      orderBy: { createdAt: 'asc' },
      take: Math.min(batch, limit - moved - failedIds.length),
      select: { id: true, userId: true, data: true },
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      const key = PhotoStore.keyFor(row.userId, row.id);
      const bytes = new Uint8Array(row.data!);
      if (dryRun) { log(`would move ${row.id} (${bytes.length} bytes) to ${key}`); moved += 1; continue; }
      try {
        await storage.put(key, bytes);
        const size = await storage.size(key);
        if (size !== bytes.length) throw new Error(`size check failed: stored ${size}, expected ${bytes.length}`);
        const switched = await prisma.activityPhoto.updateMany({ where: { id: row.id, storageKey: null }, data: { storageKey: key, data: null } });
        if (switched.count === 0) { await storage.delete(key); continue; }
        moved += 1;
      } catch (error) {
        failedIds.push(row.id);
        log(`failed ${row.id}: ${String(error)}`);
      }
    }
    if (dryRun) break;
    log(`moved ${moved} so far`);
  }
  const remaining = await prisma.activityPhoto.count({ where: pending });
  return { moved, failed: failedIds.length, remaining };
}

/** Once R2 is configured, quietly finish moving old photos after each start-up. */
@Injectable()
export class PhotoMigrationService implements OnApplicationBootstrap {
  private readonly logger = new Logger('PhotoMigration');
  constructor(private readonly prisma: PrismaService, private readonly storage: PhotoStorage, private readonly config: ConfigService<Env, true>) {}

  onApplicationBootstrap(): void {
    if (!this.storage.enabled || !this.config.get('R2_MIGRATE_ON_START', { infer: true }) || this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    // Let the server settle and answer health checks first.
    setTimeout(() => void this.run(), 30_000).unref();
  }

  private async run(): Promise<void> {
    try {
      const report = await migratePhotosToR2(this.prisma, this.storage, { log: (line) => this.logger.log(line) });
      if (report.moved || report.failed) this.logger.log(`R2 photo move: ${report.moved} moved, ${report.failed} failed, ${report.remaining} still in Postgres.`);
    } catch (error) {
      this.logger.error(`R2 photo move stopped: ${String(error)}`);
    }
  }
}
