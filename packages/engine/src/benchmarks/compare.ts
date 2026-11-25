/**
 * Benchmark comparison: how an athlete's core attributes compare with a
 * reference profile (an elite archetype or a club-level athlete).
 *
 * Two separate answers:
 *  - shape match: are you built like this athlete? Which attributes stand out
 *    for you, relative to your own average, versus for them. Overall level is
 *    ignored, so a beginner can still be "built like a marathoner".
 *  - level: how far toward their numbers you are, attribute by attribute.
 *
 * A plain cosine of raw 0–100 scores is not usable for shape: every score is
 * positive, so any two profiles come out 85–99 % alike.
 */

/** Fewest assessed attributes for a shape match to mean anything. */
export const BENCHMARK_MIN_ASSESSED = 4;

/**
 * Smallest spread (score points) a profile is treated as having. A nearly
 * flat profile (an all-rounder) then reads as "balanced" rather than having
 * its tiny wobbles blown up into a strong shape.
 */
const SPREAD_FLOOR = 8;

export interface BenchmarkPair {
  you: number | null;
  benchmark: number;
}

function standardise(values: number[]): number[] {
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const spread = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
  const scale = Math.max(spread, SPREAD_FLOOR);
  return values.map((v) => (v - mean) / scale);
}

/**
 * Shape match 0–100 over the attributes you have assessed, or null with fewer
 * than {@link BENCHMARK_MIN_ASSESSED}. 100 = the same standouts and weak
 * spots; 0 = opposite ones.
 */
export function benchmarkShapeMatch(pairs: readonly BenchmarkPair[]): number | null {
  const assessed = pairs.filter((p): p is { you: number; benchmark: number } => p.you !== null);
  if (assessed.length < BENCHMARK_MIN_ASSESSED) return null;
  const you = standardise(assessed.map((p) => p.you));
  const them = standardise(assessed.map((p) => p.benchmark));
  const rms = Math.sqrt(you.reduce((s, v, i) => s + (v - them[i]!) ** 2, 0) / you.length);
  // Two standardised profiles that are exact opposites sit 2 apart.
  return Math.round(Math.max(0, Math.min(1, 1 - rms / 2)) * 100);
}

/**
 * Level 0–100: the average share of the benchmark reached, each attribute
 * capped at 100 %, with unassessed attributes counted as 0 so the number only
 * rises as more is measured.
 */
export function benchmarkLevel(pairs: readonly BenchmarkPair[]): number {
  if (pairs.length === 0) return 0;
  const sum = pairs.reduce((s, p) => s + (p.you !== null && p.benchmark > 0 ? Math.min(1, p.you / p.benchmark) : 0), 0);
  return Math.round((sum / pairs.length) * 100);
}
