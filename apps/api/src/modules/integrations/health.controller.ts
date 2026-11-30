import { correctedImportType, decodePolyline, ENGINE_VERSION, localDateFor, ROUTE_MAX_LENGTH, ROUTE_MAX_POINTS, scoreAssessment, sourceAppName } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { Body, ConflictException, Controller, Delete, Get, HttpCode, Logger, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { metricsSchema } from '../activities/activities.schemas.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { toAthleteProfile } from '../progression/mappers.js';
import { ProgressionService } from '../progression/progression.service.js';
import { recomputeRecords } from '../progression/xp-sync.js';
import { linkSavedRoute } from '../routes/saved-routes.js';

const provider = z.enum(['apple_health', 'health_connect']);
const instant = z.iso.datetime({ offset: true });

const syncSchema = z.object({
  provider,
  /** Data types the athlete granted read access to, as reported by the device. */
  grantedScopes: z.array(z.string().max(80)).max(60).optional(),
  workouts: z
    .array(
      z.object({
        /** Identifier of the record in the health platform, what makes re-syncing idempotent. */
        externalId: z.string().min(1).max(200),
        typeKey: z.string().min(1).max(40),
        startedAt: instant,
        durationSec: z.number().int().min(0).max(7 * 86_400),
        utcOffsetMinutes: z.number().int().min(-720).max(840).optional(),
        metrics: metricsSchema,
        sourceApp: z.string().max(120).optional(),
        sourceDevice: z.string().max(120).optional(),
        /** GPS route as a Google encoded polyline, simplified on the device. */
        route: z.string().min(2).max(ROUTE_MAX_LENGTH).regex(/^[\x3f-\x7e]+$/).optional(),
        /** Saved route the athlete followed (the watch stores it on the workout). */
        savedRouteId: z.uuid().optional(),
      }),
    )
    .max(500)
    .default([]),
  samples: z
    .array(z.object({ externalId: z.string().min(1).max(200), kind: z.enum(['resting_hr', 'hrv_rmssd']), value: z.number(), measuredAt: instant, sourceApp: z.string().max(120).optional() }))
    .max(500)
    .default([]),
});

const connectionSchema = z.object({ status: z.enum(['connected', 'disconnected']), scopes: z.array(z.string().max(80)).max(60).optional() });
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
    private readonly activities: ActivitiesService,
    private readonly progression: ProgressionService,
  ) {}

  @Get()
  async status(@CurrentUser() user: AuthUser) {
    const [connections, batches, imported] = await Promise.all([
      this.prisma.healthConnection.findMany({ where: { userId: user.id } }),
      this.prisma.syncBatch.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 10 }),
      this.prisma.activity.groupBy({ by: ['source'], where: { userId: user.id, deletedAt: null, source: { notIn: ['manual', 'live'] } }, _count: true }),
    ]);
    return { connections, recentSyncs: batches, importedCounts: imported.map((i) => ({ source: i.source, count: i._count })) };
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

  private async storeRoute(tx: Tx, userId: string, source: z.infer<typeof provider>, externalId: string, encoded: string) {
    const points = decodePolyline(encoded);
    if (!points || points.length < 2 || points.length > ROUTE_MAX_POINTS) return;
    const activity = await tx.activity.findFirst({ where: { userId, source, externalId, deletedAt: null }, select: { id: true, route: { select: { activityId: true } } } });
    if (!activity || activity.route) return;
    await tx.activityRoute.create({ data: { activityId: activity.id, userId, polyline: encoded, points: points.length } });
  }

  /** A duplicate's route goes on the session that was kept, when that one has none (a run recorded indoors on the phone, a copy without GPS). */
  private async fillRoute(tx: Tx, userId: string, keptId: string, encoded: string) {
    const points = decodePolyline(encoded);
    if (!points || points.length < 2 || points.length > ROUTE_MAX_POINTS) return false;
    const kept = await tx.activity.findFirst({ where: { id: keptId, userId, deletedAt: null }, select: { id: true, route: { select: { activityId: true } } } });
    if (!kept || kept.route) return false;
    await tx.activityRoute.create({ data: { activityId: kept.id, userId, polyline: encoded, points: points.length } });
    return true;
  }

  private async linkRoute(tx: Tx, userId: string, source: z.infer<typeof provider>, externalId: string, savedRouteId: string) {
    const activity = await tx.activity.findFirst({ where: { userId, source, externalId, deletedAt: null }, select: { id: true } });
    if (activity) await linkSavedRoute(tx, userId, activity.id, savedRouteId);
  }

  private async storeSplits(tx: Tx, userId: string, source: z.infer<typeof provider>, externalId: string, splits: number[]) {
    const activity = await tx.activity.findFirst({ where: { userId, source, externalId, deletedAt: null }, select: { id: true, metrics: true, durationSec: true } });
    const metrics = (activity?.metrics ?? {}) as Record<string, unknown>;
    if (!activity || (Array.isArray(metrics.splitsSecPerKm) && metrics.splitsSecPerKm.length > 0)) return;
    // The same bounds manual splits are held to.
    if (splits.some((v) => v < 130 || v > 1800) || splits.reduce((a, b) => a + b, 0) > activity.durationSec * 1.05) return;
    await tx.activity.update({ where: { id: activity.id }, data: { metrics: json({ ...metrics, splitsSecPerKm: splits }) } });
  }

  @Post('sync')
  async sync(@CurrentUser() user: AuthUser, @Body(new ZodPipe(syncSchema)) body: z.infer<typeof syncSchema>) {
    if (!(await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } }))) throw new ConflictException('Create your character before syncing health data.');

    try {
      const { value } = await this.progression.mutate(user.id, async (tx) => {
      const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id } });
      const athlete = toAthleteProfile(profile);
      const summary = { received: body.workouts.length + body.samples.length, imported: 0, duplicates: 0, enriched: 0, flagged: 0, rejected: 0, alreadyImported: 0, samplesImported: 0, updated: 0 };
      const rejectedDetails: { externalId: string; issues: unknown }[] = [];
      const dates = new Set<string>();
      const recordKeys: string[] = [];

      // Oldest first, so duplicate detection and records see history in order.
      const workouts = [...body.workouts].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
      for (const raw of workouts) {
        // App builds from before the type fixes send some apps' mislabelled workouts as "other sport"; repair them here.
        const fixed = correctedImportType({ typeKey: raw.typeKey, sourceApp: raw.sourceApp, label: typeof raw.metrics.label === 'string' ? raw.metrics.label : null });
        const w = fixed ? { ...raw, typeKey: fixed, metrics: { ...raw.metrics, label: undefined } } : raw;
        const { route, savedRouteId, ...workout } = w;
        const result = await this.activities.ingest(tx, user.id, athlete, profile.utcOffsetMinutes, { ...workout, source: body.provider }, { refreshDailyTotals: true, enrichDuplicates: true });
        // Routes ride along on the session; re-syncs fill in routes for sessions imported before routes were read.
        if (route && result.outcome !== 'rejected') await this.storeRoute(tx, user.id, body.provider, w.externalId, route);
        if (savedRouteId && result.outcome !== 'rejected' && result.outcome !== 'duplicate') await this.linkRoute(tx, user.id, body.provider, w.externalId, savedRouteId);
        // Same for per-km splits: sessions imported before splits were read get them on the next sync.
        if (result.outcome === 'already_imported' && w.metrics.splitsSecPerKm?.length) await this.storeSplits(tx, user.id, body.provider, w.externalId, w.metrics.splitsSecPerKm);
        if (result.outcome === 'already_imported') summary.alreadyImported++;
        else if (result.outcome === 'rejected') {
          summary.rejected++;
          if (rejectedDetails.length < 20) rejectedDetails.push({ externalId: w.externalId, issues: result.validation.issues });
        } else if (result.outcome === 'duplicate') {
          summary.duplicates++;
          // The same session from another device or app: what it measured and the kept one lacks is added to the kept one.
          const routeAdded = route ? await this.fillRoute(tx, user.id, result.duplicateOfId, route) : false;
          if (result.enriched || routeAdded) summary.enriched++;
          if (result.enriched) {
            dates.add(result.enriched.activity.localDate);
            recordKeys.push(...result.enriched.recordKeys);
          }
        }
        else if (result.outcome === 'updated') {
          summary.updated++;
          dates.add(result.activity.localDate).add(result.previousLocalDate);
          recordKeys.push(...result.recordKeys);
        } else {
          summary.imported++;
          if (result.validation.status === 'flagged') summary.flagged++;
          dates.add(result.activity.localDate);
          recordKeys.push(...result.recordKeys);
        }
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
        create: { userId: user.id, provider: body.provider, status: 'error', lastError: message },
        update: { status: 'error', lastError: message },
      });
      throw error;
    }
  }
}
