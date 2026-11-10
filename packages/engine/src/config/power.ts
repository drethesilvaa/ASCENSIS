/**
 * Power formula configuration (version: see POWER_FORMULA_VERSION).
 *
 *   effective(a)  = PRIOR + (current(a) − PRIOR) × confidence(a)
 *   PhysicalIndex = powerMean_p(effective(core attributes), weights)          p = physicalExponent
 *   SpecIndex(d)  = powerMean_q(effective(attributes of discipline d))        q = specializationExponent
 *   SpecComposite = Σ rankShare[i] × SpecIndex(i-th best discipline), ≤ 100
 *   LifestyleIdx  = weighted mean of lifestyle attributes
 *   OverallIndex  = wP × PhysicalIndex + wS × SpecComposite + wL × LifestyleIdx
 *
 *   Physical Power       = round(PhysicalIndex × 10)       0–1000
 *   Specialization Power = round(SpecIndex(d)  × 10)       0–1000 per discipline
 *   Overall Power        = round(OverallIndex  × 100)      0–10 000
 *
 * Rating confidence (drives leaderboard eligibility) measures the *quality* of
 * the evidence behind what has been assessed — not how much has been
 * assessed. Unassessed attributes already sit at the prior, so a partial
 * profile is rated conservatively rather than excluded; what is excluded is
 * a rating resting on self-reports, flagged results or stale data, or on
 * fewer than `minCoreAttributesForRanking` core attributes.
 *
 * Why these choices:
 *  - Activity volume appears nowhere. Training more only matters if it shows
 *    up as measured performance (attributes) or as consistency, which saturates.
 *  - p = 0.5 makes the physical index sit below the plain average whenever
 *    attributes are uneven, so one outstanding attribute cannot buy the rest.
 *  - Confidence blending means an unverified or stale claim moves the score
 *    less than a repeated standardized test.
 *  - The best discipline counts in full, the second and third only partly,
 *    so a specialist is not penalised and a multi-sport athlete gets some
 *    (bounded) credit.
 */
export const POWER_CONFIG = {
  /** Exponent of the power mean across core attributes. < 1 penalises imbalance. */
  physicalExponent: 0.5,
  /** Exponent of the power mean across a discipline's attributes. */
  specializationExponent: 0.75,
  /** Share of each discipline's index that counts, ordered best → third best. */
  specializationRankShare: [1, 0.25, 0.1] as const,
  /** Weights of the three components of Overall Power. Must sum to 1. */
  overallWeights: { physical: 0.45, specialization: 0.4, lifestyle: 0.15 },
  scale: { physical: 10, specialization: 10, overall: 100 },
  /**
   * Fewer assessed core attributes than this and the rating stays
   * "provisional" (unranked), however good the evidence for those few is.
   */
  minCoreAttributesForRanking: 3,
} as const;
