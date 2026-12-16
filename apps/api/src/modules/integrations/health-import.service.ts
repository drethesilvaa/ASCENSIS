import { correctedImportType, decodePolyline, fillFromDuplicate, getActivityType, ROUTE_MAX_LENGTH, ROUTE_MAX_POINTS, sourceAppName, type ActivityMetrics, type AthleteProfile } from '@ascensis/engine';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { Tx } from '../../common/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { metricsSchema } from '../activities/activities.schemas.js';
import { ActivitiesService, type IngestResult } from '../activities/activities.service.js';
import { linkSavedRoute } from '../routes/saved-routes.js';

export const healthProvider = z.enum(['apple_health', 'health_connect']);
export type HealthProviderKey = z.infer<typeof healthProvider>;
const instant = z.iso.datetime({ offset: true });

export const healthWorkoutSchema = z.object({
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
  /** Recorded by the Ascensis app or watch: the athlete started it in Ascensis, so it is never held for review. */
  recordedInAscensis: z.boolean().optional(),
});
export type HealthWorkoutInput = z.infer<typeof healthWorkoutSchema>;

export interface ImportTally {
  summary: { received: number; imported: number; duplicates: number; enriched: number; flagged: number; rejected: number; alreadyImported: number; samplesImported: number; updated: number; detected: number };
  rejectedDetails: { externalId: string; issues: unknown }[];
  dates: Set<string>;
  recordKeys: string[];
}

export const emptyTally = (received = 0): ImportTally => ({
  summary: { received, imported: 0, duplicates: 0, enriched: 0, flagged: 0, rejected: 0, alreadyImported: 0, samplesImported: 0, updated: 0, detected: 0 },
  rejectedDetails: [],
  dates: new Set(),
  recordKeys: [],
});

const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

/** Types that are never a session to review: daily totals, sleep, water, meals, habits. */
export function isReviewable(w: Pick<HealthWorkoutInput, 'typeKey' | 'sourceApp' | 'recordedInAscensis'>): boolean {
  const type = getActivityType(w.typeKey);
  if (!type || type.category === 'lifestyle' || w.typeKey === 'steps') return false;
  if (w.recordedInAscensis || sourceAppName(w.sourceApp) === 'Ascensis') return false;
  return true;
}

/** Imports one health-platform workout into Ascensis. Shared by the sync and by confirming a detected activity. */
@Injectable()
export class HealthImportService {
  constructor(private readonly activities: ActivitiesService) {}

  /** App builds from before the type fixes send some apps' mislabelled workouts as "other sport"; repair them here. */
  normalise(raw: HealthWorkoutInput): HealthWorkoutInput {
    const fixed = correctedImportType({ typeKey: raw.typeKey, sourceApp: raw.sourceApp, label: typeof raw.metrics.label === 'string' ? raw.metrics.label : null });
    return fixed ? { ...raw, typeKey: fixed, metrics: { ...raw.metrics, label: undefined } } : raw;
  }

  async importWorkout(tx: Tx, userId: string, athlete: AthleteProfile, profileOffset: number, provider: HealthProviderKey, w: HealthWorkoutInput, tally: ImportTally, notes?: string | null): Promise<IngestResult> {
    const { route, savedRouteId, recordedInAscensis: _ascensis, ...workout } = w;
    const result = await this.activities.ingest(tx, userId, athlete, profileOffset, { ...workout, notes, source: provider }, { refreshDailyTotals: true, enrichDuplicates: true });
    // Routes ride along on the session; re-syncs fill in routes for sessions imported before routes were read.
    if (route && result.outcome !== 'rejected') await this.storeRoute(tx, userId, provider, w.externalId, route);
    if (savedRouteId && result.outcome !== 'rejected' && result.outcome !== 'duplicate') await this.linkRoute(tx, userId, provider, w.externalId, savedRouteId);
    // Same for distance, climb, the heat map, per-km splits and calories: sessions imported before they were read get them on the next sync.
    if (result.outcome === 'already_imported') await this.backfill(tx, userId, provider, w.externalId, w.metrics);

    const { summary } = tally;
    if (result.outcome === 'already_imported') summary.alreadyImported++;
    else if (result.outcome === 'rejected') {
      summary.rejected++;
      if (tally.rejectedDetails.length < 20) tally.rejectedDetails.push({ externalId: w.externalId, issues: result.validation.issues });
    } else if (result.outcome === 'duplicate') {
      summary.duplicates++;
      // The same session from another device or app: what it measured and the kept one lacks is added to the kept one.
      const routeAdded = route ? await this.fillRoute(tx, userId, result.duplicateOfId, route) : false;
      if (result.enriched || routeAdded) summary.enriched++;
      if (result.enriched) {
        tally.dates.add(result.enriched.activity.localDate);
        tally.recordKeys.push(...result.enriched.recordKeys);
      }
    } else if (result.outcome === 'updated') {
      summary.updated++;
      tally.dates.add(result.activity.localDate).add(result.previousLocalDate);
      tally.recordKeys.push(...result.recordKeys);
    } else {
      summary.imported++;
      if (result.validation.status === 'flagged') summary.flagged++;
      tally.dates.add(result.activity.localDate);
      tally.recordKeys.push(...result.recordKeys);
    }
    return result;
  }

  private async storeRoute(tx: Tx, userId: string, source: HealthProviderKey, externalId: string, encoded: string) {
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

  private async linkRoute(tx: Tx, userId: string, source: HealthProviderKey, externalId: string, savedRouteId: string) {
    const activity = await tx.activity.findFirst({ where: { userId, source, externalId, deletedAt: null }, select: { id: true } });
    if (activity) await linkSavedRoute(tx, userId, activity.id, savedRouteId);
  }

  /** Adds what the stored session lacks; nothing it already has is changed. */
  private async backfill(tx: Tx, userId: string, source: HealthProviderKey, externalId: string, read: HealthWorkoutInput['metrics']) {
    const { distanceKm, elevationGainM, heatmap, splitsSecPerKm, caloriesKcal, hrSeries } = read;
    if (!distanceKm && !elevationGainM && !heatmap && !splitsSecPerKm?.length && !caloriesKcal && !hrSeries?.length) return;
    const activity = await tx.activity.findFirst({ where: { userId, source, externalId, deletedAt: null }, select: { id: true, metrics: true, durationSec: true } });
    if (!activity) return;
    const metrics = (activity.metrics ?? {}) as ActivityMetrics;
    const { metrics: next, filled } = fillFromDuplicate(metrics, { distanceKm, elevationGainM, heatmap, splitsSecPerKm, caloriesKcal, hrSeries }, activity.durationSec);
    // The same bounds a new session is held to.
    if (!filled.length || (next.caloriesKcal ?? 0) > 20_000 || (next.elevationGainM ?? 0) > 20_000 || (next.distanceKm ?? 0) > 1000) return;
    await tx.activity.update({ where: { id: activity.id }, data: { metrics: json(next) } });
  }
}
