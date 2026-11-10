import type { ConfidenceLevel, EvidenceSource, Freshness } from '../types.js';

/**
 * How much a single piece of evidence is trusted, by origin (0–1).
 *
 *  verified_competition 1.00  result confirmed by a federation/timing integration
 *  standardized_test    0.75  in-app protocol, self-administered — repeat it to reach "established"
 *  wearable_import      0.65  device measured, but imported data is not a verified achievement
 *  workout_record       0.55  structured log (sets × reps × load) — real work, not a max test
 *  manual_activity      0.50  typed-in distance/time
 *  self_reported        0.35  ratings and declared results — always capped (see selfReportCap)
 */
export const SOURCE_WEIGHT: Record<EvidenceSource, number> = {
  verified_competition: 1.0,
  standardized_test: 0.75,
  wearable_import: 0.65,
  workout_record: 0.55,
  manual_activity: 0.5,
  self_reported: 0.35,
};

/** Flagged evidence still informs the current estimate, at half weight. */
export const FLAGGED_WEIGHT_FACTOR = 0.5;

export const FRESHNESS = {
  /** ≤ this many days: evidence is "fresh". */
  freshDays: 45,
  /** ≤ this many days: evidence still defines *current* capability. */
  currentWindowDays: 120,
  /** ≤ this many days: "stale"; beyond it "expired". */
  staleDays: 365,
  /** Everyday (non-test) efforts: best result inside this window represents the type. */
  recentBestDays: 42,
  /** Confidence multiplier per freshness state. The *score* is never decayed. */
  factor: { none: 0, fresh: 1, aging: 0.7, stale: 0.35, expired: 0.15 } satisfies Record<Freshness, number>,
} as const;

/** Extra same-type evidence corroborates with diminishing returns. */
export const CORROBORATION_WEIGHTS = [1, 0.5, 0.25] as const;

export const CONFIDENCE_LEVELS = {
  /** below → provisional */
  developing: 0.5,
  /** at or above → established */
  established: 0.8,
} as const;

/**
 * Attribute confidence = mean indicator confidence × (base + (1 − base) × coverage).
 * An attribute measured through one of several indicators is trusted less
 * than one measured through all of them, but is not treated as unknown.
 */
export const COVERAGE_BASE = 0.6;

/**
 * Prior used when blending toward "unknown": effective = prior + (value − prior) × confidence.
 * An unassessed attribute sits at the prior; it is neither rewarded nor treated as zero.
 */
export const PRIOR_SCORE = 10;

export function confidenceLevel(confidence: number, hasEvidence = true): ConfidenceLevel {
  if (!hasEvidence) return 'none';
  if (confidence >= CONFIDENCE_LEVELS.established) return 'established';
  if (confidence >= CONFIDENCE_LEVELS.developing) return 'developing';
  return 'provisional';
}

export function freshnessOf(ageDays: number | null): Freshness {
  if (ageDays === null) return 'none';
  if (ageDays <= FRESHNESS.freshDays) return 'fresh';
  if (ageDays <= FRESHNESS.currentWindowDays) return 'aging';
  if (ageDays <= FRESHNESS.staleDays) return 'stale';
  return 'expired';
}
