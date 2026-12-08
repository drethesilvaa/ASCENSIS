import {
  addDays,
  adaptiveStepTarget,
  evaluateObjective,
  isBonusQuest,
  withParams,
  type QuestParams,
  questSafetyIssues,
  isGentleQuest,
  questWindow,
  seededPick,
  TEST_QUEST_KEY,
  testQuestDue,
  XP_RULES_VERSION,
  type QuestCategory,
  type QuestDefinition as EngineQuest,
  type QuestObjective,
  type QuestReward,
  type ProtectedDates,
} from '@ascensis/engine';
import type { Prisma, QuestDefinition } from '../../generated/prisma/client.js';
import type { SyncContext } from './types.js';

export const QUEST_SLOTS = {
  /** Daily quests offered each day. */
  daily: 3,
  /** Weekly quests offered each week (discipline quests first, then general ones). */
  weekly: 4,
  /** Days a completed quest stays claimable after its window closes. */
  claimGraceDays: 7,
  /** Daily quests an athlete may swap for another each day. */
  dailySwaps: 1,
} as const;

export function toEngineQuest(row: QuestDefinition): EngineQuest {
  return {
    key: row.key,
    category: row.category as QuestCategory,
    title: row.title,
    description: row.description,
    lore: row.lore ?? undefined,
    objective: row.objective as unknown as QuestObjective,
    reward: row.reward as unknown as QuestReward,
    minLevel: row.minLevel,
    disciplineKey: row.disciplineKey ?? undefined,
    rediscoveryOnly: row.rediscoveryOnly,
    startsOn: row.startsOn ?? undefined,
    endsOn: row.endsOn ?? undefined,
  };
}

const targetOf = (o: QuestObjective): number => (o.kind === 'sleep_regularity' ? o.minNights : o.target);

export interface QuestSyncInput {
  level: number;
  enrolledDisciplines: string[];
  rediscoveryActive: boolean;
  /** Explicit (non-derived) assessments. */
  assessments: { typeKey: string; localDate: string; source?: string }[];
  records: { key: string; localDate: string }[];
  /** Earliest local date touched by this recalculation. */
  since: string;
  /** Paused (A10): only gentle quests are offered. */
  paused?: boolean;
  /** Protected rest days for the athlete's own personal quests (never shared ones). */
  protectedDates?: ProtectedDates;
  /** The athlete asked for gentle movement today (a symptom day): offer one gentle quest. */
  gentleToday?: boolean;
}

/** Gentle quests have no reward of their own and are never shown to anyone else. */
export const isGentleCategory = (category: string): boolean => category === 'gentle';

/**
 * Assign the period's quests, then re-evaluate every open quest from the
 * activities that currently exist.
 *
 * Because progress is recomputed rather than incremented, a quest can move
 * backwards: if an activity that completed it is deleted, an unclaimed quest
 * reopens, and a claimed one has its reward revoked (with an audit event).
 */
export async function syncQuests(ctx: SyncContext, input: QuestSyncInput): Promise<void> {
  const { tx, userId, today } = ctx;
  const definitions = (await tx.questDefinition.findMany({ where: { active: true, category: { in: ['daily', 'weekly', 'monthly', 'milestone', 'event', 'gentle'] } } }))
    .map(toEngineQuest)
    // Defence in depth: content that fails the safety guardrails is never offered.
    .filter((d) => questSafetyIssues(d).length === 0)
    .sort((a, b) => a.key.localeCompare(b.key));

  const allowed = (d: EngineQuest) =>
    (!d.disciplineKey || input.enrolledDisciplines.includes(d.disciplineKey)) &&
    (!d.rediscoveryOnly || input.rediscoveryActive) &&
    (!input.paused || isGentleQuest(d)) &&
    (!d.startsOn || (d.startsOn <= today && (d.endsOn ?? today) >= today));
  const eligible = definitions.filter((d) => (d.minLevel ?? 1) <= input.level && allowed(d));

  // ── assignment ──
  const existing = await tx.userQuest.findMany({ where: { userId, windowEnd: { gte: today } }, select: { questKey: true, periodKey: true, swappedAt: true } });
  const has = (key: string, period: string) => existing.some((e) => e.questKey === key && e.periodKey === period);
  const toAssign: EngineQuest[] = [];

  // Bonus quests are never drawn from the pools; they are offered on their own below.
  const dailyKeys = regularDailyKeys(definitions);
  const daily = eligible.filter((d) => dailyKeys.has(d.key));
  const todays = existing.filter((e) => e.periodKey === today && dailyKeys.has(e.questKey));
  if (todays.length === 0) {
    toAssign.push(...seededPick(daily, QUEST_SLOTS.daily, `${userId}:${today}`));
  } else if (todays.some((e) => e.swappedAt)) {
    // A swapped daily is replaced by one not yet offered today.
    const missing = QUEST_SLOTS.daily - todays.filter((e) => !e.swappedAt).length;
    const offered = new Set(todays.map((e) => e.questKey));
    if (missing > 0) toAssign.push(...seededPick(daily.filter((d) => !offered.has(d.key)), missing, `${userId}:${today}:swap${todays.length}`));
  }

  for (const d of eligible.filter((q) => isBonusQuest(q))) {
    if (!has(d.key, questWindow(d, today).periodKey)) toAssign.push(d);
  }

  const weekly = eligible.filter((d) => d.category === 'weekly' && !isBonusQuest(d));
  const weekPeriod = questWindow({ category: 'weekly', key: '' }, today).periodKey;
  if (!existing.some((e) => e.periodKey === weekPeriod && weekly.some((d) => d.key === e.questKey))) {
    const rekindle = weekly.filter((d) => d.rediscoveryOnly).slice(0, 1);
    // "Take a test" is not left to chance (R6): it has its own slot when the athlete has no
    // standardized result yet (at any level) or a test is ready to retest, and is never drawn otherwise.
    const testQuest = definitions.find((d) => d.key === TEST_QUEST_KEY && allowed(d));
    const test = testQuest && testQuestDue(input.assessments, today) ? [testQuest] : [];
    const own = seededPick(weekly.filter((d) => d.disciplineKey && !d.rediscoveryOnly), 2, `${userId}:${weekPeriod}:own`);
    const general = seededPick(
      weekly.filter((d) => !d.disciplineKey && !d.rediscoveryOnly && d.key !== TEST_QUEST_KEY),
      Math.max(0, QUEST_SLOTS.weekly - rekindle.length - test.length - own.length),
      `${userId}:${weekPeriod}:general`,
    );
    toAssign.push(...rekindle, ...test, ...own, ...general);
  }

  for (const d of eligible.filter((q) => q.category === 'monthly' || q.category === 'milestone' || q.category === 'event')) {
    if (!has(d.key, questWindow(d, today).periodKey)) toAssign.push(d);
  }

  // One gentle quest, only on a day the athlete chose "Gentle movement". It sits beside the
  // dailies, even after a session, and nothing about it expires with a penalty.
  if (!input.gentleToday) {
    // The athlete changed their answer (or the day is no longer a symptom day): an unfinished gentle quest goes.
    const gentleKeys = definitions.filter((d) => isGentleCategory(d.category)).map((d) => d.key);
    if (gentleKeys.length > 0) await tx.userQuest.deleteMany({ where: { userId, periodKey: today, status: 'active', questKey: { in: gentleKeys } } });
  } else if (!existing.some((e) => e.periodKey === today && definitions.some((d) => d.key === e.questKey && isGentleCategory(d.category)))) {
    const gentle = definitions.filter((d) => isGentleCategory(d.category) && allowed(d) && (d.minLevel ?? 1) <= input.level);
    toAssign.push(...seededPick(gentle, 1, `${userId}:${today}:gentle`));
  }

  for (const d of toAssign) {
    const window = questWindow(d, today);
    if (has(d.key, window.periodKey)) continue;
    // Step goals follow the athlete's own recent days once there is enough history.
    const steps = d.category === 'daily' && d.objective.kind === 'step_days' ? adaptiveStepTarget(ctx.activities, today) : null;
    await tx.userQuest.upsert({
      where: { userId_questKey_periodKey: { userId, questKey: d.key, periodKey: window.periodKey } },
      create: {
        userId, questKey: d.key, periodKey: window.periodKey, target: targetOf(d.objective), windowStart: window.start, windowEnd: window.end,
        ...(steps ? { params: { steps } satisfies QuestParams as Prisma.InputJsonValue } : {}),
      },
      update: {},
    });
  }

  // ── evaluation ──
  const byKey = new Map(definitions.map((d) => [d.key, d]));
  const open = await tx.userQuest.findMany({
    where: { userId, status: { in: ['active', 'completed', 'claimed'] }, windowEnd: { gte: input.since < today ? input.since : today } },
  });
  // Only these personal quests see protected days; friend, guild and community quests are evaluated elsewhere without them.
  const questCtx = { activities: ctx.activities, assessments: input.assessments, records: input.records, profile: ctx.profile, protectedDates: input.protectedDates };

  // Regular quests first: bonus quests are earned by finishing them.
  const bonus: typeof open = [];
  for (const quest of open) {
    const def = byKey.get(quest.questKey);
    if (!def) continue;
    if (isBonusQuest(def)) {
      bonus.push(quest);
      continue;
    }
    const { progress, completed, target } = evaluateObjective(withParams(def.objective, quest.params as QuestParams | null), { start: quest.windowStart, end: quest.windowEnd }, questCtx);
    // Protected rest days can lower an active-days target (and lifting the protection restores it).
    if (target !== quest.target && def.objective.kind === 'active_days') await tx.userQuest.update({ where: { id: quest.id }, data: { target } });
    await applyEvaluation(ctx, quest, def, progress, completed);
  }

  if (bonus.length > 0) {
    const from = bonus.map((q) => q.windowStart).sort()[0]!;
    const rows = await tx.userQuest.findMany({
      where: { userId, questKey: { in: [...dailyKeys] }, periodKey: { gte: from, lte: today }, swappedAt: null },
      select: { periodKey: true, completedAt: true },
    });
    const byDay = new Map<string, { date: string; done: number; total: number }>();
    for (const r of rows) {
      const day = byDay.get(r.periodKey) ?? { date: r.periodKey, done: 0, total: 0 };
      day.total++;
      if (r.completedAt) day.done++;
      byDay.set(r.periodKey, day);
    }
    const bonusCtx = { ...questCtx, dailyCompletions: [...byDay.values()] };
    for (const quest of bonus) {
      const def = byKey.get(quest.questKey)!;
      const { progress, completed } = evaluateObjective(def.objective, { start: quest.windowStart, end: quest.windowEnd }, bonusCtx);
      await applyEvaluation(ctx, quest, def, progress, completed, 'A daily quest it counted on was reopened.');
    }
  }

  // ── expiry ──
  await tx.userQuest.updateMany({ where: { userId, status: 'active', windowEnd: { lt: today } }, data: { status: 'expired' } });
  await tx.userQuest.updateMany({
    where: { userId, status: 'completed', windowEnd: { lt: addDays(today, -QUEST_SLOTS.claimGraceDays) } },
    data: { status: 'expired' },
  });
}

/** Keys of the daily quests drawn at random each day (bonus quests excluded). */
export function regularDailyKeys(definitions: readonly Pick<EngineQuest, 'key' | 'category' | 'objective'>[]): Set<string> {
  return new Set(definitions.filter((d) => d.category === 'daily' && !isBonusQuest(d)).map((d) => d.key));
}

/**
 * Move one quest instance to the state its fresh evaluation calls for. The
 * row may belong to another athlete (a friend-quest partner); events go to
 * the response only for the athlete being recalculated.
 */
export async function applyEvaluation(
  ctx: SyncContext,
  quest: { id: string; userId: string; status: string; progress: number },
  def: Pick<EngineQuest, 'key' | 'title' | 'category' | 'reward'>,
  progress: number,
  completed: boolean,
  revokeReason = 'The activity that completed this quest was changed or removed.',
): Promise<void> {
  const { tx } = ctx;
  const own = quest.userId === ctx.userId;
  if (quest.status === 'active' && completed && isGentleCategory(def.category)) {
    // A gentle quest has nothing to claim: done quietly, no celebration, no push.
    await tx.userQuest.update({ where: { id: quest.id }, data: { progress, status: 'claimed', completedAt: ctx.now, claimedAt: ctx.now } });
  } else if (quest.status === 'active' && completed) {
    await tx.userQuest.update({ where: { id: quest.id }, data: { progress, status: 'completed', completedAt: ctx.now } });
    if (own) ctx.events.push({ type: 'quest_completed', payload: { questId: quest.id, questKey: def.key, title: def.title, category: def.category, xp: def.reward.xp } });
    ctx.notifications.push({ userId: quest.userId, category: 'quest', title: 'Quest complete', body: `${def.title}: claim ${def.reward.xp} XP.`, data: { screen: 'quests', questId: quest.id } });
  } else if (quest.status === 'completed' && !completed) {
    await tx.userQuest.update({ where: { id: quest.id }, data: { progress, status: 'active', completedAt: null } });
  } else if (quest.status === 'claimed' && !completed) {
    // What completed it no longer holds: take the reward back, visibly.
    const removed = await tx.xpEntry.deleteMany({ where: { userId: quest.userId, sourceType: 'quest', sourceId: quest.id } });
    await tx.userQuest.update({ where: { id: quest.id }, data: { progress, status: 'active', completedAt: null, claimedAt: null } });
    if (removed.count > 0 && own) {
      ctx.events.push({ type: 'quest_reward_revoked', payload: { questId: quest.id, questKey: def.key, title: def.title, xp: def.reward.xp, reason: revokeReason } });
    }
  } else if (progress !== quest.progress) {
    await tx.userQuest.update({ where: { id: quest.id }, data: { progress } });
  }
}

export type SwapResult = 'ok' | 'not_found' | 'not_swappable' | 'limit';

/**
 * Mark one of today's daily quests as swapped. The recalculation that
 * follows assigns its replacement. Only an unfinished regular daily can be
 * swapped, and only `QUEST_SLOTS.dailySwaps` times a day.
 */
export async function markDailySwapped(ctx: SyncContext, questId: string): Promise<SwapResult> {
  const { tx, userId, today } = ctx;
  const quest = await tx.userQuest.findFirst({ where: { id: questId, userId }, include: { quest: true } });
  if (!quest) return 'not_found';
  const def = toEngineQuest(quest.quest);
  if (def.category !== 'daily' || isBonusQuest(def) || quest.periodKey !== today || quest.status !== 'active' || quest.swappedAt) return 'not_swappable';
  const used = await tx.userQuest.count({ where: { userId, periodKey: today, swappedAt: { not: null } } });
  if (used >= QUEST_SLOTS.dailySwaps) return 'limit';
  await tx.userQuest.update({ where: { id: quest.id }, data: { status: 'expired', swappedAt: ctx.now } });
  return 'ok';
}

/** Pay a completed quest. Returns the XP granted (0 when it was not claimable). */
export async function claimQuest(ctx: SyncContext, questId: string): Promise<{ xp: number; achievementKey?: string; title: string } | null> {
  const quest = await ctx.tx.userQuest.findFirst({ where: { id: questId, userId: ctx.userId }, include: { quest: true } });
  if (!quest || quest.status !== 'completed') return null;
  const reward = quest.quest.reward as unknown as QuestReward;
  await ctx.tx.userQuest.update({ where: { id: quest.id }, data: { status: 'claimed', claimedAt: ctx.now } });
  await ctx.tx.xpEntry.create({
    data: {
      userId: ctx.userId,
      amount: reward.xp,
      sourceType: 'quest',
      sourceId: quest.id,
      localDate: ctx.today,
      reason: `Quest: ${quest.quest.title}`,
      detail: { questKey: quest.questKey, periodKey: quest.periodKey } as Prisma.InputJsonValue,
      rulesVersion: XP_RULES_VERSION,
    },
  });
  return { xp: reward.xp, achievementKey: reward.achievementKey, title: quest.quest.title };
}
