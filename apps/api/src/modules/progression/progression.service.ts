import {
  ascentRate,
  bracketForRank,
  computeMastery,
  computeProgression,
  computeRediscovery,
  currentGrade,
  gradeTimeline,
  matHoursSince,
  ENGINE_VERSION,
  getAssessmentType,
  getClass,
  getEdition,
  getDiscipline,
  getRace,
  getRank,
  isoWeekKey,
  getActivityType,
  newlyUnlocked,
  noLongerEarned,
  dailyStreak,
  RANKS,
  XP_RULES_VERSION,
  type AchievementCondition,
  type AchievementFacts,
  sportFamilyOf,
  signatureMetrics,
  bestSignatureTrophy,
  BENCHMARK_ASSESSMENTS,
  type AttributeResult,
  type ProgressionResult,
  ownedStickerIds,
} from '@ascensis/engine';
import { pausesFor } from './pause.js';
import { loadCycleProtection } from '../cycle/cycle-data.js';
import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Clock, todayFor } from '../../common/dates.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { type NewNotification, NotificationsService, type PendingPush } from '../notifications/notifications.service.js';
import { toAthleteProfile, toEngineActivity, toEvidence, toMilestone } from './mappers.js';
import { rescoreBelts, syncCurrentBelts, toGradeRecord } from '../assessments/belts.js';
import { friendWeek, pairUp, syncFriendQuest } from './friend-quests.js';
import { claimQuest, markDailySwapped, syncQuests } from './quest-sync.js';
import { settleRivalries, syncChallenges, syncCollective, syncGuildRewards } from './social-sync.js';
import type { GameEvent, RecalcOutcome, RecalcTrigger, SyncContext } from './types.js';
import { syncActivityXp, syncRecordXp, totalXp } from './xp-sync.js';

const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const changed = (a: number | null | undefined, b: number | null | undefined): boolean => (a ?? null) !== (b ?? null);

/**
 * The authoritative progression pipeline.
 *
 * Every write that can affect a character (an activity, an assessment, a
 * milestone, a claimed quest, a profile change…) ends by calling
 * `recalculate`. The pipeline reloads the athlete's source records, runs the
 * engine, and replaces the cached state. Clients never submit XP, level,
 * rank, power or attribute values, there is no endpoint that accepts them.
 */
/** True when the cached calculation predates the athlete's current day or was made by another engine version. */
export function isStale(calculatedAt: Date | null, engineVersion: string | null, utcOffsetMinutes: number, now: Date): boolean {
  return !calculatedAt || todayFor(utcOffsetMinutes, calculatedAt) !== todayFor(utcOffsetMinutes, now) || engineVersion !== ENGINE_VERSION;
}

@Injectable()
export class ProgressionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
  ) {}

  async recalculate(userId: string, trigger: RecalcTrigger): Promise<RecalcOutcome> {
    const pending: PendingPush[] = [];
    const outcome = await this.prisma.$transaction(
      async (tx) => {
        // Serialise recalculations per athlete: two concurrent writes must not interleave.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        return this.run(tx, userId, trigger, pending);
      },
      { timeout: 45_000, maxWait: 15_000 },
    );
    // Pushes go out only after the data they announce is committed.
    void this.notifications.push(pending);
    return outcome;
  }

  /** Claim every completed quest at once, with a single recalculation. */
  async claimAllQuests(userId: string): Promise<RecalcOutcome & { claimed: { count: number; xp: number } }> {
    const pending: PendingPush[] = [];
    const outcome = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        const base = await this.loadContext(tx, userId);
        const ready = await tx.userQuest.findMany({ where: { userId, status: 'completed' }, select: { id: true }, orderBy: { completedAt: 'asc' } });
        let xp = 0;
        let count = 0;
        for (const { id } of ready) {
          const claimed = await claimQuest(base, id);
          if (!claimed) continue;
          if (claimed.achievementKey) await this.grantAchievement(base, claimed.achievementKey);
          xp += claimed.xp;
          count++;
        }
        if (count === 0) throw new ConflictException('There is nothing to claim right now.');
        const run = await this.run(tx, userId, { type: 'quest_claimed', ref: 'all' }, pending, base.events);
        return { ...run, claimed: { count, xp } };
      },
      { timeout: 45_000, maxWait: 15_000 },
    );
    void this.notifications.push(pending);
    return outcome;
  }

  /**
   * Run a write and the recalculation it requires in one transaction.
   * If the recalculation fails, the write is rolled back with it, a stored
   * activity can never exist without its effects having been applied.
   */
  async mutate<T>(userId: string, work: (tx: Tx) => Promise<{ value: T; trigger: RecalcTrigger; events?: GameEvent[] }>): Promise<{ value: T; outcome: RecalcOutcome }> {
    const pending: PendingPush[] = [];
    const result = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        const { value, trigger, events } = await work(tx);
        const outcome = await this.run(tx, userId, trigger, pending, events ?? []);
        return { value, outcome };
      },
      { timeout: 45_000, maxWait: 15_000 },
    );
    void this.notifications.push(pending);
    return result;
  }

  /** Claim a completed quest and recalculate in the same transaction. */
  async claimQuest(userId: string, questId: string): Promise<RecalcOutcome & { claimed: { xp: number; title: string } }> {
    const pending: PendingPush[] = [];
    const outcome = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        const base = await this.loadContext(tx, userId);
        const claimed = await claimQuest(base, questId);
        if (!claimed) throw new ConflictException('This quest is not ready to be claimed.');
        if (claimed.achievementKey) await this.grantAchievement(base, claimed.achievementKey);
        const run = await this.run(tx, userId, { type: 'quest_claimed', ref: questId }, pending, base.events);
        return { ...run, claimed: { xp: claimed.xp, title: claimed.title } };
      },
      { timeout: 45_000, maxWait: 15_000 },
    );
    void this.notifications.push(pending);
    return outcome;
  }

  /**
   * Pair the athlete for this week's friend quest if they are not paired yet,
   * so a new friendship does not wait for the next recalculation. The full
   * recalculation runs only when a pair was actually created.
   */
  async ensureFriendQuest(userId: string): Promise<void> {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { utcOffsetMinutes: true } });
    if (!profile) return;
    const week = friendWeek(todayFor(profile.utcOffsetMinutes, this.clock.now()));
    if (await this.prisma.friendQuestMember.findUnique({ where: { periodKey_userId: { periodKey: week.periodKey, userId } } })) return;
    const pending: PendingPush[] = [];
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        if ((await pausesFor(tx, userId, this.clock.now())).paused) return;
        if (!(await tx.character.findUnique({ where: { userId }, select: { userId: true } }))) return;
        const base = await this.loadContext(tx, userId);
        if (!(await pairUp(base, week))) return;
        pending.push(...(await this.notifications.create(base.notifications as NewNotification[], tx)));
        await this.run(tx, userId, { type: 'friend_quest_paired' }, pending);
      },
      { timeout: 45_000, maxWait: 15_000 },
    );
    void this.notifications.push(pending);
  }

  /** Swap one of today's daily quests for another; the recalculation assigns the replacement. */
  async swapDailyQuest(userId: string, questId: string): Promise<RecalcOutcome> {
    const pending: PendingPush[] = [];
    const outcome = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        const base = await this.loadContext(tx, userId);
        const result = await markDailySwapped(base, questId);
        if (result === 'not_found') throw new NotFoundException('Quest not found.');
        if (result === 'not_swappable') throw new ConflictException('Only an unfinished daily quest from today can be swapped.');
        if (result === 'limit') throw new ConflictException('You have already swapped a daily quest today.');
        return this.run(tx, userId, { type: 'quest_swapped', ref: questId }, pending);
      },
      { timeout: 45_000, maxWait: 15_000 },
    );
    void this.notifications.push(pending);
    return outcome;
  }

  /**
   * Recalculate if the cached state predates the athlete's current day
   * (assigns the day's quests, expires old ones, refreshes freshness).
   */
  async ensureFresh(userId: string): Promise<void> {
    const row = await this.prisma.character.findUnique({ where: { userId }, select: { calculatedAt: true, engineVersion: true, user: { select: { profile: { select: { utcOffsetMinutes: true } } } } } });
    if (!row) return;
    if (isStale(row.calculatedAt, row.engineVersion, row.user.profile?.utcOffsetMinutes ?? 0, this.clock.now())) await this.refresh(userId, row.engineVersion);
  }

  /** The daily (or engine-upgrade) recalculation, for a caller that has already decided it is due. */
  async refresh(userId: string, engineVersion: string | null): Promise<void> {
    await this.recalculate(userId, { type: engineVersion !== ENGINE_VERSION ? 'engine_upgraded' : 'daily_refresh' });
  }

  private async loadContext(tx: Tx, userId: string): Promise<SyncContext & { utcOffsetMinutes: number }> {
    const profile = await tx.profile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Account not found.');
    const now = this.clock.now();
    const rows = await tx.activity.findMany({ where: { userId, deletedAt: null, status: { in: ['accepted', 'flagged'] } }, include: { sets: true } });
    return {
      tx,
      userId,
      now,
      today: todayFor(profile.utcOffsetMinutes, now),
      profile: toAthleteProfile(profile),
      activities: rows.map(toEngineActivity),
      events: [],
      notifications: [],
      utcOffsetMinutes: profile.utcOffsetMinutes,
    };
  }

  private async grantAchievement(ctx: SyncContext, key: string): Promise<boolean> {
    const def = await ctx.tx.achievementDefinition.findUnique({ where: { key } });
    if (!def || !def.active) return false;
    const existing = await ctx.tx.userAchievement.findUnique({ where: { userId_key: { userId: ctx.userId, key } } });
    if (existing) return false;
    await ctx.tx.userAchievement.create({ data: { userId: ctx.userId, key } });
    if (def.xp > 0) {
      await ctx.tx.xpEntry.upsert({
        where: { userId_sourceType_sourceId: { userId: ctx.userId, sourceType: 'achievement', sourceId: key } },
        create: { userId: ctx.userId, amount: def.xp, sourceType: 'achievement', sourceId: key, localDate: ctx.today, reason: `Achievement: ${def.title}`, rulesVersion: XP_RULES_VERSION },
        update: {},
      });
    }
    // Practice trophies backfilled by an engine upgrade arrive quietly: dozens at once would bury the celebration.
    if (ctx.quiet && (key.startsWith('practice_') || key.startsWith('sig_'))) return true;
    if (ctx.quietKeys?.has(key)) return true;
    ctx.events.push({ type: 'achievement_unlocked', payload: { key, title: def.title, description: def.description, icon: def.icon, category: def.category, xp: def.xp } });
    ctx.notifications.push({ userId: ctx.userId, category: 'achievement', title: 'Achievement unlocked', body: def.title, data: { screen: 'achievements', key } });
    return true;
  }

  private async run(tx: Tx, userId: string, trigger: RecalcTrigger, pending: PendingPush[], carriedEvents: GameEvent[] = []): Promise<RecalcOutcome> {
    const ctx = await this.loadContext(tx, userId);
    ctx.events.push(...carriedEvents);
    ctx.quiet = trigger.type === 'engine_upgraded';
    ctx.triggerRef = trigger.ref;
    const { today, now } = ctx;

    const character = await tx.character.findUnique({ where: { userId } });
    if (!character) throw new ConflictException('Create your character first.');
    const enrollments = await tx.userDiscipline.findMany({ where: { userId } });
    // Engine 1.4 re-levelled the belt ladders: belt evidence is re-derived from its milestones.
    if (trigger.type === 'engine_upgraded') await rescoreBelts(tx, userId);
    const assessmentRows = await tx.assessment.findMany({ where: { userId, deletedAt: null } });
    const milestoneRows = await tx.milestone.findMany({ where: { userId, deletedAt: null } });
    const requests = await tx.reassessmentRequest.findMany({ where: { userId } });
    const gameRows = await tx.gameResult.findMany({ where: { userId }, select: { gameKey: true, level: true, points: true, localDate: true, playedAt: true, createdAt: true } });
    const history = await tx.powerSnapshot.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 60, select: { createdAt: true, overall: true, overallIndex: true, physical: true, rankPower: true } });
    const previousStates = new Map((await tx.attributeState.findMany({ where: { userId } })).map((s) => [s.attributeKey, s]));
    const xpBefore = await totalXp(ctx);

    // ── 1. practising a discipline enrols the athlete in it ──
    const mastery = computeMastery(ctx.activities);
    const known = new Set(enrollments.map((e) => e.disciplineKey));
    const { removedDisciplines } = await tx.profile.findUniqueOrThrow({ where: { userId }, select: { removedDisciplines: true } });
    const removedAt = removedDisciplines as Record<string, string>;
    for (const key of Object.keys(mastery.byDiscipline)) {
      if (known.has(key) || !getDiscipline(key)) continue;
      // One the athlete removed comes back only with a session recorded after that.
      const since = removedAt[key];
      if (since && !(await tx.activity.count({ where: { userId, disciplineKey: key, deletedAt: null, status: 'accepted', createdAt: { gt: new Date(since) } } }))) continue;
      const created = await tx.userDiscipline.create({ data: { userId, disciplineKey: key, origin: 'practised', isPrimary: enrollments.length === 0 } });
      enrollments.push(created);
      known.add(key);
    }
    // Nobody chose a main sport (setup skipped): it follows what they train most, not whatever was logged first.
    if (!enrollments.some((e) => e.origin === 'declared')) {
      const sessions = (key: string) => mastery.byDiscipline[key]?.sessions ?? 0;
      const current = enrollments.find((e) => e.isPrimary);
      const top = enrollments.reduce<(typeof enrollments)[number] | undefined>((best, e) => (!best || sessions(e.disciplineKey) > sessions(best.disciplineKey) ? e : best), current);
      if (top && top !== current) {
        await tx.userDiscipline.updateMany({ where: { userId }, data: { isPrimary: false } });
        await tx.userDiscipline.update({ where: { id: top.id }, data: { isPrimary: true } });
        for (const e of enrollments) e.isPrimary = e.id === top.id;
      }
    }
    const disciplines = enrollments.map((e) => ({ key: e.disciplineKey, isPrimary: e.isPrimary, declaredYears: e.declaredYears }));
    await syncCurrentBelts(tx, userId, milestoneRows);

    // ── 2. XP ledger for the affected days ──
    const rediscovery = computeRediscovery(mastery, disciplines, today);
    const rediscoveryMultipliers = Object.fromEntries(rediscovery.filter((r) => r.active).map((r) => [r.disciplineKey, r.xpMultiplier]));
    const dates = trigger.dates ?? [];
    await syncActivityXp(ctx, dates, rediscoveryMultipliers);
    await syncRecordXp(ctx, dates);

    // ── 3. quests, challenges, collective goals, rivalries ──
    const since = dates.length > 0 ? [...dates].sort()[0]! : today;
    const pause = await pausesFor(tx, userId, now);
    // Protected rest days (cycle symptom days, only while the feature is on). Used inside the engine only.
    const cycle = await loadCycleProtection(tx, userId, today, since);
    const notApplicable = (await tx.profile.findUniqueOrThrow({ where: { userId }, select: { notApplicableAttributes: true } })).notApplicableAttributes;
    const recordRows = await tx.recordEntry.findMany({ where: { userId, isRecord: true, activity: { deletedAt: null, status: 'accepted' } }, select: { key: true, localDate: true } });
    await syncQuests(ctx, {
      level: character.level,
      enrolledDisciplines: disciplines.map((d) => d.key),
      rediscoveryActive: rediscovery.some((r) => r.active),
      assessments: assessmentRows.filter((a) => !a.activityId && !a.milestoneId && a.status !== 'rejected').map((a) => ({ typeKey: a.typeKey, localDate: a.localDate, source: a.source })),
      records: recordRows,
      since,
      paused: pause.paused,
      protectedDates: cycle.protectedDates,
      gentleToday: cycle.gentleToday,
    });
    await syncFriendQuest(ctx, { paused: pause.paused });
    await syncChallenges(ctx, since);
    await syncCollective(ctx);
    await syncGuildRewards(ctx);
    await settleRivalries(ctx);

    // ── 4. run the engine (repeat while achievements add XP) ──
    const evidence = assessmentRows.map(toEvidence);
    const compute = (xp: number): ProgressionResult =>
      computeProgression({
        now: now.toISOString(),
        today,
        pauses: pause.intervals,
        protectedDates: cycle.protectedDates,
        notApplicable: notApplicable,
        profile: ctx.profile,
        disciplines,
        activities: ctx.activities,
        evidence,
        milestones: milestoneRows.map(toMilestone),
        totalXp: xp,
        currentRaceKey: character.raceKey,
        powerHistory: [...history].reverse().map((h) => ({ at: h.createdAt.toISOString(), overall: h.overall })),
        requestedReassessments: requests.map((r) => r.attributeKey),
        gameResults: gameRows.map((g) => ({ gameKey: g.gameKey, level: g.level, points: g.points, localDate: g.localDate, solvedAt: (g.playedAt ?? g.createdAt).toISOString() })),
      });

    let xpAfter = await totalXp(ctx);
    let result = compute(xpAfter);
    for (let pass = 0; pass < 3; pass++) {
      const granted = await this.syncAchievements(ctx, result, character.raceKey, rediscovery.some((r) => r.active));
      if (!granted) break;
      const next = await totalXp(ctx);
      if (next === xpAfter) break;
      xpAfter = next;
      result = compute(xpAfter);
    }

    // ── 5. persist ──
    const changes: Record<string, unknown>[] = [];
    // The run row is written at the end, and only when something moved: most daily refreshes change nothing,
    // and an empty run is hidden by the app anyway. Snapshots are collected and inserted in one statement each.
    const run = { id: randomUUID() };
    const attributeSnapshots: Prisma.AttributeSnapshotCreateManyInput[] = [];
    let powerSnapshot: Prisma.PowerSnapshotCreateManyInput | null = null;

    for (const a of result.attributes) {
      const prev = previousStates.get(a.key);
      const isEmpty = a.current === null && a.masteryHours === 0;
      if (!prev && isEmpty) continue;

      // Lifestyle and mind peaks are a running maximum kept by the store (the engine reports the current value).
      const rolling = a.layer === 'lifestyle' || a.layer === 'mind';
      const peak = rolling ? (a.current === null ? (prev?.peak ?? null) : Math.max(prev?.peak ?? 0, a.current)) : a.peak;
      const peakAt = rolling ? (peak !== null && peak !== (prev?.peak ?? null) ? now : (prev?.peakAt ?? null)) : a.peakAt ? new Date(a.peakAt) : null;
      // Historical mastery never decreases through time or a change of sport; it can only drop if the underlying records are removed.
      const data = {
        layer: a.layer,
        disciplineKey: a.disciplineKey,
        current: a.current,
        peak,
        peakAt,
        masteryHours: a.masteryHours,
        masteryUnit: a.masteryUnit,
        masteryTier: a.masteryTier,
        confidence: a.confidence,
        confidenceLevel: a.confidenceLevel,
        freshness: a.freshness,
        needsReassessment: a.needsReassessment,
        lastEvidenceAt: a.lastEvidenceAt ? new Date(a.lastEvidenceAt) : null,
        coverage: a.coverage,
        effective: a.effective,
        detail: json({ indicators: a.indicators, peakEffective: a.peakEffective }),
      };
      const valueChanged = !prev || changed(prev.current, a.current) || changed(prev.peak, peak) || prev.confidenceLevel !== a.confidenceLevel;
      const anyChanged = valueChanged || !prev || prev.masteryHours !== a.masteryHours || prev.freshness !== a.freshness || prev.needsReassessment !== a.needsReassessment || changed(prev.confidence, a.confidence);
      if (!anyChanged) continue;

      await tx.attributeState.upsert({ where: { userId_attributeKey: { userId, attributeKey: a.key } }, create: { userId, attributeKey: a.key, ...data }, update: data });
      if (valueChanged) {
        attributeSnapshots.push({ userId, attributeKey: a.key, current: a.current, peak, confidence: a.confidence, confidenceLevel: a.confidenceLevel, masteryHours: a.masteryHours, runId: run.id });
        changes.push({
          kind: 'attribute',
          key: a.key,
          name: a.name,
          current: { from: prev?.current ?? null, to: a.current },
          peak: { from: prev?.peak ?? null, to: peak },
          confidence: { from: prev?.confidenceLevel ?? 'none', to: a.confidenceLevel },
          evidenceIds: a.indicators.flatMap((i) => i.evidenceIds),
        });
      }
    }

    // Specialization ratings (leaderboards + legacy board).
    const ratingKeys = new Set(result.power.specializations.map((s) => s.disciplineKey));
    for (const s of result.power.specializations) {
      const m = result.disciplineMastery.find((d) => d.disciplineKey === s.disciplineKey);
      const data = { power: s.power, confidence: s.confidence, confidenceLevel: s.confidenceLevel, masteryHours: m?.hours ?? 0, masteryTier: m?.tier ?? 'Untested' };
      await tx.specializationRating.upsert({ where: { userId_disciplineKey: { userId, disciplineKey: s.disciplineKey } }, create: { userId, disciplineKey: s.disciplineKey, ...data }, update: data });
    }
    await tx.specializationRating.deleteMany({ where: { userId, disciplineKey: { notIn: [...ratingKeys] } } });

    // Power snapshot when a rating moved.
    const last = history[0];
    const overallIndex = result.power.overall / 100;
    if (!last || last.overall !== result.power.overall || last.physical !== result.power.physical || last.rankPower !== result.rank.rankPower) {
      powerSnapshot = {
        userId,
        overall: result.power.overall,
        physical: result.power.physical,
        rankPower: result.rank.rankPower,
        overallIndex,
        specializations: json(result.power.specializations.map((s) => ({ disciplineKey: s.disciplineKey, name: s.name, power: s.power, confidenceLevel: s.confidenceLevel }))),
        breakdown: json(result.power.breakdown),
        confidence: result.power.confidence,
        formulaVersion: result.power.formulaVersion,
        runId: run.id,
      };
      changes.push({ kind: 'power', overall: { from: last?.overall ?? null, to: result.power.overall }, physical: { from: last?.physical ?? null, to: result.power.physical }, rankPower: { from: last?.rankPower ?? null, to: result.rank.rankPower } });
    }

    // Ascent rate: headroom closed against the snapshot from ~28 days ago.
    const monthAgo = now.getTime() - 28 * 86_400_000;
    const reference = history.find((h) => h.createdAt.getTime() <= monthAgo) ?? (history.length > 0 && now.getTime() - history[history.length - 1]!.createdAt.getTime() >= 7 * 86_400_000 ? history[history.length - 1] : undefined);
    const rate = reference ? ascentRate(reference.overallIndex, overallIndex) : 0;

    // ── 6. level, rank, class and evolution events ──
    const events = ctx.events;
    if (result.level.level > character.level) {
      events.push({ type: 'level_up', payload: { from: character.level, to: result.level.level } });
    }
    const previousTier = character.rankTier;
    const rankDef = getRank(result.rank.rankKey)!;
    if (rankDef.tier > previousTier) {
      for (const r of RANKS.filter((x) => x.tier > previousTier && x.tier <= rankDef.tier)) {
        await tx.rankHistory.upsert({
          where: { characterId_rankKey: { characterId: character.id, rankKey: r.key } },
          create: { characterId: character.id, rankKey: r.key, tier: r.tier, rankPower: result.rank.rankPower },
          update: { revokedAt: null },
        });
      }
      events.push({ type: 'rank_up', payload: { from: character.rankKey, to: rankDef.key, name: rankDef.name, epithet: rankDef.epithet, lore: rankDef.lore, color: rankDef.color } });
      ctx.notifications.push({ userId, category: 'milestone', title: `Rank earned: ${rankDef.name}`, body: rankDef.epithet, data: { screen: 'power' } });
    } else if (rankDef.tier < previousTier) {
      // Only reachable when evidence a rank rested on was removed or rejected.
      await tx.rankHistory.updateMany({ where: { characterId: character.id, tier: { gt: rankDef.tier }, revokedAt: null }, data: { revokedAt: now } });
      events.push({ type: 'rank_revised', payload: { from: character.rankKey, to: rankDef.key, name: rankDef.name, reason: 'Evidence this rank rested on was removed.' } });
      ctx.notifications.push({ userId, category: 'milestone', title: `Rank recalculated: ${rankDef.name}`, body: `You were ${getRank(character.rankKey)?.name ?? character.rankKey}. A result your rank rested on was deleted, changed or rejected.`, data: { screen: 'power' } });
    }

    const previous = character.snapshot as unknown as ProgressionResult | null;
    const wasUnlocked = new Set((previous?.classes ?? []).filter((c) => c.unlocked).map((c) => c.classKey));
    for (const c of result.classes.filter((x) => x.unlocked && !wasUnlocked.has(x.classKey))) {
      events.push({ type: 'class_unlocked', payload: { classKey: c.classKey, name: c.name, tagline: getClass(c.classKey)?.tagline } });
      ctx.notifications.push({ userId, category: 'milestone', title: getEdition() === 'reality' ? 'New athlete type unlocked' : 'A class is offered', body: getEdition() === 'reality' ? `Your results now match ${c.name}. Take it up from your profile.` : `Your attributes now match the ${c.name}. Take it up from your profile.`, data: { screen: 'classes' } });
    }
    const wasEligible = new Set((previous?.evolutions ?? []).filter((e) => e.eligible).map((e) => e.raceKey));
    for (const e of result.evolutions.filter((x) => x.eligible && !wasEligible.has(x.raceKey))) {
      events.push({ type: 'evolution_available', payload: { raceKey: e.raceKey, name: e.name } });
      ctx.notifications.push({ userId, category: 'milestone', title: 'An evolution awaits', body: `You can now become ${e.name}.`, data: { screen: 'evolution' } });
    }
    const wasRekindling = new Set((previous?.rediscovery ?? []).filter((r) => r.active).map((r) => r.disciplineKey));
    for (const r of result.rediscovery.filter((x) => x.active && !wasRekindling.has(x.disciplineKey))) {
      events.push({ type: 'rediscovery_started', payload: { disciplineKey: r.disciplineKey, name: getDiscipline(r.disciplineKey)?.name, xpMultiplier: r.xpMultiplier, endsAt: r.endsAt } });
    }

    // A class the athlete no longer qualifies for stays theirs; it was earned on evidence at the time.
    await tx.character.update({
      where: { userId },
      data: {
        level: result.level.level,
        totalXp: xpAfter,
        rankKey: rankDef.key,
        rankTier: rankDef.tier,
        bracketKey: bracketForRank(rankDef.key),
        overallPower: result.power.overall,
        physicalPower: result.power.physical,
        rankPower: result.rank.rankPower,
        powerConfidence: result.power.confidenceLevel,
        potentialScore: result.potential.score,
        ascentRate: rate,
        snapshot: json(result),
        engineVersion: ENGINE_VERSION,
        calculatedAt: now,
      },
    });

    // Explicit reassessment requests are satisfied once fresh evidence exists.
    for (const req of requests) {
      const a = result.attributes.find((x) => x.key === req.attributeKey);
      if (a?.lastEvidenceAt && new Date(a.lastEvidenceAt) > req.createdAt) {
        await tx.reassessmentRequest.delete({ where: { userId_attributeKey: { userId, attributeKey: req.attributeKey } } });
      }
    }

    if (xpAfter !== xpBefore) changes.push({ kind: 'xp', from: xpBefore, to: xpAfter });
    // Trophies this run unlocked with a celebration (quiet backfills have none), so a session can show what it earned.
    for (const e of events) if (e.type === 'achievement_unlocked') changes.push({ kind: 'achievement', key: e.payload.key });
    const recorded = changes.length > 0;
    if (recorded) {
      await tx.calculationRun.create({ data: { id: run.id, userId, trigger: trigger.type, triggerRef: trigger.ref, engineVersion: ENGINE_VERSION, changes: json(changes) } });
      if (attributeSnapshots.length > 0) await tx.attributeSnapshot.createMany({ data: attributeSnapshots });
      if (powerSnapshot) await tx.powerSnapshot.createMany({ data: [powerSnapshot] });
    }
    if (events.length > 0) {
      await tx.progressionEvent.createMany({ data: events.map((e) => ({ userId, type: e.type, payload: json(e.payload) })) });
    }
    pending.push(...(await this.notifications.create(ctx.notifications as NewNotification[], tx)));

    return {
      runId: recorded ? run.id : null,
      events,
      xp: { before: xpBefore, after: xpAfter, gained: xpAfter - xpBefore },
      level: result.level,
      power: { before: character.overallPower, after: result.power.overall },
      rank: { before: character.rankKey, after: rankDef.key },
      result,
    };
  }

  /**
   * Unlock every achievement whose condition is now met, and take back any
   * (with its XP) that rested on something since deleted or edited: an
   * activity, an assessment, a belt (see noLongerEarned). Returns true if
   * anything changed, so the caller recomputes with the new XP total.
   */
  private async syncAchievements(ctx: SyncContext, result: ProgressionResult, raceKey: string, rediscoveryActive: boolean): Promise<boolean> {
    const { tx, userId } = ctx;
    const definitions = await tx.achievementDefinition.findMany({ where: { active: true } });
    const unlocked = new Set((await tx.userAchievement.findMany({ where: { userId }, select: { key: true } })).map((u) => u.key));

    const trainingSessions = ctx.activities.filter((a) => a.validationStatus === 'accepted' && getActivityType(a.typeKey)?.isTraining);
    const trainingWeeks = new Set(trainingSessions.map((a) => isoWeekKey(a.localDate)));
    const assessed = await tx.assessment.findMany({
      where: { userId, deletedAt: null, status: { in: ['accepted', 'verified'] }, source: { in: ['standardized_test', 'verified_competition'] } },
      select: { typeKey: true },
      distinct: ['typeKey'],
    });
    const rivalries = await tx.rivalry.findMany({ where: { status: 'completed', OR: [{ challengerId: userId }, { opponentId: userId }] }, select: { winnerId: true } });
    // Belt ladders: marks, promotions, hours since the current belt, verified belts.
    const beltRows = await tx.milestone.findMany({ where: { userId, kind: 'belt', deletedAt: null } });
    let beltPromotions = 0;
    let matHoursAtBelt = 0;
    for (const discipline of new Set(beltRows.map((b) => b.disciplineKey))) {
      const def = getDiscipline(discipline);
      if (!def?.milestoneLadder) continue;
      const records = beltRows.filter((b) => b.disciplineKey === discipline).map(toGradeRecord);
      beltPromotions += Math.max(0, gradeTimeline(def, records).length - 1);
      const current = currentGrade(def, records);
      if (current) matHoursAtBelt = Math.max(matHoursAtBelt, matHoursSince(ctx.activities, discipline, current.since));
    }
    // Days practised per sport family: distinct local dates with an accepted session.
    const daysBySport = new Map<string, Set<string>>();
    for (const a of ctx.activities) {
      if (a.validationStatus !== 'accepted') continue;
      const family = sportFamilyOf(a.typeKey);
      if (!family) continue;
      const days = daysBySport.get(family) ?? new Set<string>();
      days.add(a.localDate);
      daysBySport.set(family, days);
    }
    const measurable = (a: AttributeResult) => a.layer === 'core' || a.layer === 'specialization';

    const benchmarkResults = await tx.assessment.count({ where: { userId, deletedAt: null, status: { in: ['accepted', 'verified'] }, typeKey: { in: [...BENCHMARK_ASSESSMENTS] } } });
    const facts: AchievementFacts = {
      activitiesLogged: ctx.activities.filter((a) => a.validationStatus === 'accepted').length,
      trainingSessions: trainingSessions.length,
      // Same set the First Measure milestone quest counts: explicit, not rejected.
      assessmentsCompleted: await tx.assessment.count({ where: { userId, deletedAt: null, activityId: null, milestoneId: null, status: { not: 'rejected' } } }),
      activeWeeks: trainingWeeks.size,
      level: result.level.level,
      rankTier: getRank(result.rank.rankKey)?.tier ?? 1,
      evolutionStage: getRace(raceKey)?.stage ?? 0,
      standardizedAssessments: assessed.filter((a) => getAssessmentType(a.typeKey)?.standardized).length,
      personalRecords: await tx.recordEntry.count({ where: { userId, isRecord: true, activity: { deletedAt: null, status: 'accepted' } } }),
      // Gentle quests complete on their own after a cycle check-in: they never count toward an achievement.
      questsCompleted: await tx.userQuest.count({ where: { userId, status: 'claimed', quest: { category: { not: 'gentle' } } } }),
      disciplinesPractised: result.disciplineMastery.filter((d) => d.hours > 0).length,
      maxDisciplineMasteryHours: result.disciplineMastery[0]?.hours ?? 0,
      establishedAttributes: result.attributes.filter((a) => measurable(a) && a.confidenceLevel === 'established').length,
      rediscoveryStarted: rediscoveryActive,
      guildMember: (await tx.guildMember.count({ where: { userId } })) > 0,
      // Friends who signed up with this athlete's invite code and finished setting up.
      friendsInvited: await tx.friendInvite.count({ where: { inviterId: userId, invitee: { profile: { onboardedAt: { not: null } } } } }),
      rivalriesCompleted: rivalries.length,
      rivalriesWon: rivalries.filter((r) => r.winnerId === userId).length,
      challengesCompleted: await tx.challengeParticipant.count({ where: { userId, status: 'completed' } }),
      gamesCompleted: await tx.gameResult.count({ where: { userId, points: { gt: 0 } } }),
      hardSudokuSolved: await tx.gameResult.count({ where: { userId, gameKey: 'sudoku', level: 'hard' } }),
      sprintsPassed: await tx.gameResult.count({ where: { userId, gameKey: 'math', points: { gt: 0 } } }),
      sportDays: Object.fromEntries([...daysBySport].map(([k, d]) => [k, d.size])),
      sportMetrics: signatureMetrics(ctx.activities, { benchmarkResults }),
      beltMarks: beltRows.filter((b) => ((b.data ?? {}) as { stripes?: number }).stripes).length,
      beltPromotions,
      matHoursAtBelt,
      verifiedBelts: beltRows.filter((b) => b.verification === 'verified').length,
      bestDailyStreak: dailyStreak((await tx.gameResult.findMany({ where: { userId, dailyDate: { not: null } }, select: { dailyDate: true } })).map((g) => g.dailyDate!), ctx.today).best,
    };

    // Kept so the profile can show the trophies closest to being earned.
    await tx.character.update({ where: { userId }, data: { achievementFacts: facts as unknown as Prisma.InputJsonValue } });
    const conditions = definitions.map((d) => ({ key: d.key, condition: d.condition as unknown as AchievementCondition }));
    // A record deleted or edited after it earned a trophy (a test entry, a mistake): the trophy and its XP go too.
    const revoked = noLongerEarned(conditions, facts, unlocked);
    if (revoked.length) {
      await tx.userAchievement.deleteMany({ where: { userId, key: { in: revoked } } });
      const xpBack = await tx.xpEntry.findMany({ where: { userId, sourceType: 'achievement', sourceId: { in: revoked } }, select: { sourceId: true, amount: true } });
      await tx.xpEntry.deleteMany({ where: { userId, sourceType: 'achievement', sourceId: { in: revoked } } });
      for (const key of revoked) {
        unlocked.delete(key);
        const def = definitions.find((d) => d.key === key)!;
        const xp = xpBack.find((x) => x.sourceId === key)?.amount ?? 0;
        const reason = 'What it was earned on was deleted or changed.';
        ctx.events.push({ type: 'achievement_removed', payload: { key, title: def.title, description: def.description, icon: def.icon, xp, reason } });
        ctx.notifications.push({ userId, category: 'achievement', title: 'Achievement removed', body: xp ? `${def.title} (−${xp} XP). ${reason}` : `${def.title}. ${reason}`, data: { screen: 'achievements', key } });
      }
    }
    const keys = newlyUnlocked(conditions, facts, unlocked);
    // Sport trophies the history before this session already met (first run after the upgrade, a re-sync)
    // are granted quietly, so the session's card and celebration only show what it earned itself.
    if (ctx.triggerRef && ctx.activities.some((a) => a.id === ctx.triggerRef)) {
      const before = { ...facts, sportMetrics: signatureMetrics(ctx.activities.filter((a) => a.id !== ctx.triggerRef), { benchmarkResults }) };
      ctx.quietKeys = new Set(newlyUnlocked(conditions.filter((c) => c.key.startsWith('sig_')), before, unlocked));
    }
    let granted = false;
    for (const key of keys) granted = (await this.grantAchievement(ctx, key)) || granted;
    // The best sport trophy held, kept on the character for the "trophy" badge on player cards.
    const sig = (await tx.userAchievement.findMany({ where: { userId, key: { startsWith: 'sig_' } }, select: { key: true } })).map((u) => u.key);
    // A pinned sticker the athlete no longer owns (sessions deleted) comes off the profile.
    const pin = (await tx.character.findUnique({ where: { userId }, select: { pinnedSticker: true } }))?.pinnedSticker;
    const practice = pin ? (await tx.userAchievement.findMany({ where: { userId, key: { startsWith: 'practice_' } }, select: { key: true } })).map((u) => u.key) : [];
    const keepPin = !pin || ownedStickerIds({ sportDays: facts.sportDays, trophies: practice }).includes(pin);
    await tx.character.update({ where: { userId }, data: { trophyKey: bestSignatureTrophy(sig), ...(keepPin ? {} : { pinnedSticker: null }) } });
    return granted || revoked.length > 0;
  }
}
