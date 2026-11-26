import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PhotoStorage, PhotoStore } from '../../common/photo-storage.js';
import { PrismaService } from '../../common/prisma.service.js';
import type { Env } from '../../config/env.js';

export interface MigrationReport { moved: number; failed: number; remaining: number }

/** The three photo tables and where each one's photos go in the bucket. */
export const PHOTO_KINDS = {
  activity: { table: 'activityPhoto', owner: 'userId', key: PhotoStore.keyFor },
  profile: { table: 'profilePhoto', owner: 'userId', key: PhotoStore.profileKey },
  guild: { table: 'guildPhoto', owner: 'guildId', key: PhotoStore.guildKey },
  organisation: { table: 'organisationPhoto', owner: 'organisationId', key: PhotoStore.organisationKey },
} as const;
export type PhotoKind = keyof typeof PHOTO_KINDS;

/** What the move needs from each photo table (the Prisma delegates all fit this). */
interface PhotoTable {
  findMany(args: { where: object; orderBy: object; take: number; select: object }): Promise<Record<string, unknown>[]>;
  updateMany(args: { where: object; data: { storageKey: string; data: null } }): Promise<{ count: number }>;
  count(args: { where: object }): Promise<number>;
}

/**
 * Move photos still held in Postgres into R2, oldest first: event photos,
 * profile pictures and guild photos.
 *
 * Safe to run again and again, and alongside live traffic: each photo is
 * uploaded, its size checked against the bytes in the database, and only then
 * is the row switched to the R2 key and its bytes dropped. A row that changed
 * meanwhile (replaced or deleted) is left alone and the upload is removed.
 */
export async function migratePhotosToR2(
  prisma: Partial<Record<(typeof PHOTO_KINDS)[PhotoKind]['table'], unknown>>,
  storage: PhotoStore,
  options: { batch?: number; limit?: number; dryRun?: boolean; kinds?: PhotoKind[]; log?: (line: string) => void } = {},
): Promise<MigrationReport> {
  if (!storage.enabled) throw new Error('R2 is not configured: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.');
  const { batch = 20, limit = Infinity, dryRun = false, kinds = Object.keys(PHOTO_KINDS) as PhotoKind[], log = () => undefined } = options;
  const pending = { storageKey: null, data: { not: null } } as const;
  const total: MigrationReport = { moved: 0, failed: 0, remaining: 0 };

  for (const kind of kinds) {
    const spec = PHOTO_KINDS[kind];
    const table = prisma[spec.table] as PhotoTable | undefined;
    if (!table) continue;
    const failedIds: string[] = [];
    let moved = 0;
    while (total.moved + moved + total.failed + failedIds.length < limit) {
      const rows = await table.findMany({
        where: { ...pending, id: { notIn: failedIds } },
        orderBy: { createdAt: 'asc' },
        take: Math.min(batch, limit - total.moved - moved - total.failed - failedIds.length),
        select: { id: true, [spec.owner]: true, data: true },
      });
      if (rows.length === 0) break;
      for (const row of rows) {
        const id = row.id as string;
        const key = spec.key(row[spec.owner] as string, id);
        const bytes = new Uint8Array(row.data as Uint8Array);
        if (dryRun) { log(`would move ${kind} photo ${id} (${bytes.length} bytes) to ${key}`); moved += 1; continue; }
        try {
          await storage.put(key, bytes);
          const size = await storage.size(key);
          if (size !== bytes.length) throw new Error(`size check failed: stored ${size}, expected ${bytes.length}`);
          const switched = await table.updateMany({ where: { id, storageKey: null }, data: { storageKey: key, data: null } });
          if (switched.count === 0) { await storage.delete(key); continue; }
          moved += 1;
        } catch (error) {
          failedIds.push(id);
          log(`failed ${kind} photo ${id}: ${String(error)}`);
        }
      }
      if (dryRun) break;
    }
    const remaining = await table.count({ where: pending });
    if (moved || failedIds.length) log(`${kind} photos: ${moved} moved, ${failedIds.length} failed, ${remaining} still in Postgres`);
    total.moved += moved;
    total.failed += failedIds.length;
    total.remaining += remaining;
  }
  return total;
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
