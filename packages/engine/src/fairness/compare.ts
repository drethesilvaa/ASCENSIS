import { scoreAssessment, type ScoreContext } from '../assessments/score.js';
import { getAssessmentType } from '../config/assessments.js';
import { getActivityType } from '../config/activities.js';
import type { ActivityRecord, ConfidenceLevel, EvidenceSource, EvidenceValidationStatus } from '../types.js';
import { clamp, round } from '../util/math.js';

/**
 * Fair comparison.
 *
 * Two principles drive every competitive number in Ascensis:
 *  1. Compare capability or *relative progress*, never raw volume.
 *  2. Compare like with like: leaderboards are split into rank brackets and
 *     only list athletes whose rating rests on enough evidence.
 */

/**
 * Ascent rate: share of remaining headroom closed over a period.
 *
 *   rate = (end − start) / (100 − start)
 *
 * Moving a 20 to a 28 (10% of the headroom) and a 70 to a 73 (10% of the
 * headroom) score the same, so a beginner and a veteran can compete on
 * improvement without either being structurally favoured.
 */
export function ascentRate(startIndex: number, endIndex: number): number {
  const headroom = Math.max(1, 100 - startIndex);
  return round(clamp((endIndex - startIndex) / headroom, -1, 1), 4);
}

export type RivalryMetric = 'xp' | 'active_days' | 'ascent' | 'discipline_minutes';

export const RIVALRY_METRICS: readonly { key: RivalryMetric; name: string; description: string; unit: string }[] = [
  { key: 'ascent', name: 'Ascent', description: 'Share of your own remaining headroom closed during the rivalry. Fair across any gap in level.', unit: '%' },
  { key: 'active_days', name: 'Constancy', description: 'Days with a training session, capped at six a week so rest is never a disadvantage.', unit: 'days' },
  { key: 'xp', name: 'Momentum', description: 'XP earned during the rivalry. XP is already capped per day.', unit: 'XP' },
  { key: 'discipline_minutes', name: 'Practice', description: 'Minutes of a chosen discipline, capped at 120 a day.', unit: 'min' },
];

// ───────────────────────── Test duel ─────────────────────────

/**
 * A test duel: two friends take the same standardized test within a week and
 * the higher score wins. It runs as a rivalry with metric `test` and the test
 * stored beside it, but is not one of the open `RIVALRY_METRICS` (it is
 * started from a test, never from the rivalry picker).
 *
 * Only results taken to a protocol count, and only the 0–100 score is ever
 * compared or shown: measured values stay private, as with shared results.
 */
export const TEST_DUEL = {
  metric: 'test',
  name: 'Test duel',
  description: 'Both take the same standardized test within the 7 days. The best score each of you records wins. The 0–100 scores decide who wins.',
  unit: 'pts',
  days: 7,
  sources: ['standardized_test', 'verified_competition'] as const,
  statuses: ['accepted', 'verified'] as const,
} as const;

/** One recorded result, as much of it as the duel needs. */
export interface DuelResult {
  typeKey: string;
  /** 0–100 game score. */
  score: number;
  source: EvidenceSource;
  status: EvidenceValidationStatus;
  /** Day the test was taken, on the athlete's clock (YYYY-MM-DD). */
  localDate: string;
}

/** True when a result may count in a duel: taken to a protocol and not held or rejected. */
export function countsForDuel(r: Pick<DuelResult, 'source' | 'status'>): boolean {
  return (TEST_DUEL.sources as readonly string[]).includes(r.source) && (TEST_DUEL.statuses as readonly string[]).includes(r.status);
}

/**
 * One side's duel score: the best whole-number score from a counting result
 * of this test taken in [start, end]. 0 when there is none, so taking the
 * test at all beats not showing up.
 */
export function duelScore(results: readonly DuelResult[], typeKey: string, start: string, end: string): number {
  let best = 0;
  for (const r of results) {
    if (r.typeKey !== typeKey || r.localDate < start || r.localDate > end || !countsForDuel(r)) continue;
    best = Math.max(best, Math.round(clamp(r.score, 0, 100)));
  }
  return best;
}

/**
 * Whether the two sides of a duel may show each other their measured values.
 * Not for tests scored per bodyweight: the value beside the score would give
 * the bodyweight away.
 */
export function duelValuesShareable(typeKey: string): boolean {
  const def = getAssessmentType(typeKey);
  return !!def && def.normalize !== 'per_bodyweight';
}

/**
 * The easiest measured value that reaches `goal` duel points for this athlete:
 * the fewest reps (or the slowest time, when lower is better). Null when no
 * value gets there, or only one that would be held for review.
 */
export function duelTarget(typeKey: string, goal: number, ctx: ScoreContext): number | null {
  const def = getAssessmentType(typeKey);
  if (!def) return null;
  const whole = def.unit === 'reps' || def.unit === 'm' || def.unit === 'bpm' || (def.unit === 'sec' && (def.better === 'higher' || def.bounds.min >= 60));
  const scale = whole ? 1 : def.unit === 'sec' ? 100 : 10;
  // Search in steps of `1 / scale`, ordered from the worst result to the best.
  const sign = def.better === 'higher' ? 1 : -1;
  const at = (n: number) => scoreAssessment(typeKey, (sign * n) / scale, ctx);
  const reaches = (n: number) => {
    const r = at(n);
    return r.ok && Math.round(r.score ?? 0) >= goal;
  };
  let lo = sign > 0 ? Math.ceil(def.bounds.min * scale) : -Math.floor(def.bounds.max * scale);
  let hi = sign > 0 ? Math.floor(def.bounds.max * scale) : -Math.ceil(def.bounds.min * scale);
  if (!reaches(hi)) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (reaches(mid)) hi = mid;
    else lo = mid + 1;
  }
  return at(lo).status === 'flagged' ? null : (sign * lo) / scale;
}

/** The winning side, or null for a tie (including neither taking the test). */
export function duelWinner(a: number, b: number): 'a' | 'b' | null {
  if (a === b) return null;
  return a > b ? 'a' : 'b';
}

export const RIVALRY_LIMITS = {
  minDays: 7,
  maxDays: 56,
  /** Cap on counted active days per 7-day block. */
  maxActiveDaysPerWeek: 6,
  /** Cap on counted discipline minutes per day. */
  maxMinutesPerDay: 120,
} as const;

/** Active training days in [start, end], counting at most six per 7-day block. */
export function cappedActiveDays(activities: readonly ActivityRecord[], start: string, end: string): number {
  const days = [
    ...new Set(
      activities
        .filter((a) => a.validationStatus === 'accepted' && a.localDate >= start && a.localDate <= end && getActivityType(a.typeKey)?.isTraining)
        .map((a) => a.localDate),
    ),
  ].sort();
  const startMs = Date.parse(`${start}T00:00:00Z`);
  const perBlock = new Map<number, number>();
  for (const d of days) {
    const block = Math.floor((Date.parse(`${d}T00:00:00Z`) - startMs) / (7 * 86_400_000));
    perBlock.set(block, Math.min(RIVALRY_LIMITS.maxActiveDaysPerWeek, (perBlock.get(block) ?? 0) + 1));
  }
  return [...perBlock.values()].reduce((s, v) => s + v, 0);
}

/** Minutes of one discipline in [start, end], capped per day. */
export function cappedDisciplineMinutes(activities: readonly ActivityRecord[], disciplineKey: string, start: string, end: string): number {
  const perDay = new Map<string, number>();
  for (const a of activities) {
    if (a.validationStatus !== 'accepted' || a.localDate < start || a.localDate > end) continue;
    if (getActivityType(a.typeKey)?.disciplineKey !== disciplineKey) continue;
    perDay.set(a.localDate, Math.min(RIVALRY_LIMITS.maxMinutesPerDay, (perDay.get(a.localDate) ?? 0) + a.durationSec / 60));
  }
  return Math.round([...perDay.values()].reduce((s, v) => s + v, 0));
}

/** A power rating may appear on a competitive board only with enough evidence behind it. */
export function isRankable(confidence: ConfidenceLevel): boolean {
  return confidence === 'developing' || confidence === 'established';
}

/** Percentile (0–100) of `value` within `population`, share of entries at or below it. */
export function percentile(value: number, population: readonly number[]): number {
  if (population.length === 0) return 100;
  const atOrBelow = population.filter((v) => v <= value).length;
  return round((atOrBelow / population.length) * 100, 1);
}

export type LeaderboardMetric = 'overall_power' | 'physical_power' | 'specialization_power' | 'weekly_xp' | 'ascent_rate' | 'legacy_mastery';

export const LEADERBOARD_METRICS: readonly { key: LeaderboardMetric; name: string; description: string; usesCurrentCapability: boolean }[] = [
  { key: 'overall_power', name: 'Overall Power', description: 'Current validated capability. Peak values are not used.', usesCurrentCapability: true },
  { key: 'physical_power', name: 'Physical Power', description: 'Current general physical capability.', usesCurrentCapability: true },
  { key: 'specialization_power', name: 'Discipline Power', description: 'Current proficiency in one discipline.', usesCurrentCapability: true },
  { key: 'ascent_rate', name: 'Ascent Rate', description: 'Share of headroom closed in the last 28 days: progress relative to yourself.', usesCurrentCapability: true },
  { key: 'weekly_xp', name: 'Weekly Momentum', description: 'XP earned this week.', usesCurrentCapability: false },
  { key: 'legacy_mastery', name: 'Hall of Legacy', description: 'Lifetime mastery hours: recognition for the long road, kept separate from current standing.', usesCurrentCapability: false },
];
