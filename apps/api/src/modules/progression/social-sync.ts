import {
  addDays,
  ascentRate,
  cappedActiveDays,
  cappedDisciplineMinutes,
  duelScore,
  duelWinner,
  evaluateObjective,
  getGuildLeague,
  GUILD_REWARDS,
  questWindow,
  TEST_DUEL,
  XP_RULES_VERSION,
  type DuelResult,
  type QuestObjective,
  type QuestReward,
  type RivalryMetric,
} from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';
import type { Prisma, Rivalry } from '../../generated/prisma/client.js';
import { activeGoalKeys, guildGoalTarget, logGuild } from '../social/guild-rules.js';
import { toEngineActivity } from './mappers.js';
import { toEngineQuest } from './quest-sync.js';
import type { SyncContext } from './types.js';

export const SOCIAL_REWARDS = {
  rivalryWin: 150,
  rivalryDraw: 90,
  /** Paid to anyone who finished a rivalry with a non-zero score, showing up matters. */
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
      ctx.events.push({ type: 'challenge_completed', payload: { challengeId: c.id, title: c.title, xp: c.rewardXp, kind: (c.objective as { kind?: string } | null)?.kind ?? 'activity_count' } });
      ctx.notifications.push({ userId, category: 'challenge', title: 'Challenge complete', body: `${c.title}. Well climbed.`, data: { screen: 'challenge', challengeId: c.id } });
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
  const memberships = await tx.guildMember.findMany({
    where: { userId },
    include: { guild: { select: { id: true, goalKeys: true, nextGoalKeys: true, nextGoalsFrom: true, _count: { select: { members: true } } } } },
  });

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
      if (level > guild.level) {
        ctx.events.push({ type: 'guild_level_up', payload: { guildId: guild.id, name: guild.name, level } });
        await logGuild(tx, guild.id, 'level_up', { level });
      }
    }
  }

  const scopes: { scope: 'guild' | 'community'; scopeId: string; category: string; joinedLocalOn?: string; keys?: string[]; members?: number }[] = [{ scope: 'community', scopeId: 'common_realm', category: 'community' }];
  for (const m of memberships) {
    scopes.push({ scope: 'guild', scopeId: m.guildId, category: 'guild', joinedLocalOn: m.joinedLocalOn, keys: activeGoalKeys(m.guild, today), members: m.guild._count.members });
  }

  const questCtx = { activities: ctx.activities, assessments: [], records: [], profile: ctx.profile };
  for (const s of scopes) {
    const definitions = (await tx.questDefinition.findMany({ where: { active: true, category: s.category, ...(s.keys ? { key: { in: s.keys } } : {}) } })).map(toEngineQuest);
    for (const def of definitions) {
      const window = questWindow(def, today);
      // Guild quests count only what was done as a member.
      const start = s.joinedLocalOn && s.joinedLocalOn > window.start ? s.joinedLocalOn : window.start;
      const evaluated = evaluateObjective(def.objective, { start, end: window.end }, questCtx);
      const progress = evaluated.progress;
      // Guild goals grow with the guild; the community goal is fixed.
      const target = s.scope === 'guild' ? guildGoalTarget(def.objective, s.members ?? 1) : evaluated.target;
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
      ctx.notifications.push({ userId, category: s.scope === 'guild' ? 'guild' : 'quest', title: def.title, body: `The shared goal was reached. +${reward.xp} XP.`, data: s.scope === 'guild' ? { screen: 'guild', guildId: s.scopeId } : { screen: 'quests' } });
    }
  }
}

/** Pay a guild reward once. Returns true when it was new. */
async function payGuild(ctx: SyncContext, sourceId: string, amount: number, reason: string, detail?: Record<string, unknown>): Promise<boolean> {
  const where = { userId_sourceType_sourceId: { userId: ctx.userId, sourceType: 'guild' as const, sourceId } };
  if (await ctx.tx.xpEntry.findUnique({ where })) return false;
  await ctx.tx.xpEntry.create({
    data: { userId: ctx.userId, amount, sourceType: 'guild', sourceId, localDate: ctx.today, reason, detail: detail as Prisma.InputJsonValue | undefined, rulesVersion: XP_RULES_VERSION },
  });
  return true;
}

/**
 * Guild rewards decided elsewhere and paid here, inside the athlete's own
 * recalculation: league promotions and duel results (frozen by the weekly
 * settlement), and group-session bonuses (live, revoked if the session is
 * removed).
 */
export async function syncGuildRewards(ctx: SyncContext): Promise<void> {
  const { tx, userId } = ctx;
  const recent = addDays(ctx.today, -28);

  const promotions = await tx.guildWeek.findMany({ where: { outcome: 'promoted', trainedUserIds: { has: userId }, weekStart: { gte: recent } }, include: { guild: { select: { name: true } } } });
  for (const w of promotions) {
    const league = getGuildLeague(w.tier + 1).name;
    if (await payGuild(ctx, `promotion:${w.guildId}:${w.weekStart}`, GUILD_REWARDS.promotion, `${w.guild.name} moved up to ${league}`, { guildId: w.guildId, weekStart: w.weekStart })) {
      ctx.notifications.push({ userId, category: 'guild', title: `${w.guild.name} moved up`, body: `Promoted to the ${league} league. +${GUILD_REWARDS.promotion} XP for training that week.`, data: { screen: 'guild', guildId: w.guildId } });
    }
  }

  const duels = await tx.guildDuel.findMany({
    where: { status: 'completed', completedAt: { gte: new Date(ctx.now.getTime() - 28 * 86_400_000) }, OR: [{ challengerUserIds: { has: userId } }, { opponentUserIds: { has: userId } }] },
    include: { challenger: { select: { name: true } }, opponent: { select: { name: true } } },
  });
  for (const d of duels) {
    const mine = d.challengerUserIds.includes(userId) ? d.challengerId : d.opponentId;
    const rival = mine === d.challengerId ? d.opponent.name : d.challenger.name;
    const outcome = d.winnerId === null ? 'draw' : d.winnerId === mine ? 'won' : 'lost';
    const amount = outcome === 'won' ? GUILD_REWARDS.duelWin : outcome === 'draw' ? GUILD_REWARDS.duelDraw : GUILD_REWARDS.duelParticipation;
    await payGuild(ctx, `duel:${d.id}`, amount, `Guild duel with ${rival}`, { duelId: d.id, outcome });
  }

  // Group sessions from the last few days that this athlete said they would join.
  const events = await tx.guildEvent.findMany({
    where: { cancelledAt: null, startsAt: { gte: new Date(ctx.now.getTime() - 4 * 86_400_000), lte: ctx.now }, rsvps: { some: { userId } } },
    include: { rsvps: { select: { userId: true } }, guild: { select: { name: true } } },
  });
  const paidSessions = await tx.xpEntry.findMany({ where: { userId, sourceType: 'guild', sourceId: { startsWith: 'session:' } }, select: { sourceId: true, localDate: true } });
  const stillValid = new Set<string>();
  for (const e of events) {
    const from = new Date(e.startsAt.getTime() - 2 * 3_600_000);
    const to = new Date(e.startsAt.getTime() + (e.durationMin * 60 + 4 * 3600) * 1000);
    const logged = await tx.activity.findMany({
      where: { userId: { in: e.rsvps.map((r) => r.userId) }, deletedAt: null, status: 'accepted', category: { in: ['fitness', 'sport'] }, startedAt: { gte: from, lte: to }, durationSec: { gte: 600 }, ...(e.typeKey ? { typeKey: e.typeKey } : {}) },
      select: { userId: true },
      distinct: ['userId'],
    });
    const attendees = new Set(logged.map((a) => a.userId));
    if (!attendees.has(userId) || attendees.size < 2) continue;
    stillValid.add(`session:${e.id}`);
    if (await payGuild(ctx, `session:${e.id}`, GUILD_REWARDS.groupSession, `Group session: ${e.title}`, { eventId: e.id, guildId: e.guildId })) {
      ctx.notifications.push({ userId, category: 'guild', title: 'Trained together', body: `${e.title} with ${e.guild.name}. +${GUILD_REWARDS.groupSession} XP.`, data: { screen: 'guild', guildId: e.guildId } });
    }
  }
  // A bonus whose session was deleted (or whose partner removed theirs) is taken back while the event is recent.
  const recentIds = new Set(events.map((e) => `session:${e.id}`));
  for (const p of paidSessions) {
    if (recentIds.has(p.sourceId) && !stillValid.has(p.sourceId)) await tx.xpEntry.deleteMany({ where: { userId, sourceType: 'guild', sourceId: p.sourceId } });
  }
}

// ───────────────────────── Rivalries ─────────────────────────

type RivalryWindow = Pick<Rivalry, 'metric' | 'disciplineKey' | 'startsOn' | 'endsOn' | 'baseline'> & { testKey?: string | null };

/**
 * Test duel results of one athlete for the duel's test, up to `until`: only
 * results taken to a protocol (never derived from training, never typed in as
 * self-reported) and not held for review. Scores only: the raw value is never read.
 */
async function duelResults(tx: Tx, rivalry: RivalryWindow, userId: string, until: string): Promise<DuelResult[]> {
  if (!rivalry.testKey || !rivalry.startsOn) return [];
  const rows = await tx.assessment.findMany({
    where: {
      userId, typeKey: rivalry.testKey, deletedAt: null, activityId: null, milestoneId: null,
      source: { in: [...TEST_DUEL.sources] }, status: { in: [...TEST_DUEL.statuses] },
      localDate: { gte: rivalry.startsOn, lte: until },
    },
    select: { typeKey: true, score: true, source: true, status: true, localDate: true },
  });
  return rows;
}

const DAY_MS = 86_400_000;

/** UTC instant at which `date` (YYYY-MM-DD) begins on this athlete's clock. */
async function localMidnight(tx: Tx, userId: string, date: string): Promise<Date> {
  const profile = await tx.profile.findUnique({ where: { userId }, select: { utcOffsetMinutes: true } });
  return new Date(Date.parse(`${date}T00:00:00Z`) - (profile?.utcOffsetMinutes ?? 0) * 60_000);
}

/**
 * Overall index when the rivalry began: the last snapshot from before the
 * first day on the athlete's own clock, so training on the day the challenge
 * was accepted does not count. Falls back to the value stored at acceptance
 * (an athlete with no earlier snapshot).
 */
async function ascentBaseline(tx: Tx, rivalry: RivalryWindow, userId: string): Promise<number | undefined> {
  const before = await tx.powerSnapshot.findFirst({ where: { userId, createdAt: { lt: await localMidnight(tx, userId, rivalry.startsOn!) } }, orderBy: { createdAt: 'desc' }, select: { overallIndex: true } });
  return before?.overallIndex ?? (rivalry.baseline as Record<string, number> | null)?.[userId];
}

const ascentPercent = (baseline: number, index: number) => Math.round(ascentRate(baseline, index) * 10_000) / 100; // percent of headroom

/** Score one side of a rivalry from that athlete's own data over the rivalry window. */
export async function rivalryScore(tx: Tx, rivalry: RivalryWindow, userId: string): Promise<number> {
  if (!rivalry.startsOn || !rivalry.endsOn) return 0;
  if (rivalry.metric === TEST_DUEL.metric) return duelScore(await duelResults(tx, rivalry, userId, rivalry.endsOn), rivalry.testKey ?? '', rivalry.startsOn, rivalry.endsOn);
  const metric = rivalry.metric as RivalryMetric;
  if (metric === 'xp') {
    const sum = await tx.xpEntry.aggregate({ where: { userId, localDate: { gte: rivalry.startsOn, lte: rivalry.endsOn }, sourceType: { not: 'rivalry' } }, _sum: { amount: true } });
    return sum._sum.amount ?? 0;
  }
  if (metric === 'ascent') {
    const baseline = await ascentBaseline(tx, rivalry, userId);
    // Only snapshots taken before the last day ended on the athlete's clock: training after the rivalry does not count.
    const end = await localMidnight(tx, userId, addDays(rivalry.endsOn, 1));
    const latest = await tx.powerSnapshot.findFirst({ where: { userId, createdAt: { lt: end } }, orderBy: { createdAt: 'desc' }, select: { overallIndex: true } });
    if (baseline === undefined || !latest) return 0;
    return ascentPercent(baseline, latest.overallIndex);
  }
  const rows = await tx.activity.findMany({ where: { userId, deletedAt: null, status: 'accepted', localDate: { gte: rivalry.startsOn, lte: rivalry.endsOn } } });
  const activities = rows.map((r) => toEngineActivity(r));
  if (metric === 'active_days') return cappedActiveDays(activities, rivalry.startsOn, rivalry.endsOn);
  return cappedDisciplineMinutes(activities, rivalry.disciplineKey ?? '', rivalry.startsOn, rivalry.endsOn);
}

/**
 * The running score at the end of each day from the first day to `until`
 * (inclusive, clipped to the last day), scored exactly as `rivalryScore`.
 */
export async function rivalrySeries(tx: Tx, rivalry: RivalryWindow, userId: string, until: string): Promise<{ date: string; score: number }[]> {
  if (!rivalry.startsOn || !rivalry.endsOn) return [];
  const last = until < rivalry.endsOn ? until : rivalry.endsOn;
  const dates: string[] = [];
  for (let d = rivalry.startsOn; d <= last && dates.length < 60; d = addDays(d, 1)) dates.push(d);
  if (dates.length === 0) return [];
  if (rivalry.metric === TEST_DUEL.metric) {
    const results = await duelResults(tx, rivalry, userId, last);
    return dates.map((date) => ({ date, score: duelScore(results, rivalry.testKey ?? '', rivalry.startsOn!, date) }));
  }
  const metric = rivalry.metric as RivalryMetric;

  if (metric === 'xp') {
    const rows = await tx.xpEntry.groupBy({ by: ['localDate'], where: { userId, localDate: { gte: rivalry.startsOn, lte: last }, sourceType: { not: 'rivalry' } }, _sum: { amount: true } });
    const perDay = new Map(rows.map((r) => [r.localDate, r._sum.amount ?? 0]));
    let total = 0;
    return dates.map((date) => ({ date, score: (total += perDay.get(date) ?? 0) }));
  }
  if (metric === 'ascent') {
    const baseline = await ascentBaseline(tx, rivalry, userId);
    if (baseline === undefined) return dates.map((date) => ({ date, score: 0 }));
    const offsetMs = (await localMidnight(tx, userId, dates[0]!)).getTime() - Date.parse(`${dates[0]}T00:00:00Z`);
    const snaps = await tx.powerSnapshot.findMany({ where: { userId, createdAt: { gte: await localMidnight(tx, userId, dates[0]!), lt: await localMidnight(tx, userId, addDays(last, 1)) } }, orderBy: { createdAt: 'asc' }, select: { overallIndex: true, createdAt: true } });
    let index = baseline;
    let i = 0;
    return dates.map((date) => {
      const endOfDay = Date.parse(`${addDays(date, 1)}T00:00:00Z`) + offsetMs;
      while (i < snaps.length && snaps[i]!.createdAt.getTime() < endOfDay) index = snaps[i++]!.overallIndex;
      return { date, score: ascentPercent(baseline, index) };
    });
  }
  const rows = await tx.activity.findMany({ where: { userId, deletedAt: null, status: 'accepted', localDate: { gte: rivalry.startsOn, lte: last } } });
  const activities = rows.map((r) => toEngineActivity(r));
  return dates.map((date) => ({
    date,
    score: metric === 'active_days' ? cappedActiveDays(activities, rivalry.startsOn!, date) : cappedDisciplineMinutes(activities, rivalry.disciplineKey ?? '', rivalry.startsOn!, date),
  }));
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
    const duel = r.metric === TEST_DUEL.metric;
    const ahead = duel ? duelWinner(challengerScore, opponentScore) : challengerScore === opponentScore ? null : challengerScore > opponentScore ? 'a' : 'b';
    const winnerId = ahead === null ? null : ahead === 'a' ? r.challengerId : r.opponentId;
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
          create: { userId: side.id, amount, sourceType: 'rivalry', sourceId: r.id, localDate: ctx.today, reason: duel ? `Test duel with ${side.rival}` : `Rivalry with ${side.rival}`, detail: { won, draw } as Prisma.InputJsonValue, rulesVersion: XP_RULES_VERSION },
          update: {},
        });
      }
      const payload = { rivalryId: r.id, rival: side.rival, outcome: won ? 'won' : draw ? 'draw' : 'lost', xp: amount };
      await tx.progressionEvent.create({ data: { userId: side.id, type: 'rivalry_completed', payload: payload as Prisma.InputJsonValue } });
      ctx.notifications.push({
        userId: side.id,
        category: 'rivalry',
        title: duel ? (won ? 'Test duel won' : draw ? 'Test duel drawn' : 'Test duel concluded') : won ? 'Rivalry won' : draw ? 'Rivalry drawn' : 'Rivalry concluded',
        body: won ? `You finished ahead of ${side.rival}.` : draw ? `You and ${side.rival} finished level.` : `${side.rival} finished ahead this time. The ledger stays open.`,
        data: { screen: 'rivalry', rivalryId: r.id },
      });
    }
  }
}
