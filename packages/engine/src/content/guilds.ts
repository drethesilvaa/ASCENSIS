import { DISCIPLINES } from '../config/disciplines.js';

/**
 * Guild rules shared by the API (which enforces them) and the app (which
 * explains them). Pure data and arithmetic: no I/O.
 *
 * The weekly loop: every guild takes on two shared goals sized to its
 * membership, keeps a streak while most of its members train, and plays in a
 * weekly league against guilds of the same tier. Scores are XP per member, so
 * a small, consistent guild can beat a big, quiet one.
 */

// ───────────────────────── Size and goals ─────────────────────────

/** A guild's default goals are written for this many members, then scaled. */
export const GUILD_GOAL_REFERENCE_SIZE = 10;
/** Goals never shrink below what this many members would face. */
export const GUILD_GOAL_MIN_MEMBERS = 3;
/** How many shared goals a guild takes on each week. */
export const GUILD_GOALS_PER_WEEK = 2;
/** The goals a new guild starts with. */
export const DEFAULT_GUILD_GOALS = ['guild_forty_sessions', 'guild_shared_road'] as const;

/**
 * The target of a shared goal for a guild of `members`: the reference target
 * scaled per member, never below the minimum size, rounded to a whole number.
 */
export function scaledGuildTarget(referenceTarget: number, members: number): number {
  const size = Math.max(GUILD_GOAL_MIN_MEMBERS, Math.floor(members));
  return Math.max(1, Math.round((referenceTarget * size) / GUILD_GOAL_REFERENCE_SIZE));
}

/** Members a guild can hold at a level: 25 to start, five more per level, at most 50. */
export const GUILD_MEMBER_CAP = { base: 25, perLevel: 5, max: 50 } as const;
export const guildMemberCap = (level: number): number =>
  Math.min(GUILD_MEMBER_CAP.max, GUILD_MEMBER_CAP.base + GUILD_MEMBER_CAP.perLevel * Math.max(0, Math.floor(level) - 1));

// ───────────────────────── Weekly streak ─────────────────────────

/** A week keeps the guild streak when at least this share of members trained. */
export const GUILD_STREAK_SHARE = 0.6;
/** Members needed before a guild can hold a streak or play in a league. */
export const GUILD_MIN_RANKED_MEMBERS = 3;

/** Members who must train this week to keep the streak. */
export const guildStreakNeeded = (members: number): number => Math.max(1, Math.ceil(members * GUILD_STREAK_SHARE));

// ───────────────────────── Leagues ─────────────────────────

export interface GuildLeague {
  tier: number;
  key: string;
  name: string;
}

export const GUILD_LEAGUES: readonly GuildLeague[] = [
  { tier: 1, key: 'bronze', name: 'Bronze' },
  { tier: 2, key: 'silver', name: 'Silver' },
  { tier: 3, key: 'gold', name: 'Gold' },
  { tier: 4, key: 'platinum', name: 'Platinum' },
  { tier: 5, key: 'diamond', name: 'Diamond' },
];
export const getGuildLeague = (tier: number): GuildLeague => GUILD_LEAGUES[Math.min(GUILD_LEAGUES.length, Math.max(1, tier)) - 1]!;

/** League score divides weekly XP by the member count, but never by fewer than this. */
export const GUILD_SCORE_MIN_DIVISOR = 5;
export const guildWeekScore = (xp: number, members: number): number =>
  Math.round(Math.max(0, xp) / Math.max(GUILD_SCORE_MIN_DIVISOR, members));

/** Share of a tier promoted (top) and relegated (bottom) each week. */
export const GUILD_LEAGUE_MOVE_SHARE = 0.2;

export type LeagueOutcome = 'promoted' | 'relegated' | 'stayed';

/**
 * How many guilds of a tier move up and down this week. With fewer than three
 * guilds nobody moves on rank alone; a guild that scored nothing still drops.
 */
export function leagueMoves(ranked: number): { promote: number; relegate: number } {
  if (ranked < 3) return { promote: 0, relegate: 0 };
  const n = Math.max(1, Math.floor(ranked * GUILD_LEAGUE_MOVE_SHARE));
  return { promote: n, relegate: ranked >= 5 ? n : 0 };
}

/** Outcome for the guild at `position` (1-based) of `ranked` in `tier`. */
export function leagueOutcome(position: number, ranked: number, tier: number, score: number): LeagueOutcome {
  const { promote, relegate } = leagueMoves(ranked);
  if (score <= 0) return tier > 1 ? 'relegated' : 'stayed';
  if (position <= promote && tier < GUILD_LEAGUES.length) return 'promoted';
  if (relegate > 0 && position > ranked - relegate && tier > 1) return 'relegated';
  return 'stayed';
}

// ───────────────────────── Rewards ─────────────────────────

export const GUILD_REWARDS = {
  /** Paid to each member who trained in a week the guild was promoted. */
  promotion: 100,
  duelWin: 120,
  duelDraw: 80,
  /** Paid to anyone who earned XP during a duel their guild lost. */
  duelParticipation: 40,
  /** Paid once per group session to each attendee who logged it, when at least two did. */
  groupSession: 40,
} as const;

/** Duels last a week, or two. */
export const GUILD_DUEL_DAYS = [7, 14] as const;

// ───────────────────────── Level unlocks ─────────────────────────

export interface GuildFrame {
  key: string;
  name: string;
  /** Guild level that unlocks it. */
  level: number;
}

/** Banner frames drawn around the emblem. Cosmetic only: guild perks never touch XP. */
export const GUILD_FRAMES: readonly GuildFrame[] = [
  { key: 'plain', name: 'Plain', level: 1 },
  { key: 'ring', name: 'Ring', level: 2 },
  { key: 'double', name: 'Double ring', level: 3 },
  { key: 'notched', name: 'Notched', level: 5 },
  { key: 'laurel', name: 'Laurel', level: 7 },
  { key: 'crown', name: 'Crown', level: 10 },
];
export const getGuildFrame = (key: string): GuildFrame | undefined => GUILD_FRAMES.find((f) => f.key === key);

/** Everything a guild unlocks by level, in order, for the app to show what comes next. */
export function guildUnlocks(): { level: number; label: string }[] {
  const out: { level: number; label: string }[] = [];
  for (const f of GUILD_FRAMES) if (f.level > 1) out.push({ level: f.level, label: `${f.name} banner frame` });
  for (let level = 2; guildMemberCap(level) > guildMemberCap(level - 1); level++) out.push({ level, label: `Room for ${guildMemberCap(level)} members` });
  return out.sort((a, b) => a.level - b.level || a.label.localeCompare(b.label));
}

// ───────────────────────── Discovery ─────────────────────────

/** What a guild trains for: any discipline, or general fitness. */
export const GUILD_FOCUS: readonly { key: string; name: string }[] = [
  { key: 'general', name: 'General fitness' },
  ...DISCIPLINES.map((d) => ({ key: d.key, name: d.name })),
];
export const GUILD_FOCUS_KEYS = GUILD_FOCUS.map((f) => f.key);
export const MAX_GUILD_FOCUS = 3;

/** Group chats a guild may link to. Anything else is refused. */
export const GUILD_CHAT_HOSTS = ['chat.whatsapp.com', 'discord.gg', 'discord.com', 't.me', 'signal.group', 'groupme.com'] as const;

/** True for an https link to one of the allowed chat hosts. */
export function isAllowedGuildChat(url: string): boolean {
  // No URL parser here (the engine has no DOM or Node types): a strict pattern instead.
  const match = /^https:\/\/([a-z0-9.-]+)(\/[A-Za-z0-9._~!$&'()*+,;=:%\/?#-]*)?$/i.exec(url.trim());
  if (!match || url.length > 200) return false;
  const host = match[1]!.toLowerCase();
  return GUILD_CHAT_HOSTS.some((h) => host === h || host === `www.${h}`);
}
