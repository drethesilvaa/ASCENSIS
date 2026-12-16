/**
 * How a match went: result, score and opponent for team and racket sports. Display
 * only, nothing here is scored. Added to a session afterwards (a watch records the
 * time and heart rate, never the result), imported sessions included.
 */

export type MatchResult = 'win' | 'draw' | 'loss';

export interface MatchDetails {
  result?: MatchResult | null;
  /** Goals, points or sets for the athlete's side. */
  scoreFor?: number | null;
  /** Against. */
  scoreAgainst?: number | null;
  opponent?: string | null;
  /** Each set as [ours, theirs], in the order played: tennis, padel and volleyball. */
  sets?: [number, number][] | null;
}

export const MATCH_LIMITS = { scoreMax: 999, opponentMax: 40, setsMax: 7, setScoreMax: 99 } as const;

/** "6-4, 3-6, 7-5" as sets. Empty text is no sets; null when any part cannot be read. */
export function parseSetScores(text: string): [number, number][] | null {
  const parts = text.split(/[,;/\s]+/).filter(Boolean);
  if (parts.length > MATCH_LIMITS.setsMax) return null;
  const sets: [number, number][] = [];
  for (const part of parts) {
    const match = /^(\d{1,2})[-–:](\d{1,2})$/.exec(part);
    if (!match) return null;
    sets.push([Number(match[1]), Number(match[2])]);
  }
  return sets;
}

/** "6-4 · 3-6 · 7-5". */
export const formatSetScores = (sets: readonly (readonly [number, number])[], separator = ' · '): string => sets.map(([a, b]) => `${a}-${b}`).join(separator);

/** Sets won by each side; a level set counts for neither. */
export const setsWon = (sets: readonly (readonly [number, number])[]): [number, number] => [sets.filter(([a, b]) => a > b).length, sets.filter(([a, b]) => b > a).length];

/** Sports that are played as matches against an opponent. */
export const MATCH_SPORTS: readonly string[] = [
  'football', 'basketball', 'volleyball', 'rugby', 'handball', 'tennis', 'padel',
  'wheelchair_basketball', 'wheelchair_rugby', 'sitting_volleyball',
];

/** The ones a match can end level; the rest always have a winner. */
const DRAW_SPORTS: readonly string[] = ['football', 'rugby', 'handball', 'wheelchair_rugby'];

/** What the score counts, for labels: sets in volleyball and racket sports, goals in football and handball, else points. */
export function matchScoreUnit(typeKey: string): 'goals' | 'sets' | 'points' {
  if (['football', 'handball'].includes(typeKey)) return 'goals';
  if (['volleyball', 'sitting_volleyball', 'tennis', 'padel'].includes(typeKey)) return 'sets';
  return 'points';
}

export const hasMatch = (typeKey: string): boolean => MATCH_SPORTS.includes(typeKey);
export const matchCanDraw = (typeKey: string): boolean => DRAW_SPORTS.includes(typeKey);

export function resultFromScore(scoreFor: number, scoreAgainst: number): MatchResult {
  return scoreFor > scoreAgainst ? 'win' : scoreFor < scoreAgainst ? 'loss' : 'draw';
}

const wholeScore = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MATCH_LIMITS.scoreMax ? v : null);

/**
 * The match as it is stored: whole scores only, a trimmed opponent, and a result that agrees with
 * the score when there is one. Null when nothing is left. Throws a message for a result that
 * cannot happen (a draw in a sport that has none, or a result against the score).
 */
export function cleanMatch(typeKey: string, input: MatchDetails | null | undefined): MatchDetails | null {
  if (!input) return null;
  if (!hasMatch(typeKey)) throw new Error('This sport has no match result.');
  const inRange = (v: number) => Number.isInteger(v) && v >= 0 && v <= MATCH_LIMITS.setScoreMax;
  const sets = matchScoreUnit(typeKey) === 'sets'
    ? (input.sets ?? []).filter(([a, b]) => inRange(a) && inRange(b)).slice(0, MATCH_LIMITS.setsMax)
    : [];
  // The sets decide the score, unless they come out level (a match stopped part-way).
  const [won, lost] = setsWon(sets);
  const scoreFor = won !== lost ? won : wholeScore(input.scoreFor);
  const scoreAgainst = won !== lost ? lost : wholeScore(input.scoreAgainst);
  const both = scoreFor !== null && scoreAgainst !== null;
  const opponent = input.opponent?.trim().slice(0, MATCH_LIMITS.opponentMax) || null;
  let result: MatchResult | null = input.result === 'win' || input.result === 'draw' || input.result === 'loss' ? input.result : null;
  if (both) {
    const implied = resultFromScore(scoreFor, scoreAgainst);
    if (result && result !== implied) throw new Error('The result does not match the score.');
    result = implied;
  }
  if (result === 'draw' && !matchCanDraw(typeKey)) throw new Error('This sport has no draws.');
  if (!result && scoreFor === null && scoreAgainst === null && !opponent && !sets.length) return null;
  // One side of a score alone says nothing.
  return { result, scoreFor: both ? scoreFor : null, scoreAgainst: both ? scoreAgainst : null, opponent, ...(sets.length ? { sets } : {}) };
}

export interface MatchRecordItem {
  startedAt: string;
  match?: MatchDetails | null;
}

export interface MatchRecord {
  /** Sessions with a result. */
  played: number;
  wins: number;
  draws: number;
  losses: number;
  /** Wins over matches played, 0 to 1; null before the first result. */
  winRate: number | null;
  /** Totals over the matches that have a full score. */
  scored: { matches: number; for: number; against: number };
  /** The last five results, newest first. */
  form: MatchResult[];
  /** The current run of the same result, newest first; null before the first result. */
  streak: { result: MatchResult; length: number } | null;
  /** Sessions of the sport that are still waiting for a result. */
  withoutResult: number;
}

/** A sport's record from its sessions, in any order. Only sessions with a result count as played. */
export function matchRecord(items: readonly MatchRecordItem[]): MatchRecord {
  const decided = items
    .filter((i): i is MatchRecordItem & { match: MatchDetails & { result: MatchResult } } => !!i.match?.result)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const count = (r: MatchResult) => decided.filter((i) => i.match.result === r).length;
  const wins = count('win');
  const scoredItems = decided.filter((i) => i.match.scoreFor != null && i.match.scoreAgainst != null);
  const newest = decided[0]?.match.result;
  let length = 0;
  for (const i of decided) {
    if (i.match.result !== newest) break;
    length += 1;
  }
  return {
    played: decided.length,
    wins,
    draws: count('draw'),
    losses: count('loss'),
    winRate: decided.length ? wins / decided.length : null,
    scored: { matches: scoredItems.length, for: scoredItems.reduce((s, i) => s + (i.match.scoreFor ?? 0), 0), against: scoredItems.reduce((s, i) => s + (i.match.scoreAgainst ?? 0), 0) },
    form: decided.slice(0, 5).map((i) => i.match.result),
    streak: newest ? { result: newest, length } : null,
    withoutResult: items.length - decided.length,
  };
}
