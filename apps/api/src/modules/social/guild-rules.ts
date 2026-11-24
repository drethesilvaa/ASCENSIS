import {
  addDays,
  DEFAULT_GUILD_GOALS,
  GUILD_GOALS_PER_WEEK,
  guildWeekScore,
  scaledGuildTarget,
  weekStart,
} from '@ascensis/engine';
import { Prisma } from '../../generated/prisma/client.js';
import type { Tx } from '../../common/prisma.service.js';

/**
 * Server-side guild helpers shared by the guild controllers, the progression
 * sync and the weekly settlement. Rules (sizes, shares, rewards) live in the
 * engine (`content/guilds.ts`); this file only reads and writes the database.
 */

export interface WeekWindow {
  start: string;
  end: string;
}

export const weekOf = (localDate: string): WeekWindow => {
  const start = weekStart(localDate);
  return { start, end: addDays(start, 6) };
};

/** Today in UTC: the clock leagues and duels keep, so every guild shares one week. */
export const utcToday = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

/**
 * The goals a guild is working on in the week of `today`. A set the leader
 * picked for a later week takes over on its Monday.
 */
export function activeGoalKeys(guild: { goalKeys: string[]; nextGoalKeys: string[]; nextGoalsFrom: string | null }, today: string): string[] {
  const pendingLive = guild.nextGoalsFrom !== null && guild.nextGoalKeys.length > 0 && guild.nextGoalsFrom <= weekStart(today);
  const keys = pendingLive ? guild.nextGoalKeys : guild.goalKeys;
  return keys.length ? keys.slice(0, GUILD_GOALS_PER_WEEK) : [...DEFAULT_GUILD_GOALS];
}

/** A shared goal's target for a guild of `members`. */
export const guildGoalTarget = (objective: unknown, members: number): number =>
  scaledGuildTarget((objective as { target?: number } | null)?.target ?? 0, members);

/**
 * XP each member of each guild earned in [start, end], counting only days
 * since they joined that guild. Guild rewards themselves are left out, so a
 * guild's result never feeds its own score.
 */
export async function weeklyXp(db: Tx, guildIds: readonly string[], window: WeekWindow): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  if (guildIds.length === 0) return out;
  const rows = await db.$queryRaw<{ guildId: string; userId: string; xp: bigint | number | null }[]>`
    SELECT gm."guildId", gm."userId", COALESCE(SUM(x.amount), 0) AS xp
    FROM "GuildMember" gm
    LEFT JOIN "XpEntry" x
      ON x."userId" = gm."userId"
     AND x."localDate" >= GREATEST(gm."joinedLocalOn", ${window.start})
     AND x."localDate" <= ${window.end}
     AND x."sourceType" <> 'guild'
    WHERE gm."guildId" IN (${Prisma.join(guildIds.map((id) => Prisma.sql`${id}::uuid`))})
      AND gm."joinedLocalOn" <= ${window.end}
    GROUP BY gm."guildId", gm."userId"`;
  for (const row of rows) {
    const byMember = out.get(row.guildId) ?? new Map<string, number>();
    byMember.set(row.userId, Math.max(0, Number(row.xp ?? 0)));
    out.set(row.guildId, byMember);
  }
  return out;
}

/** Of `userIds`, who logged at least one workout or sport in the window. Rest days never count against anyone; only training counts for. */
export async function trainedIn(db: Tx, userIds: readonly string[], window: WeekWindow): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db.activity.groupBy({
    by: ['userId'],
    where: { userId: { in: [...userIds] }, deletedAt: null, status: 'accepted', category: { in: ['fitness', 'sport'] }, localDate: { gte: window.start, lte: window.end } },
  });
  return new Set(rows.map((r) => r.userId));
}

export interface GuildWeekStats {
  members: number;
  xp: number;
  score: number;
  trained: number;
  trainedUserIds: string[];
  xpByMember: Map<string, number>;
}

/** Live (or final) weekly numbers for each guild: XP, league score and who trained. */
export async function guildWeekStats(db: Tx, guildIds: readonly string[], window: WeekWindow): Promise<Map<string, GuildWeekStats>> {
  const xp = await weeklyXp(db, guildIds, window);
  const everyone = [...new Set([...xp.values()].flatMap((m) => [...m.keys()]))];
  const trained = await trainedIn(db, everyone, window);
  const out = new Map<string, GuildWeekStats>();
  for (const id of guildIds) {
    const byMember = xp.get(id) ?? new Map<string, number>();
    const total = [...byMember.values()].reduce((s, v) => s + v, 0);
    const trainedUserIds = [...byMember.keys()].filter((u) => trained.has(u));
    out.set(id, { members: byMember.size, xp: total, score: guildWeekScore(total, byMember.size), trained: trainedUserIds.length, trainedUserIds, xpByMember: byMember });
  }
  return out;
}

/** Average workouts per member per week over the last four weeks: the directory's activity badge. */
export async function sessionsPerMemberWeek(db: Tx, guildIds: readonly string[], today: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (guildIds.length === 0) return out;
  const from = addDays(today, -27);
  const rows = await db.$queryRaw<{ guildId: string; members: bigint | number; sessions: bigint | number }[]>`
    SELECT gm."guildId",
           COUNT(DISTINCT gm."userId") AS members,
           COUNT(a.id) AS sessions
    FROM "GuildMember" gm
    LEFT JOIN "Activity" a
      ON a."userId" = gm."userId"
     AND a."deletedAt" IS NULL
     AND a.status = 'accepted'
     AND a.category IN ('fitness', 'sport')
     AND a."localDate" >= ${from}
     AND a."localDate" <= ${today}
    WHERE gm."guildId" IN (${Prisma.join(guildIds.map((id) => Prisma.sql`${id}::uuid`))})
    GROUP BY gm."guildId"`;
  for (const row of rows) {
    const members = Number(row.members);
    out.set(row.guildId, members > 0 ? Math.round((Number(row.sessions) / members / 4) * 10) / 10 : 0);
  }
  return out;
}

export type GuildLogKind =
  | 'founded' | 'joined' | 'left' | 'level_up' | 'week' | 'duel_started' | 'duel_result' | 'event' | 'pinned';

export async function logGuild(db: Tx, guildId: string, kind: GuildLogKind, payload: Record<string, unknown> = {}, actorId?: string): Promise<void> {
  await db.guildLog.create({ data: { guildId, kind, actorId: actorId ?? null, payload: payload as Prisma.InputJsonValue } });
}

const yearNow = () => new Date().getUTCFullYear();
export const isMinor = (birthYear: number | null | undefined): boolean =>
  birthYear !== null && birthYear !== undefined && yearNow() - birthYear < 18;

/**
 * The organisation rule, for guilds: a minor cannot reach an adult who hides
 * from minors. Returns the user ids `viewer` may not see among `others`.
 */
export async function hiddenFromMinor(db: Tx, viewerId: string, others: readonly string[]): Promise<Set<string>> {
  const viewer = await db.profile.findUnique({ where: { userId: viewerId }, select: { birthYear: true } });
  if (!isMinor(viewer?.birthYear) || others.length === 0) return new Set();
  const rows = await db.profile.findMany({ where: { userId: { in: [...others] }, hideFromMinors: true }, select: { userId: true, birthYear: true } });
  return new Set(rows.filter((r) => !isMinor(r.birthYear)).map((r) => r.userId));
}
