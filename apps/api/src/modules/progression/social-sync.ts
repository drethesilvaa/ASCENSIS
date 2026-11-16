import {
  ascentRate,
  cappedActiveDays,
  cappedDisciplineMinutes,
  evaluateObjective,
  questWindow,
  XP_RULES_VERSION,
  type QuestObjective,
  type QuestReward,
  type RivalryMetric,
} from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';
import type { Prisma, Rivalry } from '../../generated/prisma/client.js';
import { toEngineActivity } from './mappers.js';
import { toEngineQuest } from './quest-sync.js';
import type { SyncContext } from './types.js';

export const SOCIAL_REWARDS = {
  rivalryWin: 150,
  rivalryDraw: 90,
  /** Paid to anyone who finished a rivalry with a non-zero score — showing up matters. */
  rivalryParticipation: 50,
  /** Guild XP per level: level = 1 + floor(sqrt(xp / perLevelBase)). */
  guildLevelBase: 1500,
  maxChallengeRewardXp: 300,
} as const;

export const guildLevel = (xp: number): number => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / SOCIAL_REWARDS.guildLevelBase));

// ───────────────────────── Challenges ─────────────────────────

/** Re-evaluate the athlete's progress in every challenge that is running (or just ended). */
export async function syncChallenges(ctx: SyncContext, since: string): Promise<void> {
  const { tx, userId, today } = ctx;
  const entries = await tx.challengeParticipant.findMany({
    where: { userId, status: { in: ['joined', 'completed'] }, challenge: { startsOn: { lte: today }, endsOn: { gte: since < today ? since : today } } },
    include: { challenge: true },
  });
  const questCtx = { activities: ctx.activities, assessments: [], records: [], profile: ctx.profile };

  for (const entry of entries) {
    const c = entry.challenge;
    const { progress, completed } = evaluateObjective(c.objective as unknown as QuestObjective, { start: c.startsOn, end: c.endsOn }, questCtx);
    if (entry.status === 'joined' && completed) {
      await tx.challengeParticipant.update({ where: { challengeId_userId: { challengeId: c.id, userId } }, data: { progress, status: 'completed', completedAt: ctx.now } });
      if (c.rewardXp > 0) {
        await tx.xpEntry.upsert({
          where: { userId_sourceType_sourceId: { userId, sourceType: 'challenge', sourceId: c.id } },
          create: { userId, amount: c.rewardXp, sourceType: 'challenge', sourceId: c.id, localDate: today, reason: `Challenge: ${c.title}`, rulesVersion: XP_RULES_VERSION },
          update: {},
        });
      }
      ctx.events.push({ type: 'challenge_completed', payload: { challengeId: c.id, title: c.title, xp: c.rewardXp } });
      ctx.notifications.push({ userId, category: 'challenge', title: 'Challenge complete', body: `${c.title} — well climbed.`, data: { screen: 'challenge', challengeId: c.id } });
    } else if (entry.status === 'completed' && !completed) {
      await tx.xpEntry.deleteMany({ where: { userId, sourceType: 'challenge', sourceId: c.id } });
      await tx.challengeParticipant.update({ where: { challengeId_userId: { challengeId: c.id, userId } }, data: { progress, status: 'joined', completedAt: null } });
      ctx.events.push({ type: 'challenge_reward_revoked', payload: { challengeId: c.id, title: c.title, reason: 'An activity that counted toward this challenge was changed or removed.' } });
    } else if (progress !== entry.progress) {
      await tx.challengeParticipant.update({ where: { challengeId_userId: { challengeId: c.id, userId } }, data: { progress } });
    }
  }
}

// ───────────────────────── Guild & community ─────────────────────────

/** Keep the member's guild contribution, the guild's XP/level and collective quests in step. */
export async function syncCollective(ctx: SyncContext): Promise<void> {
  const { tx, userId, today } = ctx;
  const memberships = await tx.guildMember.findMany({ where: { userId } });

  // Each guild counts the XP earned since joining it.
  for (const membership of memberships) {
    const earned = await tx.xpEntry.aggregate({ where: { userId, localDate: { gte: membership.joinedLocalOn } }, _sum: { amount: true } });
    const contributionXp = earned._sum.amount ?? 0;
    if (contributionXp !== membership.contributionXp) {
      await tx.guildMember.update({ where: { userId_guildId: { userId, guildId: membership.guildId } }, data: { contributionXp } });
    }
    const guild = await tx.guild.findUniqueOrThrow({ where: { id: membership.guildId } });
    const members = await tx.guildMember.aggregate({ where: { guildId: guild.id }, _sum: { contributionXp: true } });
    const xp = guild.bankedXp + (members._sum.contributionXp ?? 0);
    const level = guildLevel(xp);
    if (xp !== guild.xp || level !== guild.level) {
      await tx.guild.update({ where: { id: guild.id }, data: { xp, level } });
      if (level > guild.level) ctx.events.push({ type: 'guild_level_up', payload: { guildId: guild.id, name: guild.name, level } });
    }
  }

  const scopes: { scope: 'guild' | 'community'; scopeId: string; category: string; joinedLocalOn?: string }[] = [{ scope: 'community', scopeId: 'common_realm', category: 'community' }];
  for (const membership of memberships) scopes.push({ scope: 'guild', scopeId: membership.guildId, category: 'guild', joinedLocalOn: membership.joinedLocalOn });

  const questCtx = { activities: ctx.activities, assessments: [], records: [], profile: ctx.profile };
  for (const s of scopes) {
    const definitions = (await tx.questDefinition.findMany({ where: { active: true, category: s.category } })).map(toEngineQuest);
    for (const def of definitions) {
      const window = questWindow(def, today);
      // Guild quests count only what was done as a member.
      const start = s.joinedLocalOn && s.joinedLocalOn > window.start ? s.joinedLocalOn : window.start;
      const { progress, target } = evaluateObjective(def.objective, { start, end: window.end }, questCtx);
      const where = { scope_scopeId_questKey_periodKey_userId: { scope: s.scope, scopeId: s.scopeId, questKey: def.key, periodKey: window.periodKey, userId } };
      const existing = await tx.collectiveContribution.findUnique({ where });
      if (!existing && progress === 0) continue;
      if (!existing) await tx.collectiveContribution.create({ data: { scope: s.scope, scopeId: s.scopeId, questKey: def.key, periodKey: window.periodKey, userId, amount: progress } });
      else if (existing.amount !== progress) await tx.collectiveContribution.update({ where, data: { amount: progress } });

      // Everyone who contributed is paid once the shared target is met.
      if (progress <= 0) continue;
      const total = await tx.collectiveContribution.aggregate({ where: { scope: s.scope, scopeId: s.scopeId, questKey: def.key, periodKey: window.periodKey }, _sum: { amount: true } });
      if ((total._sum.amount ?? 0) < target) continue;
      const sourceId = `collective:${s.scope}:${s.scopeId}:${def.key}:${window.periodKey}`;
      const paid = await tx.xpEntry.findUnique({ where: { userId_sourceType_sourceId: { userId, sourceType: 'quest', sourceId } } });
      if (paid) continue;
      const reward = def.reward as QuestReward;
      await tx.xpEntry.create({
        data: { userId, amount: reward.xp, sourceType: 'quest', sourceId, localDate: today, reason: `${s.scope === 'guild' ? 'Guild quest' : 'Realm event'}: ${def.title}`, rulesVersion: XP_RULES_VERSION },
      });
      ctx.events.push({ type: 'collective_quest_completed', payload: { scope: s.scope, questKey: def.key, title: def.title, xp: reward.xp } });
      ctx.notifications.push({ userId, category: s.scope === 'guild' ? 'guild' : 'quest', title: def.title, body: `The shared goal was reached. +${reward.xp} XP.`, data: { screen: 'quests' } });
    }
  }
}

// ───────────────────────── Rivalries ─────────────────────────

/** Score one side of a rivalry from that athlete's own data over the rivalry window. */
export async function rivalryScore(tx: Tx, rivalry: Pick<Rivalry, 'metric' | 'disciplineKey' | 'startsOn' | 'endsOn' | 'baseline'>, userId: string): Promise<number> {
  if (!rivalry.startsOn || !rivalry.endsOn) return 0;
  const metric = rivalry.metric as RivalryMetric;
  if (metric === 'xp') {
    const sum = await tx.xpEntry.aggregate({ where: { userId, localDate: { gte: rivalry.startsOn, lte: rivalry.endsOn }, sourceType: { not: 'rivalry' } }, _sum: { amount: true } });
    return sum._sum.amount ?? 0;
  }
  if (metric === 'ascent') {
    const baseline = (rivalry.baseline as Record<string, number> | null)?.[userId];
    const latest = await tx.powerSnapshot.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { overallIndex: true } });
    if (baseline === undefined || !latest) return 0;
    return Math.round(ascentRate(baseline, latest.overallIndex) * 10_000) / 100; // percent of headroom
  }
  const rows = await tx.activity.findMany({ where: { userId, deletedAt: null, status: 'accepted', localDate: { gte: rivalry.startsOn, lte: rivalry.endsOn } } });
  const activities = rows.map((r) => toEngineActivity(r));
  if (metric === 'active_days') return cappedActiveDays(activities, rivalry.startsOn, rivalry.endsOn);
  return cappedDisciplineMinutes(activities, rivalry.disciplineKey ?? '', rivalry.startsOn, rivalry.endsOn);
}

/**
 * Settle rivalries of this athlete whose last day has ended everywhere on
 * Earth (so nobody loses the final hours of their own calendar day).
 */
export async function settleRivalries(ctx: SyncContext): Promise<void> {
  const { tx, userId } = ctx;
  const cutoff = new Date(ctx.now.getTime() - 14 * 3600 * 1000).toISOString().slice(0, 10);
  const due = await tx.rivalry.findMany({
    where: { status: 'active', endsOn: { lt: cutoff }, OR: [{ challengerId: userId }, { opponentId: userId }] },
    include: { challenger: { select: { character: { select: { name: true } } } }, opponent: { select: { character: { select: { name: true } } } } },
  });

  for (const r of due) {
    const [challengerScore, opponentScore] = [await rivalryScore(tx, r, r.challengerId), await rivalryScore(tx, r, r.opponentId)];
    const winnerId = challengerScore === opponentScore ? null : challengerScore > opponentScore ? r.challengerId : r.opponentId;
    await tx.rivalry.update({ where: { id: r.id }, data: { status: 'completed', challengerScore, opponentScore, winnerId, completedAt: ctx.now } });

    for (const side of [
      { id: r.challengerId, score: challengerScore, rival: r.opponent.character?.name ?? 'your rival' },
      { id: r.opponentId, score: opponentScore, rival: r.challenger.character?.name ?? 'your rival' },
    ]) {
      const won = winnerId === side.id;
      const draw = winnerId === null;
      const amount = won ? SOCIAL_REWARDS.rivalryWin : draw && side.score > 0 ? SOCIAL_REWARDS.rivalryDraw : side.score > 0 ? SOCIAL_REWARDS.rivalryParticipation : 0;
      if (amount > 0) {
        await tx.xpEntry.upsert({
          where: { userId_sourceType_sourceId: { userId: side.id, sourceType: 'rivalry', sourceId: r.id } },
          create: { userId: side.id, amount, sourceType: 'rivalry', sourceId: r.id, localDate: ctx.today, reason: `Rivalry with ${side.rival}`, detail: { won, draw } as Prisma.InputJsonValue, rulesVersion: XP_RULES_VERSION },
          update: {},
        });
      }
      const payload = { rivalryId: r.id, rival: side.rival, outcome: won ? 'won' : draw ? 'draw' : 'lost', xp: amount };
      await tx.progressionEvent.create({ data: { userId: side.id, type: 'rivalry_completed', payload: payload as Prisma.InputJsonValue } });
      ctx.notifications.push({
        userId: side.id,
        category: 'rivalry',
        title: won ? 'Rivalry won' : draw ? 'Rivalry drawn' : 'Rivalry concluded',
        body: won ? `You finished ahead of ${side.rival}.` : draw ? `You and ${side.rival} finished level.` : `${side.rival} finished ahead this time. The ledger stays open.`,
        data: { screen: 'rivalry', rivalryId: r.id },
      });
    }
  }
}
