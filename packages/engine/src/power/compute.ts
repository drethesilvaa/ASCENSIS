import { confidenceLevel, PRIOR_SCORE } from '../config/confidence.js';
import { DISCIPLINES } from '../config/disciplines.js';
import { POWER_CONFIG as P } from '../config/power.js';
import type { AttributeResult, PowerResult, PowerTerm, SpecializationPower } from '../types.js';
import { POWER_FORMULA_VERSION } from '../version.js';
import { clamp, powerMean, round } from '../util/math.js';
import { CORE_ATTRIBUTES } from '../config/attributes.js';

export type PowerMode = 'current' | 'peak';

export interface PowerInput {
  /** Core + specialization attribute results. */
  attributes: readonly AttributeResult[];
  /** Lifestyle index, 0–100 (already confidence-blended). */
  lifestyleIndex: number;
  lifestyleAttributes?: readonly AttributeResult[];
  /** Disciplines the athlete practises. When given, only these are rated. */
  enrolledDisciplines?: readonly string[];
  /** Attributes left out entirely (A14). */
  notApplicable?: readonly string[];
}

const valueOf = (a: AttributeResult, mode: PowerMode): number => (mode === 'peak' ? a.peakEffective : a.effective);

/**
 * Compute Physical, Specialization and Overall power.
 *
 * `mode: 'current'` uses current confidence-adjusted attributes and is what
 * leaderboards rank on. `mode: 'peak'` uses peak attributes and is what
 * ranks are judged on. See config/power.ts for the formula and rationale.
 */
export function computePower(input: PowerInput, mode: PowerMode = 'current'): PowerResult {
  const byKey = new Map(input.attributes.map((a) => [a.key, a]));
  const na = new Set(input.notApplicable ?? []);
  // Not applicable: weight 0, so the term is shown but neither helps nor drags.
  const exclude = (t: PowerTerm): PowerTerm => (na.has(t.key) ? { ...t, weight: 0, note: 'Not applicable — not counted' } : t);

  // ── Physical ──
  const physicalTerms: PowerTerm[] = CORE_ATTRIBUTES.map((def) => {
    const a = byKey.get(def.key);
    const value = a ? valueOf(a, mode) : PRIOR_SCORE;
    return {
      key: def.key,
      label: def.name,
      value: round(value, 2),
      weight: def.weight,
      contribution: 0,
      note: !a || a.current === null ? 'Not assessed — counted at the neutral prior' : `${a.confidenceLevel} confidence`,
    };
  }).map(exclude);
  const physicalIndex = powerMean(physicalTerms, P.physicalExponent);
  // Contribution = share of the power-mean numerator, for display.
  const numerator = physicalTerms.reduce((s, t) => s + t.weight * t.value ** P.physicalExponent, 0);
  for (const t of physicalTerms) {
    t.contribution = numerator > 0 ? round(((t.weight * t.value ** P.physicalExponent) / numerator) * physicalIndex, 2) : 0;
  }

  // ── Specialization ──
  // A discipline is rated when the athlete practises it. Shared tests (a 5 km
  // informs both Running and Hybrid Fitness) must not conjure a rating for a
  // discipline the athlete never took up. Without an enrolment list, every
  // discipline with evidence is rated.
  const enrolled = input.enrolledDisciplines ? new Set(input.enrolledDisciplines) : null;
  const specializations: SpecializationPower[] = [];
  for (const discipline of DISCIPLINES) {
    const attrs = discipline.attributes.map((def) => ({ def, result: byKey.get(def.key) }));
    const hasEvidence = attrs.some((a) => a.result && (mode === 'peak' ? a.result.peak !== null : a.result.current !== null));
    if (enrolled ? !enrolled.has(discipline.key) : !hasEvidence) continue;

    const terms: PowerTerm[] = attrs.map(({ def, result }) => ({
      key: def.key,
      label: def.name,
      value: round(result ? valueOf(result, mode) : PRIOR_SCORE, 2),
      weight: def.weight,
      contribution: 0,
      note: !result || result.current === null ? 'Not assessed' : `${result.confidenceLevel} confidence`,
    })).map(exclude);
    const index = powerMean(terms, P.specializationExponent);
    const num = terms.reduce((s, t) => s + t.weight * t.value ** P.specializationExponent, 0);
    for (const t of terms) t.contribution = num > 0 ? round(((t.weight * t.value ** P.specializationExponent) / num) * index, 2) : 0;

    const counted = attrs.filter((a) => !na.has(a.def.key));
    const totalWeight = counted.reduce((s, a) => s + a.def.weight, 0);
    const confidence = totalWeight > 0 ? counted.reduce((s, a) => s + a.def.weight * (a.result?.confidence ?? 0), 0) / totalWeight : 0;
    specializations.push({
      disciplineKey: discipline.key,
      name: discipline.name,
      power: Math.round(index * P.scale.specialization),
      index: round(index, 2),
      confidence: round(confidence, 3),
      confidenceLevel: confidenceLevel(confidence, hasEvidence),
      terms,
    });
  }
  specializations.sort((a, b) => b.index - a.index);

  // Best discipline in full; further ones add only their excess over the prior.
  const specializationTerms: PowerTerm[] = [];
  let specializationIndex = PRIOR_SCORE;
  if (specializations.length > 0) {
    specializationIndex = 0;
    specializations.slice(0, P.specializationRankShare.length).forEach((s, i) => {
      const share = P.specializationRankShare[i]!;
      const contribution = i === 0 ? s.index : share * Math.max(0, s.index - PRIOR_SCORE);
      specializationIndex += contribution;
      specializationTerms.push({
        key: s.disciplineKey,
        label: s.name,
        value: s.index,
        weight: share,
        contribution: round(contribution, 2),
        note: i === 0 ? 'Main discipline — counted in full' : `Secondary discipline — ${share * 100}% of its margin over the prior`,
      });
    });
    specializationIndex = clamp(specializationIndex, 0, 100);
  } else {
    specializationTerms.push({ key: 'none', label: 'No discipline assessed', value: PRIOR_SCORE, weight: 1, contribution: PRIOR_SCORE, note: 'Counted at the neutral prior' });
  }

  // ── Lifestyle ──
  const lifestyleTerms: PowerTerm[] = (input.lifestyleAttributes ?? []).map((a) => ({
    key: a.key,
    label: a.name,
    value: a.effective,
    weight: 1,
    contribution: a.effective,
    note: a.current === null ? 'No recent logs' : `${a.confidenceLevel} confidence`,
  }));

  // ── Overall ──
  const w = P.overallWeights;
  const overallIndex = w.physical * physicalIndex + w.specialization * specializationIndex + w.lifestyle * input.lifestyleIndex;
  const overallTerms: PowerTerm[] = [
    { key: 'physical', label: 'Physical', value: round(physicalIndex, 2), weight: w.physical, contribution: round(w.physical * physicalIndex, 2) },
    { key: 'specialization', label: 'Specialization', value: round(specializationIndex, 2), weight: w.specialization, contribution: round(w.specialization * specializationIndex, 2) },
    { key: 'lifestyle', label: 'Lifestyle', value: round(input.lifestyleIndex, 2), weight: w.lifestyle, contribution: round(w.lifestyle * input.lifestyleIndex, 2) },
  ];

  // Confidence of the rating = quality of the evidence behind the parts that
  // were actually assessed, weighted like the rating itself.
  const has = (a: AttributeResult) => (mode === 'peak' ? a.peak !== null : a.current !== null);
  const meanConfidence = (list: readonly AttributeResult[]): number | null => {
    const assessed = list.filter(has);
    return assessed.length > 0 ? assessed.reduce((s, a) => s + a.confidence, 0) / assessed.length : null;
  };
  const coreResults = CORE_ATTRIBUTES.map((def) => byKey.get(def.key)).filter((a): a is AttributeResult => !!a);
  const top = specializations[0];
  const components: { weight: number; value: number | null }[] = [
    { weight: w.physical, value: meanConfidence(coreResults) },
    { weight: w.specialization, value: top ? meanConfidence(input.attributes.filter((a) => a.disciplineKey === top.disciplineKey)) : null },
    { weight: w.lifestyle, value: meanConfidence(input.lifestyleAttributes ?? []) },
  ];
  const present = components.filter((c): c is { weight: number; value: number } => c.value !== null);
  let confidence = present.length > 0 ? present.reduce((s, c) => s + c.weight * c.value, 0) / present.reduce((s, c) => s + c.weight, 0) : 0;
  // Breadth floor: too few assessed core attributes keeps the rating provisional.
  if (coreResults.filter(has).length < P.minCoreAttributesForRanking) confidence = Math.min(confidence, 0.49);
  const anyEvidence = input.attributes.some((a) => a.current !== null);

  return {
    formulaVersion: POWER_FORMULA_VERSION,
    overall: Math.round(overallIndex * P.scale.overall),
    physical: Math.round(physicalIndex * P.scale.physical),
    specializations,
    physicalIndex: round(physicalIndex, 2),
    specializationIndex: round(specializationIndex, 2),
    lifestyleIndex: round(input.lifestyleIndex, 2),
    confidence: round(confidence, 3),
    confidenceLevel: confidenceLevel(confidence, anyEvidence),
    breakdown: { physical: physicalTerms, specialization: specializationTerms, lifestyle: lifestyleTerms, overall: overallTerms },
  };
}
