import { getAssessmentType } from '../config/assessments.js';
import { masteryTier, type AttributeDef, type IndicatorDef } from '../config/attributes.js';
import {
  confidenceLevel,
  CORROBORATION_WEIGHTS,
  COVERAGE_BASE,
  FLAGGED_WEIGHT_FACTOR,
  FRESHNESS,
  freshnessOf,
  PRIOR_SCORE,
  SOURCE_WEIGHT,
} from '../config/confidence.js';
import type { AttributeResult, Evidence, EvidenceSource, IndicatorResult } from '../types.js';
import { clamp, DAY_MS, round, toMs } from '../util/math.js';

interface Weighted {
  evidence: Evidence;
  ms: number;
  /** Trust of this assessment type for this specific indicator. */
  trust: number;
}

const TEST_SOURCES: ReadonlySet<EvidenceSource> = new Set(['standardized_test', 'verified_competition', 'self_reported']);
const CONFLICT_WINDOW_DAYS = 30;
const CONFLICT_SPREAD = 20;

const sourceWeight = (e: Evidence): number =>
  SOURCE_WEIGHT[e.source] * (e.validationStatus === 'flagged' ? FLAGGED_WEIGHT_FACTOR : 1);

const isUsable = (e: Evidence): boolean => e.validationStatus !== 'rejected' && e.validationStatus !== 'pending';
const isValidated = (e: Evidence): boolean => e.validationStatus === 'accepted' || e.validationStatus === 'verified';

function groupByType(items: readonly Weighted[]): Map<string, Weighted[]> {
  const groups = new Map<string, Weighted[]>();
  for (const item of items) {
    const list = groups.get(item.evidence.assessmentType) ?? [];
    list.push(item);
    groups.set(item.evidence.assessmentType, list);
  }
  return groups;
}

/** 1 − Π(1 − pᵢ): independent pieces of evidence corroborate each other. */
function combineConfidence(groups: Map<string, Weighted[]>, freshnessFactor: (w: Weighted) => number): number {
  let miss = 1;
  for (const group of groups.values()) {
    const strengths = group
      .map((w) => sourceWeight(w.evidence) * w.trust * freshnessFactor(w))
      .sort((a, b) => b - a)
      .slice(0, CORROBORATION_WEIGHTS.length);
    strengths.forEach((s, i) => {
      miss *= 1 - clamp(s * CORROBORATION_WEIGHTS[i]!, 0, 1);
    });
  }
  return clamp(1 - miss, 0, 1);
}

/**
 * Estimate one indicator from all evidence on record.
 *
 * Current value
 *   - Only evidence inside the current window (120 days) defines it.
 *   - Per assessment type, the representative result is the best one from
 *     the last 42 days, or the most recent one when nothing is that recent.
 *   - Representatives of different types are averaged, weighted by trust.
 *   - With nothing inside the window the last known value is carried forward
 *     unchanged and the indicator is marked stale: missing data lowers
 *     *confidence*, never the score.
 *
 * Peak value
 *   - Best validated result per type over all time, averaged the same way.
 *     It is derived from the evidence set, so deleting or rejecting a result
 *     removes its effect — but simply getting older or training something
 *     else never lowers a peak.
 */
export function computeIndicator(def: IndicatorDef, evidence: readonly Evidence[], now: string | number): IndicatorResult {
  const nowMs = toMs(now);
  const relevant: Weighted[] = [];
  for (const e of evidence) {
    if (!isUsable(e)) continue;
    const type = getAssessmentType(e.assessmentType);
    const link = type?.indicators.find((i) => i.key === def.key);
    if (!link) continue;
    const ms = toMs(e.measuredAt);
    if (!Number.isFinite(ms) || ms > nowMs + DAY_MS) continue;
    relevant.push({ evidence: e, ms, trust: link.weight ?? 1 });
  }

  const empty: IndicatorResult = {
    key: def.key,
    name: def.name,
    weight: def.weight,
    current: null,
    peak: null,
    confidence: 0,
    confidenceLevel: 'none',
    freshness: 'none',
    lastEvidenceAt: null,
    evidenceIds: [],
    bestSource: null,
    peakConfidence: 0,
    peakAt: null,
    conflicting: false,
  };
  if (relevant.length === 0) return empty;

  const lastMs = Math.max(...relevant.map((r) => r.ms));
  const ageDays = Math.max(0, (nowMs - lastMs) / DAY_MS);
  const freshness = freshnessOf(ageDays);
  // Carry-forward: when nothing is recent, evaluate "as of" the last evidence.
  const asOf = ageDays <= FRESHNESS.currentWindowDays ? nowMs : lastMs;

  const inWindow = relevant.filter((r) => asOf - r.ms <= FRESHNESS.currentWindowDays * DAY_MS);
  // Validated results always take precedence: a result held for review only
  // speaks for the indicator when nothing validated exists, and then at half weight.
  const validatedInWindow = inWindow.filter((r) => isValidated(r.evidence));
  const currentIsValidated = validatedInWindow.length > 0;
  const windowed = currentIsValidated ? validatedInWindow : inWindow;
  const groups = groupByType(windowed);

  let weightSum = 0;
  let scoreSum = 0;
  const evidenceIds: string[] = [];
  let bestSource: EvidenceSource | null = null;
  for (const group of groups.values()) {
    const recent = group.filter((g) => asOf - g.ms <= FRESHNESS.recentBestDays * DAY_MS);
    const representative =
      recent.length > 0
        ? recent.reduce((best, g) => (g.evidence.score > best.evidence.score ? g : best))
        : group.reduce((latest, g) => (g.ms > latest.ms ? g : latest));
    const w = sourceWeight(representative.evidence) * representative.trust;
    weightSum += w;
    scoreSum += w * representative.evidence.score;
    evidenceIds.push(representative.evidence.id);
    if (!bestSource || SOURCE_WEIGHT[representative.evidence.source] > SOURCE_WEIGHT[bestSource]) {
      bestSource = representative.evidence.source;
    }
  }
  const current = weightSum > 0 ? scoreSum / weightSum : null;

  const confidence = combineConfidence(groups, (w) => FRESHNESS.factor[freshnessOf(Math.max(0, (nowMs - w.ms) / DAY_MS))]);

  // ── peak (validated evidence only, all time) ──
  const validated = relevant.filter((r) => isValidated(r.evidence));
  let peak: number | null = null;
  let peakAt: string | null = null;
  let peakConfidence = 0;
  if (validated.length > 0) {
    const vGroups = groupByType(validated);
    let pw = 0;
    let ps = 0;
    let topScore = -1;
    for (const group of vGroups.values()) {
      const best = group.reduce((b, g) => (g.evidence.score > b.evidence.score ? g : b));
      const w = sourceWeight(best.evidence) * best.trust;
      pw += w;
      ps += w * best.evidence.score;
      if (best.evidence.score > topScore) {
        topScore = best.evidence.score;
        peakAt = best.evidence.measuredAt;
      }
    }
    peak = pw > 0 ? ps / pw : null;
    if (peak !== null && current !== null && currentIsValidated) peak = Math.max(peak, current);
    peakConfidence = combineConfidence(vGroups, () => 1);
  }

  // ── conflicting test results ──
  let conflicting = false;
  for (const group of groups.values()) {
    const tests = group.filter((g) => TEST_SOURCES.has(g.evidence.source) && asOf - g.ms <= CONFLICT_WINDOW_DAYS * DAY_MS);
    if (tests.length >= 2) {
      const scores = tests.map((t) => t.evidence.score);
      if (Math.max(...scores) - Math.min(...scores) >= CONFLICT_SPREAD) conflicting = true;
    }
  }

  return {
    key: def.key,
    name: def.name,
    weight: def.weight,
    current: current === null ? null : round(current, 1),
    peak: peak === null ? null : round(peak, 1),
    confidence: round(confidence, 3),
    confidenceLevel: confidenceLevel(confidence, current !== null),
    freshness,
    lastEvidenceAt: new Date(lastMs).toISOString(),
    evidenceIds,
    bestSource,
    peakConfidence: round(peakConfidence, 3),
    peakAt,
    conflicting,
  };
}

const blend = (value: number | null, confidence: number, prior = PRIOR_SCORE): number =>
  value === null ? prior : prior + (value - prior) * clamp(confidence, 0, 1);

/**
 * Combine an attribute's indicators.
 *
 *   value      = weighted mean over indicators that have evidence
 *   coverage   = share of indicator weight that has evidence
 *   confidence = mean indicator confidence × (0.6 + 0.4 × coverage)
 *   effective  = PRIOR + (value − PRIOR) × confidence
 */
export function computeAttribute(
  def: AttributeDef,
  evidence: readonly Evidence[],
  now: string | number,
  masteryHours = 0,
): AttributeResult {
  const indicators = def.indicators.map((i) => computeIndicator(i, evidence, now));
  const totalWeight = def.indicators.reduce((s, i) => s + i.weight, 0);

  const covered = indicators.filter((i) => i.current !== null);
  const coveredWeight = covered.reduce((s, i) => s + i.weight, 0);
  const coverage = totalWeight > 0 ? coveredWeight / totalWeight : 0;

  const current = coveredWeight > 0 ? covered.reduce((s, i) => s + i.weight * i.current!, 0) / coveredWeight : null;
  const meanConfidence = coveredWeight > 0 ? covered.reduce((s, i) => s + i.weight * i.confidence, 0) / coveredWeight : 0;
  const confidence = meanConfidence * (COVERAGE_BASE + (1 - COVERAGE_BASE) * coverage);

  const peaked = indicators.filter((i) => i.peak !== null);
  const peakWeight = peaked.reduce((s, i) => s + i.weight, 0);
  const peak = peakWeight > 0 ? peaked.reduce((s, i) => s + i.weight * i.peak!, 0) / peakWeight : null;
  const peakCoverage = totalWeight > 0 ? peakWeight / totalWeight : 0;
  const peakMeanConfidence = peakWeight > 0 ? peaked.reduce((s, i) => s + i.weight * i.peakConfidence, 0) / peakWeight : 0;
  const peakConfidence = peakMeanConfidence * (COVERAGE_BASE + (1 - COVERAGE_BASE) * peakCoverage);

  let peakAt: string | null = null;
  let top = -1;
  for (const i of peaked) {
    if (i.peak! > top && i.peakAt) {
      top = i.peak!;
      peakAt = i.peakAt;
    }
  }

  const lastEvidenceAt = covered.reduce<string | null>(
    (latest, i) => (i.lastEvidenceAt && (!latest || i.lastEvidenceAt > latest) ? i.lastEvidenceAt : latest),
    null,
  );
  const freshness = freshnessOf(lastEvidenceAt ? Math.max(0, (toMs(now) - toMs(lastEvidenceAt)) / DAY_MS) : null);
  const needsReassessment = current === null || freshness === 'stale' || freshness === 'expired';

  const effective = blend(current, confidence);
  // Peak values rest on validated evidence only, so an attribute whose current
  // value comes from a result still held for review can sit above its peak.
  const peakEffective = blend(peak, peakConfidence);

  return {
    key: def.key,
    name: def.name,
    layer: def.layer,
    disciplineKey: def.disciplineKey ?? null,
    current: current === null ? null : round(current, 1),
    peak: peak === null ? null : round(peak, 1),
    peakAt,
    masteryHours: round(masteryHours, 1),
    masteryUnit: 'hours',
    masteryTier: masteryTier(masteryHours),
    confidence: round(confidence, 3),
    confidenceLevel: confidenceLevel(confidence, current !== null),
    freshness,
    lastEvidenceAt,
    needsReassessment,
    coverage: round(coverage, 3),
    effective: round(effective, 2),
    peakEffective: round(peakEffective, 2),
    indicators,
  };
}
