/**
 * Heart rate through a session: a compact series stored with the activity, and the
 * zones it is read in. The watch records every beat; the activity keeps about
 * HEART_RATE_SERIES_MAX_POINTS averages, enough to draw a curve and to say how long
 * the athlete spent in each zone.
 */

import { ACTIVITY_LIMITS } from '../config/activities.js';

/** [seconds since the session started, bpm]. */
export type HeartRatePoint = readonly [number, number];

export const HEART_RATE_SERIES_MAX_POINTS = 180;
/** Plausible readings; anything outside is a sensor glitch and is dropped. */
/** The same bounds validateActivity holds a stored series to (ACTIVITY_LIMITS.heartRate), so a glitch never fails an import. */
const MIN_BPM = ACTIVITY_LIMITS.heartRate.min;
const MAX_BPM = ACTIVITY_LIMITS.heartRate.max;
/** Share of max heart rate where zones 1 to 5 start (the same bands the watch shows). */
export const HEART_ZONE_FLOORS = [0.5, 0.6, 0.7, 0.8, 0.9] as const;
export const DEFAULT_MAX_HEART_RATE = 190;

/** 220 − age, bounded; the rule the watch uses too. Falls back to a common default without an age. */
export function maxHeartRateForAge(age: number | null | undefined): number {
  if (age == null || !Number.isFinite(age) || age < 5 || age > 110) return DEFAULT_MAX_HEART_RATE;
  return Math.min(230, Math.max(100, 220 - Math.round(age)));
}

/** Zone 1 to 5 for a reading, 0 below zone 1 (or without a reading). */
export function heartRateZoneOf(bpm: number, maxHeartRate: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (!(bpm > 0) || !(maxHeartRate > 0)) return 0;
  const share = bpm / maxHeartRate;
  let zone = 0;
  for (let i = 0; i < HEART_ZONE_FLOORS.length; i += 1) if (share >= HEART_ZONE_FLOORS[i]!) zone = i + 1;
  return zone as 0 | 1 | 2 | 3 | 4 | 5;
}

/**
 * Averages raw samples into at most `maxPoints` buckets across the session. `startMs` is when the
 * session began; samples outside it (a minute's slack at the end) are ignored.
 */
export function downsampleHeartRate(samples: readonly { timeMs: number; bpm: number }[], startMs: number, durationSec: number, maxPoints = HEART_RATE_SERIES_MAX_POINTS): HeartRatePoint[] {
  const span = Math.max(durationSec, 1);
  const valid = samples
    .map((s) => ({ offset: (s.timeMs - startMs) / 1000, bpm: s.bpm }))
    .filter((s) => Number.isFinite(s.offset) && Number.isFinite(s.bpm) && s.bpm >= MIN_BPM && s.bpm <= MAX_BPM && s.offset >= 0 && s.offset <= span + 60)
    .sort((a, b) => a.offset - b.offset);
  if (!valid.length) return [];
  const bucketSec = Math.max(1, Math.ceil(span / Math.max(1, maxPoints)));
  const buckets = new Map<number, { t: number; bpm: number; n: number }>();
  for (const s of valid) {
    const key = Math.floor(s.offset / bucketSec);
    const b = buckets.get(key) ?? { t: 0, bpm: 0, n: 0 };
    b.t += s.offset;
    b.bpm += s.bpm;
    b.n += 1;
    buckets.set(key, b);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, b]) => [Math.round(b.t / b.n), Math.round(b.bpm / b.n)] as const)
    .slice(0, maxPoints);
}

/** A reading stands for at most this long, so a gap in the data does not count as time in a zone. */
const MAX_STEP_SEC = 60;

/** Seconds in each zone, index 0 (below zone 1) to 5, each reading counting until the next one. */
export function timeInHeartRateZones(series: readonly HeartRatePoint[], maxHeartRate: number): number[] {
  const seconds = [0, 0, 0, 0, 0, 0];
  if (series.length === 0) return seconds;
  const steps = series.slice(1).map((p, i) => p[0] - series[i]![0]).filter((s) => s > 0).sort((a, b) => a - b);
  const typical = steps.length ? steps[Math.floor(steps.length / 2)]! : 5;
  series.forEach((point, i) => {
    const next = series[i + 1];
    const step = next ? next[0] - point[0] : typical;
    seconds[heartRateZoneOf(point[1], maxHeartRate)]! += Math.min(Math.max(step, 0), MAX_STEP_SEC);
  });
  return seconds;
}
