import {
  addDays,
  evaluateObjective,
  questSafetyIssues,
  isGentleQuest,
  questWindow,
  seededPick,
  XP_RULES_VERSION,
  type QuestCategory,
  type QuestDefinition as EngineQuest,
  type QuestObjective,
  type QuestReward,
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
  assessments: { typeKey: string; localDate: string }[];
  records: { key: string; localDate: string }[];
  /** Earliest local date touched by this recalculation. */
  since: string;
  /** Paused (A10): only gentle quests are offered. */
  paused?: boolean;
}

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
  const definitions = (await tx.questDefinition.findMany({ where: { active: true, category: { in: ['daily', 'weekly', 'monthly', 'milestone', 'event'] } } }))
    .map(toEngineQuest)
    // Defence in depth: content that fails the safety guardrails is never offered.
    .filter((d) => questSafetyIssues(d).length === 0)
    .sort((a, b) => a.key.localeCompare(b.key));

  const eligible = definitions.filter(
    (d) =>
      (d.minLevel ?? 1) <= input.level &&
      (!d.disciplineKey || input.enrolledDisciplines.includes(d.disciplineKey)) &&
      (!d.rediscoveryOnly || input.rediscoveryActive) &&
      (!input.paused || isGentleQuest(d)) &&
      (!d.startsOn || (d.startsOn <= today && (d.endsOn ?? today) >= today)),
  );

  // ── assignment ──
  const existing = await tx.userQuest.findMany({ where: { userId, windowEnd: { gte: today } }, select: { questKey: true, periodKey: true } });
  const has = (key: string, period: string) => existing.some((e) => e.questKey === key && e.periodKey === period);
  const toAssign: EngineQuest[] = [];

  const daily = eligible.filter((d) => d.category === 'daily');
  const dailyPeriod = today;
  if (!existing.some((e) => e.periodKey === dailyPeriod && daily.some((d) => d.key === e.questKey))) {
    toAssign.push(...seededPick(daily, QUEST_SLOTS.daily, `${userId}:${dailyPeriod}`));
  }

  const weekly = eligible.filter((d) => d.category === 'weekly');
  const weekPeriod = questWindow({ category: 'weekly', key: '' }, today).periodKey;
  if (!existing.some((e) => e.periodKey === weekPeriod && weekly.some((d) => d.key === e.questKey))) {
    const rekindle = weekly.filter((d) => d.rediscoveryOnly).slice(0, 1);
    const own = seededPick(weekly.filter((d) => d.disciplineKey && !d.rediscoveryOnly), 2, `${userId}:${weekPeriod}:own`);
    const general = seededPick(
      weekly.filter((d) => !d.disciplineKey && !d.rediscoveryOnly),
      Math.max(0, QUEST_SLOTS.weekly - rekindle.length - own.length),
      `${userId}:${weekPeriod}:general`,
    );
    toAssign.push(...rekindle, ...own, ...general);
  }

  for (const d of eligible.filter((q) => q.category === 'monthly' || q.category === 'milestone' || q.category === 'event')) {
    if (!has(d.key, questWindow(d, today).periodKey)) toAssign.push(d);
  }

  for (const d of toAssign) {
    const window = questWindow(d, today);
    if (has(d.key, window.periodKey)) continue;
    await tx.userQuest.upsert({
      where: { userId_questKey_periodKey: { userId, questKey: d.key, periodKey: window.periodKey } },
      create: { userId, questKey: d.key, periodKey: window.periodKey, target: targetOf(d.objective), windowStart: window.start, windowEnd: window.end },
      update: {},
    });
  }

  // ── evaluation ──
  const byKey = new Map(definitions.map((d) => [d.key, d]));
  const open = await tx.userQuest.findMany({
    where: { userId, status: { in: ['active', 'completed', 'claimed'] }, windowEnd: { gte: input.since < today ? input.since : today } },
  });
  const questCtx = { activities: ctx.activities, assessments: input.assessments, records: input.records, profile: ctx.profile };

  for (const quest of open) {
    const def = byKey.get(quest.questKey);
    if (!def) continue;
    const { progress, completed } = evaluateObjective(def.objective, { start: quest.windowStart, end: quest.windowEnd }, questCtx);

    if (quest.status === 'active' && completed) {
      await tx.userQuest.update({ where: { id: quest.id }, data: { progress, status: 'completed', completedAt: ctx.now } });
      ctx.events.push({ type: 'quest_completed', payload: { questId: quest.id, questKey: def.key, title: def.title, category: def.category, xp: def.reward.xp } });
      ctx.notifications.push({ userId, category: 'quest', title: 'Quest complete', body: `${def.title} — claim ${def.reward.xp} XP.`, data: { screen: 'quests', questId: quest.id } });
    } else if (quest.status === 'completed' && !completed) {
      await tx.userQuest.update({ where: { id: quest.id }, data: { progress, status: 'active', completedAt: null } });
    } else if (quest.status === 'claimed' && !completed) {
      // The activity that completed it no longer exists: take the reward back, visibly.
      const removed = await tx.xpEntry.deleteMany({ where: { userId, sourceType: 'quest', sourceId: quest.id } });
      await tx.userQuest.update({ where: { id: quest.id }, data: { progress, status: 'active', completedAt: null, claimedAt: null } });
      if (removed.count > 0) {
        ctx.events.push({ type: 'quest_reward_revoked', payload: { questId: quest.id, questKey: def.key, title: def.title, xp: def.reward.xp, reason: 'The activity that completed this quest was changed or removed.' } });
      }
    } else if (progress !== quest.progress) {
      await tx.userQuest.update({ where: { id: quest.id }, data: { progress } });
    }
  }

  // ── expiry ──
  await tx.userQuest.updateMany({ where: { userId, status: 'active', windowEnd: { lt: today } }, data: { status: 'expired' } });
  await tx.userQuest.updateMany({
    where: { userId, status: 'completed', windowEnd: { lt: addDays(today, -QUEST_SLOTS.claimGraceDays) } },
    data: { status: 'expired' },
  });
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
