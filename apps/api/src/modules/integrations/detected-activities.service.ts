import { isDeepStrictEqual } from 'node:util';
import { findDuplicate, getActivityType, sourceAppName, type ActivityRecord, type AthleteProfile } from '@ascensis/engine';
import { ConflictException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import type { DetectedActivity, Prisma } from '../../generated/prisma/client.js';
import { ActivitiesService, summarise } from '../activities/activities.service.js';
import { toAthleteProfile } from '../progression/mappers.js';
import { ProgressionService } from '../progression/progression.service.js';
import { recomputeRecords } from '../progression/xp-sync.js';
import { emptyTally, HealthImportService, isReviewable, type HealthProviderKey, type HealthWorkoutInput, type ImportTally } from './health-import.service.js';

/**
 * "New activities detected": like Strava, a workout a watch wrote to Apple
 * Health / Health Connect is not posted straight away. The sync holds it, the
 * app shows "We found 2 new activities", and the athlete edits the type, title
 * or note and confirms, or discards it. Only then does it earn XP, records and
 * a place in the feed.
 *
 * Rules:
 * - Only new sessions are held: a workout already on file, one that would be
 *   rejected, or another recording of a session already on file goes through
 *   the sync as before (rejected, or filling in the kept session).
 * - Two recordings of one session that arrive while the first is still held
 *   (a Huawei workout and Strava's copy of it) become one card; the copy is
 *   decided with it and imported after it, so it only fills in.
 * - Not held: daily totals, sleep, water, meals, habits; sessions recorded in
 *   Ascensis (the watch app); anything older than HOLD_MAX_AGE_DAYS (catch-up
 *   after a long gap goes straight in); first syncs and history re-reads
 *   (the app only asks for review on routine syncs).
 * - Unanswered cards are confirmed as they came after AUTO_CONFIRM_HOURS, so a
 *   session is never lost because the app was not opened.
 * - Discarded is final: the same record is never imported again by the sync.
 */
export const AUTO_CONFIRM_HOURS = 48;
export const HOLD_MAX_AGE_DAYS = 14;
/** Sessions in one review: enough for a week of training, small enough for one transaction. */
const MAX_PENDING_LIST = 50;

export interface DetectedEdits {
  typeKey?: string;
  title?: string | null;
  notes?: string | null;
}

const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

@Injectable()
export class DetectedActivitiesService {
  private readonly logger = new Logger(DetectedActivitiesService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly activities: ActivitiesService,
    private readonly imports: HealthImportService,
    private readonly progression: ProgressionService,
  ) {}

  /**
   * Called by the sync for each workout when review is on. Returns true when the
   * workout was held (or was already held or discarded); false when the caller
   * should import it as usual.
   */
  async hold(tx: Tx, userId: string, athlete: AthleteProfile, profileOffset: number, provider: HealthProviderKey, w: HealthWorkoutInput, tally: ImportTally, now: Date): Promise<boolean> {
    if (!isReviewable(w)) return false;
    const startedAt = new Date(w.startedAt);
    if (now.getTime() - startedAt.getTime() > HOLD_MAX_AGE_DAYS * 86_400_000) return false;

    const seen = await tx.detectedActivity.findUnique({ where: { userId_provider_externalId: { userId, provider, externalId: w.externalId } } });
    if (seen) {
      // Still waiting: keep what the device knows now (a route that arrived later, a corrected distance).
      // A rejected card is only tried again on its own if the device now says something different.
      if (seen.status === 'pending') await tx.detectedActivity.update({ where: { id: seen.id }, data: { payload: json(w), typeKey: w.typeKey, durationSec: w.durationSec, sourceApp: w.sourceApp ?? null, ...(isDeepStrictEqual(seen.payload, json(w)) ? {} : { addFailedAt: null }) } });
      // Confirmed: the session exists; let the sync refresh it (splits, route) as for any import.
      if (seen.status === 'confirmed') return false;
      tally.summary.alreadyImported++;
      return true;
    }

    const screened = await this.activities.screen(tx, userId, athlete, profileOffset, { ...w, source: provider });
    if (screened !== 'new') return false;

    // Another recording of a session still waiting for review: one card, decided together.
    const waiting = await tx.detectedActivity.findMany({
      where: { userId, status: 'pending', primaryId: null, startedAt: { gte: new Date(startedAt.getTime() - 36 * 3600_000), lte: new Date(startedAt.getTime() + 36 * 3600_000) } },
    });
    const match = findDuplicate(
      { typeKey: w.typeKey, startedAt: w.startedAt, durationSec: w.durationSec, source: provider, metrics: w.metrics },
      waiting.map((d) => ({ id: d.id, typeKey: d.typeKey, startedAt: d.startedAt.toISOString(), durationSec: d.durationSec, validationStatus: 'accepted', source: d.provider, metrics: {} }) as unknown as ActivityRecord),
    );
    await tx.detectedActivity.create({
      data: { userId, provider, externalId: w.externalId, typeKey: w.typeKey, startedAt, durationSec: w.durationSec, sourceApp: w.sourceApp ?? null, payload: json(w), primaryId: match?.existingId ?? null },
    });
    if (!match) tally.summary.detected++;
    else tally.summary.duplicates++;
    return true;
  }

  /** Sessions waiting for review, oldest first, each with the other apps that recorded it. */
  async list(userId: string) {
    const rows = await this.prisma.detectedActivity.findMany({
      where: { userId, status: 'pending', primaryId: null },
      orderBy: { startedAt: 'asc' },
      take: MAX_PENDING_LIST,
      include: { copies: { select: { sourceApp: true } } },
    });
    return {
      autoConfirmHours: AUTO_CONFIRM_HOURS,
      items: rows.map((d) => {
        const w = d.payload as unknown as HealthWorkoutInput;
        const m = w.metrics ?? {};
        return {
          id: d.id,
          provider: d.provider,
          typeKey: d.typeKey,
          title: typeof m.label === 'string' ? m.label : null,
          startedAt: d.startedAt.toISOString(),
          durationSec: d.durationSec,
          utcOffsetMinutes: w.utcOffsetMinutes ?? null,
          sourceApp: sourceAppName(d.sourceApp),
          sourceDevice: w.sourceDevice ?? null,
          alsoFrom: [...new Set(d.copies.map((c) => sourceAppName(c.sourceApp)).filter((n): n is string => !!n))],
          distanceKm: m.distanceKm ?? null,
          avgHeartRate: m.avgHeartRate ?? null,
          maxHeartRate: m.maxHeartRate ?? null,
          elevationGainM: m.elevationGainM ?? null,
          route: w.route ?? null,
          detectedAt: d.createdAt.toISOString(),
          /** Adding it as it came was rejected: it waits for the athlete and is not added on its own. */
          needsAttention: d.addFailedAt !== null,
          autoConfirmAt: new Date(d.createdAt.getTime() + AUTO_CONFIRM_HOURS * 3600_000).toISOString(),
        };
      }),
    };
  }

  async count(userId: string): Promise<number> {
    return this.prisma.detectedActivity.count({ where: { userId, status: 'pending', primaryId: null } });
  }

  /** Confirm one card with the athlete's edits. Returns the session it became and the progress it made. */
  async confirm(userId: string, id: string, edits: DetectedEdits) {
    if (edits.typeKey) {
      const type = getActivityType(edits.typeKey);
      if (!type || type.category === 'lifestyle' || edits.typeKey === 'steps') throw new UnprocessableEntityException({ message: 'Pick a sport or workout type.', code: 'invalid_type' });
    }
    const { value, outcome } = await this.progression.mutate(userId, async (tx) => {
      const detected = await tx.detectedActivity.findFirst({ where: { id, userId, primaryId: null }, include: { copies: true } });
      if (!detected) throw new NotFoundException('Activity not found.');
      if (detected.status !== 'pending') throw new ConflictException({ message: detected.status === 'confirmed' ? 'This activity was already added.' : 'This activity was discarded.', code: 'already_decided', activityId: detected.activityId });
      const tally = emptyTally();
      const activityId = await this.confirmInTx(tx, userId, detected, edits, tally, true);
      const changed = await recomputeRecords({ tx, userId }, tally.recordKeys);
      return { value: { activityId }, trigger: { type: 'detected_activity_confirmed', ref: id, dates: [...tally.dates, ...changed] } };
    });
    return { ...value, progress: summarise(outcome) };
  }

  /** Confirm every waiting card as it came (the "Add all" button). */
  async confirmAll(userId: string) {
    return this.confirmMany(userId, { userId, status: 'pending', primaryId: null }, 'detected_activities_confirmed');
  }

  async discard(userId: string, id: string) {
    const detected = await this.prisma.detectedActivity.findFirst({ where: { id, userId, primaryId: null } });
    if (!detected) throw new NotFoundException('Activity not found.');
    if (detected.status !== 'pending') throw new ConflictException({ message: 'This activity was already decided.', code: 'already_decided' });
    const decidedAt = new Date();
    await this.prisma.detectedActivity.updateMany({ where: { userId, OR: [{ id }, { primaryId: id }] }, data: { status: 'discarded', decidedAt } });
    return { discarded: true };
  }

  /** Scheduler: cards nobody answered for AUTO_CONFIRM_HOURS are added as they came. */
  async autoConfirmDue(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - AUTO_CONFIRM_HOURS * 3600_000);
    const due = await this.prisma.detectedActivity.findMany({ where: { status: 'pending', primaryId: null, addFailedAt: null, createdAt: { lte: cutoff } }, select: { userId: true }, distinct: ['userId'], take: 200 });
    let confirmed = 0;
    for (const { userId } of due) {
      try {
        confirmed += (await this.confirmMany(userId, { userId, status: 'pending', primaryId: null, addFailedAt: null, createdAt: { lte: cutoff } }, 'detected_activities_auto_confirmed')).confirmed;
      } catch (error) {
        this.logger.error(`Auto-confirm failed for ${userId}: ${(error as Error).message}`);
      }
    }
    return confirmed;
  }

  private async confirmMany(userId: string, where: Prisma.DetectedActivityWhereInput, trigger: string) {
    if (!(await this.prisma.character.findUnique({ where: { userId }, select: { id: true } }))) return { confirmed: 0, skipped: 0, progress: null };
    const { value, outcome } = await this.progression.mutate(userId, async (tx) => {
      const rows = await tx.detectedActivity.findMany({ where, orderBy: { startedAt: 'asc' }, take: MAX_PENDING_LIST, include: { copies: true } });
      const tally = emptyTally();
      let confirmed = 0;
      let skipped = 0;
      for (const d of rows) {
        // A card the rules reject as it came stays pending, so the athlete can change or discard it.
        if (await this.confirmInTx(tx, userId, d, {}, tally, false)) confirmed++;
        else skipped++;
      }
      const changed = await recomputeRecords({ tx, userId }, tally.recordKeys);
      return { value: { confirmed, skipped }, trigger: { type: trigger, ref: userId, dates: [...tally.dates, ...changed] } };
    });
    return { ...value, progress: summarise(outcome) };
  }

  /**
   * Import a held card (and its copies, after it) with the edits on top. Returns
   * the session id. With `strict`, a card the rules now reject throws, so the
   * athlete can change it; otherwise it is kept pending, marked, and null returned.
   */
  private async confirmInTx(tx: Tx, userId: string, detected: DetectedActivity & { copies: DetectedActivity[] }, edits: DetectedEdits, tally: ImportTally, strict: boolean): Promise<string | null> {
    const profile = await tx.profile.findUniqueOrThrow({ where: { userId } });
    const athlete = toAthleteProfile(profile);
    const provider = detected.provider as HealthProviderKey;
    const withEdits = (w: HealthWorkoutInput): HealthWorkoutInput => {
      const metrics = { ...w.metrics };
      if (edits.title !== undefined) metrics.label = edits.title?.trim() ? edits.title.trim().slice(0, 80) : undefined;
      return { ...w, typeKey: edits.typeKey ?? w.typeKey, metrics };
    };
    const primary = this.imports.normalise(withEdits(detected.payload as unknown as HealthWorkoutInput));
    const result = await this.imports.importWorkout(tx, userId, athlete, profile.utcOffsetMinutes, provider, primary, tally, edits.notes?.trim() || null);
    const decidedAt = new Date();
    if (result.outcome === 'rejected') {
      if (strict) throw new UnprocessableEntityException({ message: 'This activity could not be added.', issues: result.validation.issues, code: 'activity_rejected' });
      await tx.detectedActivity.update({ where: { id: detected.id }, data: { addFailedAt: decidedAt } });
      return null;
    }
    const activityId =
      result.outcome === 'stored' ? result.activity.id
      : result.outcome === 'duplicate' ? result.duplicateOfId
      : ((await tx.activity.findFirst({ where: { userId, source: provider, externalId: detected.externalId }, select: { id: true } }))?.id ?? null);
    // The copies follow the primary's type, so they land on it as duplicates and only fill in.
    for (const copy of detected.copies) {
      const w = copy.payload as unknown as HealthWorkoutInput;
      await this.imports.importWorkout(tx, userId, athlete, profile.utcOffsetMinutes, copy.provider as HealthProviderKey, this.imports.normalise({ ...w, typeKey: edits.typeKey ?? w.typeKey }), tally);
    }
    await tx.detectedActivity.updateMany({ where: { userId, OR: [{ id: detected.id }, { primaryId: detected.id }] }, data: { status: 'confirmed', decidedAt, activityId } });
    return activityId;
  }
}
