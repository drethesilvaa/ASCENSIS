/**
 * Distance-dependent speed ceilings (A7, report I18).
 *
 * A single km/h cap is wrong at both ends: it flags strong club 5 Ks and lets
 * an impossible 100 km through. Instead each type has a curve of world-record
 * average speeds by distance (open men's records, 2026 — the fastest anyone has
 * gone), interpolated on log-distance:
 *
 * - faster than the curve × IMPOSSIBLE_MARGIN → rejected (GPS slack included);
 * - faster than the curve × VERY_FAST_RATIO → "very fast", held for review.
 */
export const IMPOSSIBLE_MARGIN = 1.04;
export const VERY_FAST_RATIO = 0.86;

/** [distance km, world-record average speed km/h], ascending distance. */
export const PACE_CURVES: Record<string, readonly (readonly [number, number])[]> = {
  running: [
    [0.1, 37.6],
    [0.4, 33.5],
    [1, 27.3],
    [1.609, 26.0],
    [3, 24.7],
    [5, 23.8],
    [10, 22.9],
    [21.1, 22.3],
    [42.2, 21.0],
    [50, 19.0],
    [100, 16.4],
    [320, 13.3],
  ],
  swimming: [
    [0.05, 8.6],
    [0.1, 7.8],
    [0.2, 7.1],
    [0.4, 6.5],
    [0.8, 6.4],
    [1.5, 6.2],
    [10, 5.6],
    [25, 5.0],
  ],
};

function interpolate(curve: readonly (readonly [number, number])[], km: number): number {
  if (km <= curve[0]![0]) return curve[0]![1];
  const last = curve[curve.length - 1]!;
  if (km >= last[0]) return last[1];
  for (let i = 1; i < curve.length; i++) {
    const [d1, v1] = curve[i]!;
    if (km <= d1) {
      const [d0, v0] = curve[i - 1]!;
      const f = (Math.log(km) - Math.log(d0)) / (Math.log(d1) - Math.log(d0));
      return v0 + (v1 - v0) * f;
    }
  }
  return last[1];
}

/** Ceilings for a distance, or null when the type has no curve (fixed limits apply). */
export function speedCeilings(typeKey: string, distanceKm: number): { impossibleKmh: number; veryFastKmh: number; recordKmh: number } | null {
  const curve = PACE_CURVES[typeKey];
  if (!curve || !(distanceKm > 0)) return null;
  const recordKmh = interpolate(curve, distanceKm);
  return { recordKmh, impossibleKmh: recordKmh * IMPOSSIBLE_MARGIN, veryFastKmh: recordKmh * VERY_FAST_RATIO };
}
