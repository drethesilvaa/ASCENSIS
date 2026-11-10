import { getActivityType } from '../config/activities.js';
import type { ActivityRecord, ConfidenceLevel } from '../types.js';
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
 * Ascent rate — share of remaining headroom closed over a period.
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

/** Percentile (0–100) of `value` within `population` — share of entries at or below it. */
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
  { key: 'ascent_rate', name: 'Ascent Rate', description: 'Share of headroom closed in the last 28 days — progress relative to yourself.', usesCurrentCapability: true },
  { key: 'weekly_xp', name: 'Weekly Momentum', description: 'XP earned this week.', usesCurrentCapability: false },
  { key: 'legacy_mastery', name: 'Hall of Legacy', description: 'Lifetime mastery hours — recognition for the long road, kept separate from current standing.', usesCurrentCapability: false },
];
