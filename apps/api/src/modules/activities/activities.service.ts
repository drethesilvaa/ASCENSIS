import { randomUUID } from 'node:crypto';
import { keepSetDetails, withoutEchoed } from './keep-set-details.js';
import {
  cleanMatch,
  deriveFromActivity,
  hasMatch,
  type MatchDetails,
  ENGINE_VERSION,
  explainActivityXp,
  fillFromDuplicate,
  type FootballFormat,
  findDuplicate,
  getActivityType,
  getAssessmentType,
  isEditableSource,
  localDateFor,
  scoreAssessment,
  validateActivity,
  type ActivityInput,
  type ActivityMetrics,
  type ActivitySource,
  type ActivityValidationResult,
  type AthleteProfile,
  type XpDayMeter,
  type XpExplanation,
  decodePolyline,
  submittedRouteProblem,
  topTiers,
  trophyWeight,
  cleanWod,
  hasWodScore,
  wodSets,
  type WodResult,
} from '@ascensis/engine';
import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Clock } from '../../common/dates.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import type { Activity, ActivitySet, Prisma } from '../../generated/prisma/client.js';
import { toAthleteProfile, toEngineActivity } from '../progression/mappers.js';
import { ProgressionService } from '../progression/progression.service.js';
import type { GameEvent, RecalcOutcome } from '../progression/types.js';
import { weightAt } from '../progression/bodyweight.js';
import { xpDayFor } from '../progression/xp-day.js';
import { recomputeRecords } from '../progression/xp-sync.js';
import type { BatchActivitiesDto, CreateActivityDto, ListActivitiesDto, UpdateActivityDto } from './activities.schemas.js';
import { withEffort } from './effort.js';
import { changesRecording } from './recording.js';
import { storedBjj } from '../bjj/bjj-belt.js';
import { linkSavedRoute } from '../routes/saved-routes.js';

/** Imported as one running total per day, refreshed on every sync (see refreshDailyTotal). */
const DAILY_TOTAL_TYPE = 'steps';

const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value ?? {})) as Prisma.InputJsonValue;

export interface IngestInput {
  typeKey: string;
  startedAt: string;
  durationSec: number;
  utcOffsetMinutes?: number;
  metrics: ActivityMetrics;
  notes?: string | null;
  source: ActivitySource;
  externalId?: string;
  sourceApp?: string;
  sourceDevice?: string;
  indoor?: boolean;
  assisted?: boolean;
  sessionGroupId?: string | null;
}

export type IngestResult =
  | { outcome: 'stored'; activity: Activity; validation: ActivityValidationResult; recordKeys: string[] }
  /**
   * Another recording of a session already on file. `enriched` is set when it
   * measured something the kept session lacked (heart rate, climb…) and that was
   * added to it (health syncs only: `enrichDuplicates`).
   */
  | { outcome: 'duplicate'; activity: Activity; duplicateOfId: string; enriched: { activity: Activity; recordKeys: string[] } | null }
  | { outcome: 'already_imported' }
  /** A wearable's daily total grew since the last sync; the stored activity now carries the new total. */
  | { outcome: 'updated'; activity: Activity; validation: ActivityValidationResult; recordKeys: string[]; previousLocalDate: string }
  | { outcome: 'rejected'; validation: ActivityValidationResult };

export interface ActivityWriteResponse {
  activity: Activity;
  validation: ActivityValidationResult;
  progress: Pick<RecalcOutcome, 'events' | 'xp' | 'level' | 'power' | 'rank'>;
  /** Why this activity earned what it did (A5). */
  xpExplanation: XpExplanation;
  /** Today's XP against the daily caps (A5). */
  xpDay: XpDayMeter;
}

export const summarise = (o: RecalcOutcome): ActivityWriteResponse['progress'] => ({ events: o.events, xp: o.xp, level: o.level, power: o.power, rank: o.rank });

/** The WOD score as stored; a 400 when the activity cannot carry one. */
function storedWod(typeKey: string, wod: WodResult | null | undefined): WodResult | null {
  try {
    return cleanWod(typeKey, wod);
  } catch (error) {
    throw new BadRequestException((error as Error).message);
  }
}

/** The match result as stored: cleaned for the sport, or a 400 saying why it cannot be. */
function storedMatch(typeKey: string, match: MatchDetails | null | undefined): MatchDetails | null {
  try {
    return cleanMatch(typeKey, match);
  } catch (e) {
    throw new BadRequestException((e as Error).message);
  }
}

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly clock: Clock,
  ) {}

  // ───────────────────────── shared ingestion ─────────────────────────

  /**
   * Validate and store one activity inside a transaction. Used by manual
   * logging and by health imports, so both follow exactly the same rules.
   */
  async ingest(tx: Tx, userId: string, athlete: AthleteProfile, profileOffset: number, input: IngestInput, opts: { force?: boolean; refreshDailyTotals?: boolean; enrichDuplicates?: boolean } = {}): Promise<IngestResult> {
    const type = getActivityType(input.typeKey);
    const offset = input.utcOffsetMinutes ?? profileOffset;
    const engineInput: ActivityInput = { typeKey: input.typeKey, startedAt: input.startedAt, durationSec: input.durationSec, source: input.source, metrics: input.metrics, indoor: input.indoor, assisted: input.assisted, sessionGroupId: input.sessionGroupId };

    if (opts.refreshDailyTotals && input.typeKey === DAILY_TOTAL_TYPE && input.externalId) {
      const refreshed = await this.refreshDailyTotal(tx, userId, athlete, offset, input, engineInput);
      if (refreshed) return refreshed;
    }

    if (input.externalId) {
      const seen = await tx.activity.findFirst({ where: { userId, source: input.source, externalId: input.externalId }, select: { id: true } });
      if (seen) return { outcome: 'already_imported' };
    }

    const start = new Date(input.startedAt);
    const localDate = Number.isFinite(start.getTime()) ? localDateFor(start, offset) : '';
    const nearby = Number.isFinite(start.getTime())
      ? await tx.activity.findMany({
          where: { userId, deletedAt: null, status: { in: ['accepted', 'flagged'] }, startedAt: { gte: new Date(start.getTime() - 36 * 3600_000), lte: new Date(start.getTime() + 36 * 3600_000) } },
          include: { sets: true },
        })
      : [];
    const nearbyEngine = nearby.map(toEngineActivity);

    const validation = validateActivity(engineInput, { now: this.clock.now().toISOString(), profile: athlete, sameDay: nearbyEngine.filter((a) => a.localDate === localDate) });
    if (validation.status === 'rejected' || !type) return { outcome: 'rejected', validation };

    const duplicate = opts.force ? null : findDuplicate(engineInput, nearbyEngine);
    if (duplicate && isEditableSource(input.source)) {
      throw new ConflictException({ message: 'This looks like an activity you have already logged.', duplicateOfId: duplicate.existingId, code: 'duplicate_activity' });
    }

    const { sets: typedSets, ...metrics } = input.metrics;
    const logged = typedSets ?? [];
    // A BJJ session keeps the belt worn that day, so the card shows it even after a promotion.
    if (type.key === 'bjj') metrics.bjj = await storedBjj(tx, userId, metrics.bjj, { at: start });
    if (metrics.match) metrics.match = storedMatch(type.key, metrics.match);
    if (metrics.wod) metrics.wod = storedWod(type.key, metrics.wod);
    const sets = [...logged.map((s) => ({ ...s, fromWod: false })), ...wodSets(metrics.wod, metrics.rounds, logged)];
    const activity = await tx.activity.create({
      data: {
        userId,
        typeKey: type.key,
        category: type.category,
        disciplineKey: type.disciplineKey,
        startedAt: start,
        durationSec: Math.round(input.durationSec),
        localDate,
        utcOffsetMinutes: offset,
        source: input.source,
        sourceApp: input.sourceApp,
        sourceDevice: input.sourceDevice,
        externalId: input.externalId,
        metrics: json(metrics),
        notes: input.notes ?? null,
        indoor: input.indoor ?? false,
        assisted: input.assisted ?? false,
        sessionGroupId: input.sessionGroupId ?? null,
        // An imported record that matches an existing one is kept for attribution but never counted.
        status: duplicate ? 'duplicate' : validation.status,
        validationIssues: validation.issues.length > 0 ? json(validation.issues) : undefined,
        duplicateOfId: duplicate?.existingId,
        sets: sets?.length ? { create: sets.map((s, i) => ({ position: i, exerciseKey: s.exerciseKey, reps: s.reps, weightKg: s.weightKg ?? 0, holdSec: s.holdSec ?? null, rpe: s.rpe ?? null, restSec: s.restSec ?? null, distanceM: s.distanceM ?? null, calories: s.calories ?? null, style: s.style ?? null, tempo: s.tempo ?? null, percent1rm: s.percent1rm ?? null, heightCm: s.heightCm ?? null, complex: s.complex ?? null, isWarmup: s.isWarmup ?? false, fromWod: s.fromWod ?? false })) } : undefined,
      },
    });
    if (duplicate) {
      const kept = nearby.find((a) => a.id === duplicate.existingId);
      const enriched = kept && opts.enrichDuplicates ? await this.enrichFromDuplicate(tx, userId, athlete, kept, engineInput) : null;
      return { outcome: 'duplicate', activity, duplicateOfId: duplicate.existingId, enriched };
    }

    const recordKeys = await this.writeDerived(tx, userId, activity, engineInput, athlete);
    return { outcome: 'stored', activity, validation, recordKeys };
  }

  /**
   * What `ingest` would make of an import, without storing anything: whether it
   * is already on file, would be rejected, or is another recording of a session
   * already on file. The health sync uses it to decide which workouts to hold
   * for the athlete's review (only new sessions that would count).
   */
  async screen(tx: Tx, userId: string, athlete: AthleteProfile, profileOffset: number, input: IngestInput): Promise<'already_imported' | 'rejected' | 'duplicate' | 'new'> {
    if (input.externalId && (await tx.activity.findFirst({ where: { userId, source: input.source, externalId: input.externalId }, select: { id: true } }))) return 'already_imported';
    const start = new Date(input.startedAt);
    if (!Number.isFinite(start.getTime()) || !getActivityType(input.typeKey)) return 'rejected';
    const localDate = localDateFor(start, input.utcOffsetMinutes ?? profileOffset);
    const nearby = (
      await tx.activity.findMany({
        where: { userId, deletedAt: null, status: { in: ['accepted', 'flagged'] }, startedAt: { gte: new Date(start.getTime() - 36 * 3600_000), lte: new Date(start.getTime() + 36 * 3600_000) } },
        include: { sets: true },
      })
    ).map(toEngineActivity);
    const engineInput: ActivityInput = { typeKey: input.typeKey, startedAt: input.startedAt, durationSec: input.durationSec, source: input.source, metrics: input.metrics, indoor: input.indoor, assisted: input.assisted };
    const validation = validateActivity(engineInput, { now: this.clock.now().toISOString(), profile: athlete, sameDay: nearby.filter((a) => a.localDate === localDate) });
    if (validation.status === 'rejected') return 'rejected';
    return findDuplicate(engineInput, nearby) ? 'duplicate' : 'new';
  }

  /**
   * A wearable's step count for a day keeps growing until midnight, but each
   * sync sends it under the same id. Instead of skipping a day that was
   * already imported, raise its stored total when the new one is higher.
   * Matches by id, or by the same source and local day (builds before the
   * daily aggregate keyed days differently). Returns null when the day has
   * not been imported yet, so the caller stores it as usual. A day the
   * athlete deleted stays deleted.
   */
  private async refreshDailyTotal(tx: Tx, userId: string, athlete: AthleteProfile, offset: number, input: IngestInput, engineInput: ActivityInput): Promise<IngestResult | null> {
    const start = new Date(input.startedAt);
    if (!Number.isFinite(start.getTime())) return null;
    const localDate = localDateFor(start, offset);
    const rows = await tx.activity.findMany({
      where: { userId, source: input.source, typeKey: DAILY_TOTAL_TYPE, OR: [{ externalId: input.externalId }, { localDate }] },
      include: { sets: true },
    });
    if (rows.length === 0) return null;
    if (rows.some((r) => r.externalId === input.externalId && r.deletedAt)) return { outcome: 'already_imported' };
    const stepsOf = (metrics: unknown) => Number((metrics as ActivityMetrics | null)?.steps ?? 0);
    const target = rows
      .filter((r) => !r.deletedAt && (r.status === 'accepted' || r.status === 'flagged'))
      .sort((a, b) => stepsOf(b.metrics) - stepsOf(a.metrics))[0];
    if (!target || stepsOf(input.metrics) <= stepsOf(target.metrics)) return { outcome: 'already_imported' };

    const sameDay = (await tx.activity.findMany({ where: { userId, deletedAt: null, localDate, id: { not: target.id }, status: { in: ['accepted', 'flagged'] } }, include: { sets: true } })).map(toEngineActivity);
    const validation = validateActivity(engineInput, { now: this.clock.now().toISOString(), profile: athlete, sameDay });
    if (validation.status === 'rejected') return { outcome: 'rejected', validation };

    const oldKeys = (await tx.recordEntry.findMany({ where: { activityId: target.id }, select: { key: true } })).map((r) => r.key);
    await tx.assessment.deleteMany({ where: { activityId: target.id } });
    await tx.recordEntry.deleteMany({ where: { activityId: target.id } });
    const { sets: _sets, ...metrics } = input.metrics;
    // Adopt the current id unless another row of this day already holds it (ids are unique per source).
    const adoptId = !rows.some((r) => r.externalId === input.externalId && r.id !== target.id);
    const activity = await tx.activity.update({
      where: { id: target.id },
      data: {
        startedAt: start,
        durationSec: Math.round(input.durationSec),
        localDate,
        utcOffsetMinutes: offset,
        metrics: json(metrics),
        ...(adoptId ? { externalId: input.externalId } : {}),
        ...(input.sourceApp !== undefined ? { sourceApp: input.sourceApp } : {}),
        status: validation.status,
        validationIssues: validation.issues.length > 0 ? json(validation.issues) : json([]),
      },
    });
    const newKeys = await this.writeDerived(tx, userId, activity, engineInput, athlete);
    return { outcome: 'updated', activity, validation, recordKeys: [...oldKeys, ...newKeys], previousLocalDate: target.localDate };
  }

  /**
   * Adds what a duplicate recording measured to the session that was kept, when
   * the kept one lacks it: a run recorded on the phone gets the Garmin's heart
   * rate and climb, a Strava copy gets the Garmin copy's. Values already on the
   * kept session are never changed (see fillFromDuplicate). Its evidence and
   * records are worked out again from the fuller session. Returns null when
   * there was nothing to add or the result would not validate.
   */
  private async enrichFromDuplicate(tx: Tx, userId: string, athlete: AthleteProfile, kept: Activity & { sets: ActivitySet[] }, duplicate: ActivityInput): Promise<{ activity: Activity; recordKeys: string[] } | null> {
    const base = toEngineActivity(kept);
    const { metrics, filled } = fillFromDuplicate(base.metrics, duplicate.metrics, base.durationSec);
    if (filled.length === 0) return null;
    const merged: ActivityInput = { typeKey: base.typeKey, startedAt: base.startedAt, durationSec: base.durationSec, source: base.source, metrics, indoor: base.indoor, assisted: base.assisted, sessionGroupId: base.sessionGroupId };
    const sameDay = (await tx.activity.findMany({ where: { userId, deletedAt: null, localDate: kept.localDate, id: { not: kept.id }, status: { in: ['accepted', 'flagged'] } }, include: { sets: true } })).map(toEngineActivity);
    const validation = validateActivity(merged, { now: this.clock.now().toISOString(), profile: athlete, sameDay });
    if (validation.status === 'rejected') return null;

    const oldKeys = (await tx.recordEntry.findMany({ where: { activityId: kept.id }, select: { key: true } })).map((r) => r.key);
    await tx.assessment.deleteMany({ where: { activityId: kept.id } });
    await tx.recordEntry.deleteMany({ where: { activityId: kept.id } });
    const { sets: _sets, ...stored } = metrics;
    const activity = await tx.activity.update({ where: { id: kept.id }, data: { metrics: json({ ...((kept.metrics ?? {}) as object), ...stored }) } });
    const newKeys = await this.writeDerived(tx, userId, activity, merged, athlete);
    return { activity, recordKeys: [...oldKeys, ...newKeys] };
  }

  /** Evidence and record candidates derived from an activity. Returns the record keys touched. */
  private async writeDerived(tx: Tx, userId: string, activity: Activity, input: ActivityInput, current: AthleteProfile): Promise<string[]> {
    // Scored against the bodyweight in force when the session happened (A8).
    const athlete: AthleteProfile = { ...current, bodyweightKg: await weightAt(tx, userId, activity.startedAt, current.bodyweightKg) };
    const { measurements, records } = deriveFromActivity(input, athlete);
    for (const m of measurements) {
      const scored = scoreAssessment(m.assessmentType, m.rawValue, { profile: athlete, source: m.source });
      if (!scored.ok || scored.score === undefined) continue; // e.g. a lift with no bodyweight on file
      await tx.assessment.create({
        data: {
          userId,
          typeKey: m.assessmentType,
          disciplineKey: getAssessmentType(m.assessmentType)?.disciplineKey,
          rawValue: m.rawValue,
          unit: m.unit,
          normalizedValue: scored.normalizedValue,
          score: scored.score,
          measuredAt: activity.startedAt,
          localDate: activity.localDate,
          source: m.source,
          // Evidence inherits the doubt of the activity it came from.
          status: activity.status === 'flagged' ? 'flagged' : scored.status,
          bodyweightKg: athlete.bodyweightKg,
          activityId: activity.id,
          note: m.note,
          issues: scored.issues.length > 0 ? json(scored.issues) : undefined,
          engineVersion: ENGINE_VERSION,
        },
      });
    }
    if (records.length > 0) {
      await tx.recordEntry.createMany({
        data: records.map((r) => ({ userId, activityId: activity.id, key: r.key, label: r.label, value: r.value, unit: r.unit, better: r.better, achievedAt: activity.startedAt, localDate: activity.localDate })),
      });
    }
    return records.map((r) => r.key);
  }

  private async athlete(tx: Tx, userId: string) {
    const profile = await tx.profile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Account not found.');
    const character = await tx.character.findUnique({ where: { userId }, select: { id: true } });
    if (!character) throw new ConflictException('Create your character before logging activities.');
    return { profile, athlete: toAthleteProfile(profile) };
  }

  private async recordEvents(tx: Tx, activityId: string): Promise<GameEvent[]> {
    const set = await tx.recordEntry.findMany({ where: { activityId, isRecord: true } });
    return set.map((r) => ({ type: 'personal_record', payload: { key: r.key, label: r.label, value: r.value, unit: r.unit, activityId } }));
  }

  /** The ledger's reason for this activity, and the day's XP against its caps. */
  async xpReport(userId: string, activity: Activity): Promise<{ xpExplanation: XpExplanation; xpDay: XpDayMeter }> {
    // Activity XP is keyed by the activity id; habit rewards by "<activity id>:<n>" (one activity can earn several).
    const entries = await this.prisma.xpEntry.findMany({
      where: { userId, OR: [{ sourceType: 'activity', sourceId: activity.id }, { sourceType: 'habit', sourceId: { startsWith: `${activity.id}:` } }] },
      select: { amount: true, reason: true },
    });
    const entry = entries.length ? { amount: entries.reduce((n, e) => n + e.amount, 0), reason: entries.map((e) => e.reason).join(' · ') } : null;
    return { xpExplanation: explainActivityXp({ typeKey: activity.typeKey, status: activity.status, entry }), xpDay: await this.xpDay(userId, activity.localDate) };
  }

  xpDay(userId: string, localDate: string): Promise<XpDayMeter> {
    return xpDayFor(this.prisma, userId, localDate);
  }

  // ───────────────────────── commands ─────────────────────────

  async create(userId: string, dto: CreateActivityDto): Promise<ActivityWriteResponse> {
    const { value, outcome } = await this.progression.mutate(userId, async (tx) => {
      const { profile, athlete } = await this.athlete(tx, userId);
      const { route, savedRouteId, live, gps, ...activityDto } = dto;
      if (route) {
        const problem = submittedRouteProblem(route, dto.typeKey, dto.metrics?.distanceKm);
        if (problem) {
          const message = problem === 'distance' ? 'The GPS route does not match the distance of this session.' : problem === 'type' ? 'This activity type does not carry a GPS route.' : 'The GPS route is not valid.';
          throw new BadRequestException({ message, code: 'route_invalid' });
        }
      }
      const result = await this.ingest(tx, userId, athlete, profile.utcOffsetMinutes, { ...activityDto, source: live ? 'live' : 'manual' }, { force: dto.force });
      if (result.outcome === 'rejected') {
        throw new UnprocessableEntityException({ message: 'This activity could not be recorded.', issues: result.validation.issues, code: 'activity_rejected' });
      }
      if (result.outcome !== 'stored') throw new ConflictException('This activity already exists.');
      if (route) {
        await tx.activityRoute.create({ data: { activityId: result.activity.id, userId, polyline: route, points: decodePolyline(route)!.length, ...(gps ? { gpsDiagnostics: gps } : {}) } });
      }
      if (savedRouteId) await linkSavedRoute(tx, userId, result.activity.id, savedRouteId);
      const changedDates = await recomputeRecords({ tx, userId }, result.recordKeys);
      return {
        value: { activity: result.activity, validation: result.validation },
        trigger: { type: 'activity_created', ref: result.activity.id, dates: [result.activity.localDate, ...changedDates] },
        events: await this.recordEvents(tx, result.activity.id),
      };
    });
    return { ...value, progress: summarise(outcome), ...(await this.xpReport(userId, value.activity)) };
  }

  /**
   * Several activities in one transaction and one recalculation (A6). All or
   * nothing: a rejected or duplicate item aborts the batch and names its index.
   */
  async createBatch(userId: string, dto: BatchActivitiesDto): Promise<{ activities: Activity[]; validations: ActivityValidationResult[]; sessionGroupId: string | null; progress: ActivityWriteResponse['progress']; xpDay: XpDayMeter }> {
    const sessionGroupId = dto.brick ? randomUUID() : null;
    if (dto.brick) {
      // Any real sport or workout can be a leg (xpPerMinute > 0 rules out lifestyle entries: sleep, meals, water, habits, steps).
      const notSport = dto.items.find((i) => !((getActivityType(i.typeKey)?.xpPerMinute ?? 0) > 0));
      if (notSport) throw new UnprocessableEntityException({ message: `${notSport.typeKey} cannot be part of a brick session.`, code: 'brick_invalid' });
    }
    const { value, outcome } = await this.progression.mutate(userId, async (tx) => {
      const { profile, athlete } = await this.athlete(tx, userId);
      if (dto.brick) {
        const days = new Set(dto.items.map((i) => localDateFor(new Date(i.startedAt), i.utcOffsetMinutes ?? profile.utcOffsetMinutes)));
        if (days.size > 1) throw new UnprocessableEntityException({ message: 'The legs of a brick session happen on the same day.', code: 'brick_invalid' });
      }
      const activities: Activity[] = [];
      const validations: ActivityValidationResult[] = [];
      const recordKeys: string[] = [];
      const events: GameEvent[] = [];
      for (const [index, item] of dto.items.entries()) {
        let result: IngestResult;
        try {
          result = await this.ingest(tx, userId, athlete, profile.utcOffsetMinutes, { ...item, source: 'manual', sessionGroupId }, { force: item.force || !!sessionGroupId });
        } catch (error) {
          if (error instanceof ConflictException) {
            throw new ConflictException({ message: `Entry ${index + 1} looks like an activity you have already logged.`, itemIndex: index, code: 'duplicate_activity' });
          }
          throw error;
        }
        if (result.outcome === 'rejected') {
          throw new UnprocessableEntityException({ message: `Entry ${index + 1} could not be recorded.`, issues: result.validation.issues, itemIndex: index, code: 'activity_rejected' });
        }
        if (result.outcome !== 'stored') throw new ConflictException({ message: `Entry ${index + 1} already exists.`, itemIndex: index });
        activities.push(result.activity);
        validations.push(result.validation);
        recordKeys.push(...result.recordKeys);
        events.push(...(await this.recordEvents(tx, result.activity.id)));
      }
      const changedDates = await recomputeRecords({ tx, userId }, recordKeys);
      return {
        value: { activities, validations },
        trigger: { type: 'activity_created', ref: activities[0]!.id, dates: [...new Set([...activities.map((a) => a.localDate), ...changedDates])] },
        events,
      };
    });
    const last = value.activities[value.activities.length - 1]!;
    return { ...value, sessionGroupId, progress: summarise(outcome), xpDay: await this.xpDay(userId, last.localDate) };
  }

  async update(userId: string, id: string, dto: UpdateActivityDto): Promise<ActivityWriteResponse> {
    const { value, outcome } = await this.progression.mutate(userId, async (tx) => {
      const { profile, athlete } = await this.athlete(tx, userId);
      const existing = await tx.activity.findFirst({ where: { id, userId, deletedAt: null }, include: { sets: { orderBy: { position: 'asc' } } } });
      if (!existing) throw new NotFoundException('Activity not found.');
      // Imported records keep the measurements their source reported; only the note is yours to edit.
      const classifyingImportedOther = existing.typeKey === 'other_sport' && dto.typeKey !== undefined;
      if (!isEditableSource(existing.source) && !classifyingImportedOther && (dto.startedAt || dto.durationSec !== undefined || dto.metrics)) {
        throw new ConflictException('Imported activities cannot be edited. You can add a note or delete it.');
      }

      const current = toEngineActivity(existing);
      const metrics: ActivityMetrics = dto.metrics ? { ...dto.metrics } : current.metrics;
      // The edit form does not carry the match result: keep the one already stored.
      if (dto.metrics && dto.metrics.match === undefined && current.metrics.match) metrics.match = current.metrics.match;
      // Older app builds send the score without the sets or the grade they do not know: keep them.
      const kept = current.metrics.match;
      if (dto.metrics?.match && dto.metrics.match.sets === undefined && kept?.sets && dto.metrics.match.scoreFor === kept.scoreFor && dto.metrics.match.scoreAgainst === kept.scoreAgainst) metrics.match = { ...dto.metrics.match, sets: kept.sets };
      if (dto.metrics && dto.metrics.grade === undefined && current.metrics.grade) metrics.grade = current.metrics.grade;
      // The app's edit form does not send the heat map back.
      if (dto.metrics && dto.metrics.heatmap === undefined && current.metrics.heatmap) metrics.heatmap = current.metrics.heatmap;
      if (dto.metrics && dto.metrics.pitchFormat === undefined && current.metrics.pitchFormat) metrics.pitchFormat = current.metrics.pitchFormat;
      // Same for the WOD score, which older app builds do not know about. Null clears it.
      if (dto.metrics && dto.metrics.wod === undefined && current.metrics.wod && hasWodScore(dto.typeKey ?? existing.typeKey)) metrics.wod = current.metrics.wod;
      // Sets written from the WOD's movements are rebuilt below, never edited.
      const fromWod = (current.metrics.sets ?? []).filter((s) => s.fromWod);
      const typed = current.metrics.sets?.filter((s) => !s.fromWod);
      if (metrics.sets) {
        metrics.sets = dto.metrics?.sets ? keepSetDetails(withoutEchoed(dto.metrics.sets, fromWod), typed ?? []) : typed;
      }
      const startedAt = dto.startedAt ?? current.startedAt;
      const durationSec = dto.durationSec ?? current.durationSec;
      const typeKey = dto.typeKey ?? existing.typeKey;
      const selectedType = getActivityType(typeKey);
      if (!selectedType) throw new BadRequestException('Unknown activity type.');
      const offset = dto.utcOffsetMinutes ?? existing.utcOffsetMinutes ?? profile.utcOffsetMinutes;
      const localDate = localDateFor(startedAt, offset);
      const indoor = dto.indoor ?? existing.indoor;
      const assisted = dto.assisted ?? existing.assisted;
      const engineInput: ActivityInput = { typeKey, startedAt, durationSec, source: existing.source, metrics, indoor, assisted, sessionGroupId: existing.sessionGroupId };

      const sameDay = (await tx.activity.findMany({ where: { userId, deletedAt: null, localDate, id: { not: id }, status: { in: ['accepted', 'flagged'] } }, include: { sets: true } })).map(toEngineActivity);
      const validation = validateActivity(engineInput, { now: this.clock.now().toISOString(), profile: athlete, sameDay });
      if (validation.status === 'rejected') {
        throw new UnprocessableEntityException({ message: 'These changes could not be saved.', issues: validation.issues, code: 'activity_rejected' });
      }

      const oldKeys = (await tx.recordEntry.findMany({ where: { activityId: id }, select: { key: true } })).map((r) => r.key);
      await tx.assessment.deleteMany({ where: { activityId: id } });
      await tx.recordEntry.deleteMany({ where: { activityId: id } });
      await tx.activitySet.deleteMany({ where: { activityId: id } });

      const { sets: typedSets, ...rest } = metrics;
      const logged = typedSets ?? [];
      if (typeKey === 'bjj') rest.bjj = await storedBjj(tx, userId, rest.bjj, { keepBelt: current.metrics.bjj?.belt ?? null });
      if (rest.match) rest.match = storedMatch(typeKey, rest.match);
      if (rest.wod) rest.wod = hasWodScore(typeKey) || dto.metrics?.wod ? storedWod(typeKey, rest.wod) : null;
      const sets = [...logged.map((s) => ({ ...s, fromWod: false })), ...wodSets(rest.wod, rest.rounds, logged)];
      const activity = await tx.activity.update({
        where: { id },
        data: {
          startedAt: new Date(startedAt),
          typeKey,
          category: selectedType.category,
          disciplineKey: selectedType.disciplineKey ?? null,
          durationSec,
          localDate,
          utcOffsetMinutes: offset,
          metrics: json(rest),
          notes: dto.notes === undefined ? existing.notes : dto.notes,
          indoor,
          assisted,
          status: validation.status,
          validationIssues: validation.issues.length > 0 ? json(validation.issues) : json([]),
          editedAt: this.clock.now(),
          // A recorded session whose time or GPS numbers were changed by hand is no longer what was recorded.
          ...(existing.source === 'live' && changesRecording(current, { startedAt, durationSec, metrics }) ? { source: 'manual' as const } : {}),
          sets: sets?.length ? { create: sets.map((s, i) => ({ position: i, exerciseKey: s.exerciseKey, reps: s.reps, weightKg: s.weightKg ?? 0, holdSec: s.holdSec ?? null, rpe: s.rpe ?? null, restSec: s.restSec ?? null, distanceM: s.distanceM ?? null, calories: s.calories ?? null, style: s.style ?? null, tempo: s.tempo ?? null, percent1rm: s.percent1rm ?? null, heightCm: s.heightCm ?? null, complex: s.complex ?? null, isWarmup: s.isWarmup ?? false, fromWod: s.fromWod ?? false })) } : undefined,
        },
      });
      const newKeys = await this.writeDerived(tx, userId, activity, engineInput, athlete);
      const changedDates = await recomputeRecords({ tx, userId }, [...oldKeys, ...newKeys]);
      return {
        value: { activity, validation },
        trigger: { type: 'activity_updated', ref: id, dates: [existing.localDate, localDate, ...changedDates] },
        events: await this.recordEvents(tx, id),
      };
    });
    return { ...value, progress: summarise(outcome), ...(await this.xpReport(userId, value.activity)) };
  }

  /**
   * Replace a BJJ session's rolls, gi and competition details. Allowed on
   * imported sessions too: a watch records the time, never the rolls. Display
   * only, so nothing is recalculated.
   */
  async setBjj(userId: string, id: string, bjj: NonNullable<ActivityMetrics['bjj']>): Promise<Activity> {
    const existing = await this.prisma.activity.findFirst({ where: { id, userId, deletedAt: null } });
    if (!existing) throw new NotFoundException('Activity not found.');
    if (existing.typeKey !== 'bjj') throw new ConflictException('Only Brazilian Jiu-Jitsu sessions have rolls.');
    const metrics = (existing.metrics ?? {}) as ActivityMetrics;
    const stored = await storedBjj(this.prisma, userId, bjj, { keepBelt: metrics.bjj?.belt ?? null });
    return this.prisma.activity.update({ where: { id }, data: { metrics: json({ ...metrics, bjj: stored, rounds: stored.rolls?.length || metrics.rounds || undefined }), editedAt: this.clock.now() } });
  }

  /**
   * Set (or clear, with null) how a match went. Allowed on imported sessions too: a watch
   * records the time and heart rate, never the result. Display only, so nothing is recalculated.
   */
  async setMatch(userId: string, id: string, match: MatchDetails | null): Promise<Activity> {
    const existing = await this.prisma.activity.findFirst({ where: { id, userId, deletedAt: null } });
    if (!existing) throw new NotFoundException('Activity not found.');
    if (!hasMatch(existing.typeKey)) throw new ConflictException('This sport has no match result.');
    const { match: _old, ...metrics } = (existing.metrics ?? {}) as ActivityMetrics;
    // An older app build does not send the sets back: keep them while the score is the same.
    const before = _old as MatchDetails | null | undefined;
    const same = !!match && match.sets === undefined && !!before?.sets && match.scoreFor === before.scoreFor && match.scoreAgainst === before.scoreAgainst;
    const stored = storedMatch(existing.typeKey, same ? { ...match, sets: before!.sets } : match);
    return this.prisma.activity.update({ where: { id }, data: { metrics: json(stored ? { ...metrics, match: stored } : metrics), editedAt: this.clock.now() } });
  }

  async setPitchFormat(userId: string, id: string, format: FootballFormat | null): Promise<Activity> {
    const existing = await this.prisma.activity.findFirst({ where: { id, userId, deletedAt: null } });
    if (!existing) throw new NotFoundException('Activity not found.');
    if (existing.typeKey !== 'football') throw new ConflictException('Only football has pitch formats.');
    const { pitchFormat: _old, ...metrics } = (existing.metrics ?? {}) as ActivityMetrics;
    // How the session is drawn, not what was recorded: it is not marked as edited.
    return this.prisma.activity.update({ where: { id }, data: { metrics: json(format ? { ...metrics, pitchFormat: format } : metrics) } });
  }

  /**
   * Delete an activity. The row is soft-deleted (history can still explain
   * past calculations); everything derived from it, evidence, records, XP,
   * quest progress, is removed or recomputed in the same transaction.
   */
  async remove(userId: string, id: string): Promise<{ progress: ActivityWriteResponse['progress'] }> {
    const { outcome } = await this.progression.mutate(userId, async (tx) => {
      const existing = await tx.activity.findFirst({ where: { id, userId, deletedAt: null } });
      if (!existing) throw new NotFoundException('Activity not found.');
      const keys = (await tx.recordEntry.findMany({ where: { activityId: id }, select: { key: true } })).map((r) => r.key);
      await tx.assessment.deleteMany({ where: { activityId: id } });
      await tx.recordEntry.deleteMany({ where: { activityId: id } });
      await tx.activity.update({ where: { id }, data: { deletedAt: this.clock.now() } });
      // Location data does not outlive the session it belongs to.
      await tx.activityRoute.deleteMany({ where: { activityId: id } });
      const changedDates = await recomputeRecords({ tx, userId }, keys);
      return {
        value: null,
        trigger: { type: 'activity_deleted', ref: id, dates: [existing.localDate, ...changedDates] },
        events: [{ type: 'activity_removed', payload: { activityId: id, typeKey: existing.typeKey, localDate: existing.localDate } }],
      };
    });
    return { progress: summarise(outcome) };
  }

  // ───────────────────────── queries ─────────────────────────

  async list(userId: string, query: ListActivitiesDto) {
    const rows = await this.prisma.activity.findMany({
      where: {
        userId,
        deletedAt: null,
        status: query.status ?? { in: ['accepted', 'flagged'] },
        ...(query.typeKey ? { typeKey: query.typeKey } : {}),
        ...(query.category ? { category: query.category } : {}),
        ...(query.from || query.to ? { localDate: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
      },
      include: { sets: { orderBy: { position: 'asc' } }, photos: { orderBy: { createdAt: 'desc' }, select: { id: true, caption: true, createdAt: true } } },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, query.limit);
    const xp = await this.xpByActivity(userId, page.map((a) => a.localDate));
    return {
      items: page.map((a) => ({ ...a, sets: withEffort(a.sets), xp: xp.get(a.id) ?? 0 })),
      nextCursor: rows.length > query.limit ? page[page.length - 1]!.id : null,
    };
  }

  async classificationReview(userId: string, historyFloor: string | null = null) {
    return this.prisma.activity.findMany({
      where: { userId, deletedAt: null, typeKey: 'other_sport', source: { notIn: ['manual', 'live'] }, status: { in: ['accepted', 'flagged'] }, ...(historyFloor ? { localDate: { gte: historyFloor } } : {}) },
      orderBy: { startedAt: 'desc' },
      take: 100,
      select: { id: true, typeKey: true, startedAt: true, durationSec: true, source: true, sourceApp: true, sourceDevice: true, metrics: true, status: true },
    });
  }

  async get(userId: string, id: string) {
    const activity = await this.prisma.activity.findFirst({
      where: { id, userId, deletedAt: null },
      include: { sets: { orderBy: { position: 'asc' } }, photos: { orderBy: { createdAt: 'desc' }, select: { id: true, caption: true, createdAt: true } }, assessments: { where: { deletedAt: null } }, records: true, route: { select: { polyline: true } }, savedRoute: { select: { id: true, name: true } }, savedAs: { where: { userId }, select: { id: true }, take: 1 } },
    });
    if (!activity) throw new NotFoundException('Activity not found.');
    const entries = (await this.prisma.xpEntry.findMany({ where: { userId, localDate: activity.localDate } })).filter(
      (e) => e.sourceId === id || e.sourceId.startsWith(`${id}:`) || (e.detail as { activityId?: string } | null)?.activityId === id,
    );
    return {
      ...activity,
      // The athlete's own view: the full route, ends included.
      route: activity.route?.polyline ?? null,
      // Saved route made from this session, if any (so the app shows "Saved" instead of "Save route").
      savedAs: activity.savedAs[0]?.id ?? null,
      sets: withEffort(activity.sets),
      assessments: activity.assessments.map((a) => ({ ...a, typeName: getAssessmentType(a.typeKey)?.name ?? a.typeKey })),
      xp: entries.reduce((s, e) => s + e.amount, 0),
      xpEntries: entries,
      trophies: await this.trophiesEarnedBy(userId, id),
    };
  }

  /**
   * Trophies the recalculation after logging or editing this session unlocked,
   * still held, for the share card. Sessions logged before runs recorded them get none.
   */
  private async trophiesEarnedBy(userId: string, activityId: string): Promise<{ key: string; title: string; description: string; category: string; icon: string }[]> {
    const runs = await this.prisma.calculationRun.findMany({ where: { userId, triggerRef: activityId, trigger: { in: ['activity_created', 'activity_updated'] } }, select: { changes: true } });
    const keys = [...new Set(runs.flatMap((r) => (Array.isArray(r.changes) ? r.changes : [])
      .flatMap((c) => (c && typeof c === 'object' && (c as { kind?: unknown }).kind === 'achievement' ? [String((c as { key?: unknown }).key)] : []))))];
    if (keys.length === 0) return [];
    const held = await this.prisma.userAchievement.findMany({ where: { userId, key: { in: keys }, achievement: { active: true } }, select: { achievement: { select: { key: true, title: true, description: true, category: true, icon: true } } } });
    // The biggest first: it leads the share card.
    // Two tiers of one ladder at once (Bronze and Silver): only the top one shows.
    return topTiers(held.map((h) => h.achievement)).sort((a, b) => trophyWeight(b.key) - trophyWeight(a.key));
  }

  /** Per-day totals for the last `days` days: the dashboard's daily progression strip. */
  async daily(userId: string, days: number) {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId } });
    const now = this.clock.now();
    const dates = Array.from({ length: days }, (_, i) => localDateFor(new Date(now.getTime() - (days - 1 - i) * 86_400_000), profile.utcOffsetMinutes));
    const [activities, xp] = await Promise.all([
      this.prisma.activity.findMany({ where: { userId, deletedAt: null, status: { in: ['accepted', 'flagged'] }, localDate: { gte: dates[0] } }, select: { localDate: true, durationSec: true, typeKey: true } }),
      this.prisma.xpEntry.groupBy({ by: ['localDate'], where: { userId, localDate: { gte: dates[0] } }, _sum: { amount: true } }),
    ]);
    return {
      days: dates.map((date) => {
        const day = activities.filter((a) => a.localDate === date);
        const training = day.filter((a) => getActivityType(a.typeKey)?.isTraining);
        return {
          date,
          sessions: training.length,
          trainingMinutes: Math.round(training.reduce((s, a) => s + a.durationSec, 0) / 60),
          logs: day.length,
          xp: xp.find((x) => x.localDate === date)?._sum.amount ?? 0,
        };
      }),
    };
  }

  private async xpByActivity(userId: string, dates: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (dates.length === 0) return map;
    const entries = await this.prisma.xpEntry.findMany({ where: { userId, localDate: { in: [...new Set(dates)] }, sourceType: { in: ['activity', 'habit', 'record'] } } });
    for (const e of entries) {
      const activityId = (e.detail as { activityId?: string } | null)?.activityId ?? e.sourceId.split(':')[0]!;
      map.set(activityId, (map.get(activityId) ?? 0) + e.amount);
    }
    return map;
  }
}
