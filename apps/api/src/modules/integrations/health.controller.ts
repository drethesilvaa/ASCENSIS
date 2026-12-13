import { ENGINE_VERSION, localDateFor, scoreAssessment, sourceAppName } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { Body, ConflictException, Controller, Delete, Get, HttpCode, Logger, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { toAthleteProfile } from '../progression/mappers.js';
import { ProgressionService } from '../progression/progression.service.js';
import { recomputeRecords } from '../progression/xp-sync.js';
import { DetectedActivitiesService } from './detected-activities.service.js';
import { emptyTally, HealthImportService, healthProvider, healthWorkoutSchema } from './health-import.service.js';

const provider = healthProvider;
const instant = z.iso.datetime({ offset: true });

const syncSchema = z.object({
  provider,
  /** Data types the athlete granted read access to, as reported by the device. */
  grantedScopes: z.array(z.string().max(80)).max(60).optional(),
  /**
   * Hold new sessions for the athlete to review (sent by app builds that have the
   * review screen, on routine syncs only: never on a first sync or a history re-read).
   */
  review: z.boolean().optional(),
  workouts: z.array(healthWorkoutSchema).max(500).default([]),
  samples: z
    .array(z.object({ externalId: z.string().min(1).max(200), kind: z.enum(['resting_hr', 'hrv_rmssd']), value: z.number(), measuredAt: instant, sourceApp: z.string().max(120).optional() }))
    .max(500)
    .default([]),
});

const connectionSchema = z.object({ status: z.enum(['connected', 'disconnected']), scopes: z.array(z.string().max(80)).max(60).optional() });
const preferencesSchema = z.object({ reviewImports: z.boolean() });
const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

/**
 * Server side of the Apple Health / Health Connect integration.
 *
 * The device reads the health platform (with the athlete's permission) and
 * posts what it found here. Imported records go through exactly the same
 * validation as manual ones, are deduplicated against everything already on
 * file, whatever its source, and are never treated as verified results.
 */
@Feature('health_sync')
@Controller('integrations/health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly imports: HealthImportService,
    private readonly detected: DetectedActivitiesService,
  ) {}

  @Get()
  async status(@CurrentUser() user: AuthUser) {
    const [connections, batches, imported] = await Promise.all([
      this.prisma.healthConnection.findMany({ where: { userId: user.id } }),
      this.prisma.syncBatch.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 10 }),
      this.prisma.activity.groupBy({ by: ['source'], where: { userId: user.id, deletedAt: null, source: { notIn: ['manual', 'live'] } }, _count: true }),
    ]);
    return { connections, recentSyncs: batches, importedCounts: imported.map((i) => ({ source: i.source, count: i._count })), detectedPending: await this.detected.count(user.id) };
  }

  /** Whether new sessions from this provider are held for review before they count. */
  @Patch(':provider')
  async setPreferences(@CurrentUser() user: AuthUser, @Param('provider', new ZodPipe(provider)) p: z.infer<typeof provider>, @Body(new ZodPipe(preferencesSchema)) body: z.infer<typeof preferencesSchema>) {
    return this.prisma.healthConnection.upsert({
      where: { userId_provider: { userId: user.id, provider: p } },
      create: { userId: user.id, provider: p, status: 'connected', reviewImports: body.reviewImports },
      update: { reviewImports: body.reviewImports },
    });
  }

  @Put(':provider')
  async setConnection(@CurrentUser() user: AuthUser, @Param('provider', new ZodPipe(provider)) p: z.infer<typeof provider>, @Body(new ZodPipe(connectionSchema)) body: z.infer<typeof connectionSchema>) {
    return this.prisma.healthConnection.upsert({
      where: { userId_provider: { userId: user.id, provider: p } },
      create: { userId: user.id, provider: p, status: body.status, scopes: body.scopes ? json(body.scopes) : undefined },
      update: { status: body.status, ...(body.scopes ? { scopes: json(body.scopes) } : {}) },
    });
  }

  /** Disconnect a provider. With `purge=true`, everything imported from it is removed and progression recalculated. */
  @HttpCode(200)
  @Delete(':provider')
  async disconnect(@CurrentUser() user: AuthUser, @Param('provider', new ZodPipe(provider)) p: z.infer<typeof provider>, @Query('purge') purge?: string) {
    await this.prisma.healthConnection.updateMany({ where: { userId: user.id, provider: p }, data: { status: 'disconnected' } });
    if (purge !== 'true') return { removed: 0 };
    await this.prisma.detectedActivity.deleteMany({ where: { userId: user.id, provider: p } });
    if (!(await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } }))) return { removed: 0 };

    const { value } = await this.progression.mutate(user.id, async (tx) => {
      const rows = await tx.activity.findMany({ where: { userId: user.id, source: p, deletedAt: null }, select: { id: true, localDate: true } });
      const ids = rows.map((r) => r.id);
      const keys = (await tx.recordEntry.findMany({ where: { activityId: { in: ids } }, select: { key: true } })).map((r) => r.key);
      await tx.assessment.deleteMany({ where: { userId: user.id, OR: [{ activityId: { in: ids } }, { source: 'wearable_import', activityId: null, externalId: { startsWith: `${p}:` } }] } });
      await tx.recordEntry.deleteMany({ where: { activityId: { in: ids } } });
      await tx.activity.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date() } });
      await tx.activityRoute.deleteMany({ where: { activityId: { in: ids } } });
      const changed = await recomputeRecords({ tx, userId: user.id }, keys);
      return { value: ids.length, trigger: { type: 'health_data_purged', ref: p, dates: [...new Set([...rows.map((r) => r.localDate), ...changed])] } };
    });
    return { removed: value };
  }

  @Post('sync')
  async sync(@CurrentUser() user: AuthUser, @Body(new ZodPipe(syncSchema)) body: z.infer<typeof syncSchema>) {
    if (!(await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } }))) throw new ConflictException('Create your character before syncing health data.');

    try {
      const { value } = await this.progression.mutate(user.id, async (tx) => {
      const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id } });
      const athlete = toAthleteProfile(profile);
      const tally = emptyTally(body.workouts.length + body.samples.length);
      const { summary, rejectedDetails, dates, recordKeys } = tally;
      const connection = await tx.healthConnection.findUnique({ where: { userId_provider: { userId: user.id, provider: body.provider } }, select: { reviewImports: true } });
      const review = body.review === true && (connection?.reviewImports ?? true);
      const now = new Date();

      // Oldest first, so duplicate detection and records see history in order.
      const workouts = [...body.workouts].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
      for (const raw of workouts) {
        // Strava writes a duplicate copy into Apple Health / Health Connect.
        // Keep this guard on the server as well as on the clients so older
        // app builds cannot re-import Strava sessions.
        if (sourceAppName(raw.sourceApp) === 'Strava') {
          summary.alreadyImported++;
          continue;
        }
        const w = this.imports.normalise(raw);
        // New sessions wait for the athlete ("We found 2 new activities"); everything else imports as before.
        if (review && (await this.detected.hold(tx, user.id, athlete, profile.utcOffsetMinutes, body.provider, w, tally, now))) continue;
        await this.imports.importWorkout(tx, user.id, athlete, profile.utcOffsetMinutes, body.provider, w, tally);
      }

      // Physiological samples: at most one per kind per day is kept as evidence.
      for (const s of [...body.samples].sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))) {
        const externalId = `${body.provider}:${s.externalId}`;
        if (await tx.assessment.findFirst({ where: { userId: user.id, externalId }, select: { id: true } })) {
          summary.alreadyImported++;
          continue;
        }
        const measuredAt = new Date(s.measuredAt);
        if (measuredAt.getTime() > Date.now() + 10 * 60_000) {
          summary.rejected++;
          continue;
        }
        const localDate = localDateFor(measuredAt, profile.utcOffsetMinutes);
        if (await tx.assessment.findFirst({ where: { userId: user.id, typeKey: s.kind, localDate, source: 'wearable_import', deletedAt: null }, select: { id: true } })) {
          summary.duplicates++;
          continue;
        }
        const scored = scoreAssessment(s.kind, s.value, { profile: athlete, source: 'wearable_import' });
        if (!scored.ok || scored.score === undefined) {
          summary.rejected++;
          if (rejectedDetails.length < 20) rejectedDetails.push({ externalId: s.externalId, issues: scored.issues });
          continue;
        }
        await tx.assessment.create({
          data: {
            userId: user.id, typeKey: s.kind, rawValue: s.value, unit: s.kind === 'resting_hr' ? 'bpm' : 'ms', score: scored.score, measuredAt, localDate,
            source: 'wearable_import', status: scored.status, externalId, note: s.sourceApp ? `Imported from ${sourceAppName(s.sourceApp)}` : 'Imported', engineVersion: ENGINE_VERSION,
          },
        });
        summary.samplesImported++;
        if (scored.status === 'flagged') summary.flagged++;
      }

      await tx.healthConnection.upsert({
        where: { userId_provider: { userId: user.id, provider: body.provider } },
        create: { userId: user.id, provider: body.provider, status: 'connected', scopes: body.grantedScopes ? json(body.grantedScopes) : undefined, lastSyncAt: new Date(), lastSummary: json(summary), lastError: null },
        update: { status: 'connected', lastSyncAt: new Date(), lastSummary: json(summary), lastError: null, ...(body.grantedScopes ? { scopes: json(body.grantedScopes) } : {}) },
      });
      await tx.syncBatch.create({ data: { userId: user.id, provider: body.provider, received: summary.received, imported: summary.imported + summary.samplesImported + summary.updated, duplicates: summary.duplicates + summary.alreadyImported, flagged: summary.flagged, rejected: summary.rejected } });

      const changed = await recomputeRecords({ tx, userId: user.id }, recordKeys);
      return { value: { summary, rejectedDetails }, trigger: { type: 'health_sync', ref: body.provider, dates: [...dates, ...changed] } };
      });
      return value;
    } catch (error) {
      this.logger.error(`Health sync failed for user=${user.id} provider=${body.provider}`, error instanceof Error ? error.stack : undefined);
      const message = 'Health sync failed. Try again later.';
      await this.prisma.healthConnection.upsert({
        where: { userId_provider: { userId: user.id, provider: body.provider } },
        create: { userId: user.id, provider: body.provider, status: 'connected', lastError: message },
        // A failed sync must not disconnect: apps only sync on their own while the status is `connected`.
        update: { lastError: message },
      });
      throw error;
    }
  }
}
