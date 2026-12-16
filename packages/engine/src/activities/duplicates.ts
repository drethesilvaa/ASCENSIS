import { ACTIVITY_LIMITS, getActivityType } from '../config/activities.js';
import type { ActivityInput, ActivityMetrics, ActivityRecord } from '../types.js';
import { toMs } from '../util/math.js';

export interface DuplicateMatch {
  existingId: string;
  reason: 'same_start' | 'overlap';
  /** Share of the shorter activity covered by the overlap, 0–1. */
  overlapShare: number;
}

/** Types that describe the same real-world session when they overlap in time. */
function sameFamily(a: string, b: string): boolean {
  if (a === b) return true;
  const ta = getActivityType(a);
  const tb = getActivityType(b);
  if (!ta || !tb) return false;
  // A wearable often labels a session with a neighbouring type
  // (e.g. "functional strength" vs a manual "strength training").
  return !!ta.disciplineKey && ta.disciplineKey === tb.disciplineKey && ta.category === tb.category && ta.isTraining && tb.isTraining;
}

/**
 * Find an existing activity that represents the same real-world session as
 * `candidate`, regardless of source. Used both when importing (so a workout
 * already logged by hand is not counted twice) and when logging by hand.
 *
 * Point-in-time logs (nutrition, hydration, habits) are never deduplicated:
 * two glasses of water are two glasses of water.
 */
export function findDuplicate(candidate: ActivityInput, existing: readonly ActivityRecord[]): DuplicateMatch | null {
  const type = getActivityType(candidate.typeKey);
  if (!type || ['nutrition', 'hydration', 'habit'].includes(candidate.typeKey)) return null;

  const cStart = toMs(candidate.startedAt);
  const cEnd = cStart + candidate.durationSec * 1000;
  let best: DuplicateMatch | null = null;

  for (const other of existing) {
    if (other.validationStatus === 'rejected' || other.validationStatus === 'duplicate') continue;
    if (!sameFamily(candidate.typeKey, other.typeKey)) continue;

    const oStart = toMs(other.startedAt);
    const oEnd = oStart + other.durationSec * 1000;

    const startDelta = Math.abs(cStart - oStart) / 1000;
    const overlap = Math.max(0, Math.min(cEnd, oEnd) - Math.max(cStart, oStart));
    const shorter = Math.min(cEnd - cStart, oEnd - oStart);
    const share = shorter > 0 ? overlap / shorter : 0;

    let match: DuplicateMatch | null = null;
    if (share >= ACTIVITY_LIMITS.duplicateOverlapShare) {
      match = { existingId: other.id, reason: 'overlap', overlapShare: share };
    } else if (startDelta <= ACTIVITY_LIMITS.duplicateStartToleranceSec && candidate.typeKey === other.typeKey) {
      match = { existingId: other.id, reason: 'same_start', overlapShare: share };
    }
    if (match && (!best || match.overlapShare > best.overlapShare)) best = match;
  }
  return best;
}

/** Measurements a second recording of the same session can add to the one that was kept. */
const FILLABLE = ['distanceKm', 'avgHeartRate', 'maxHeartRate', 'elevationGainM', 'avgPowerW', 'caloriesKcal', 'splitsSecPerKm', 'hrSeries', 'heatmap'] as const;
export type FillableMetric = (typeof FILLABLE)[number];

const missing = (v: unknown) => v === undefined || v === null || v === 0 || (Array.isArray(v) && v.length === 0);

/**
 * The same session often reaches Ascensis twice: a run recorded on the phone and
 * again by a Garmin (through Garmin Connect, or Strava, into Health Connect /
 * Apple Health), or the Garmin's copy and Strava's copy of it. Only the first
 * one counts; the later one is kept as a duplicate. This takes what the
 * duplicate measured and the kept one did not (heart rate, climb, power, splits,
 * distance) and adds it to the kept one. Nothing the kept session already has
 * is changed.
 *
 * Splits are only taken when they are plausible for running and fit in the kept
 * session's duration (the bounds manual splits are held to).
 */
export function fillFromDuplicate(kept: ActivityMetrics, other: ActivityMetrics, keptDurationSec: number): { metrics: ActivityMetrics; filled: FillableMetric[] } {
  const metrics: ActivityMetrics = { ...kept };
  const filled: FillableMetric[] = [];
  for (const key of FILLABLE) {
    const value = other[key];
    if (!missing(kept[key]) || missing(value)) continue;
    if (key === 'splitsSecPerKm') {
      const splits = value as number[];
      if (splits.some((v) => !Number.isFinite(v) || v < 130 || v > 1800) || splits.reduce((a, b) => a + b, 0) > keptDurationSec * 1.05) continue;
    } else if (key === 'heatmap') {
      if (!(value as ActivityMetrics['heatmap'])?.cells?.length) continue;
    } else if (key === 'hrSeries') {
      if (!Array.isArray(value) || value.length > 400) continue;
    } else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
    (metrics as Record<string, unknown>)[key] = value;
    filled.push(key);
  }
  return { metrics, filled };
}
