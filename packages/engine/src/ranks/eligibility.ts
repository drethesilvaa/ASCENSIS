import { getAssessmentType } from '../config/assessments.js';
import { RANKS, type RankDef } from '../config/ranks.js';
import type { AttributeResult, Evidence, MilestoneRecord, RankEvaluation, RequirementCheck } from '../types.js';

export interface RankInput {
  /** Overall power computed from peak attributes (0–10 000). */
  rankPower: number;
  level: number;
  coreAttributes: readonly AttributeResult[];
  /** Best peak-based specialization power (0–1000). */
  bestSpecializationPower: number;
  evidence: readonly Evidence[];
  milestones: readonly MilestoneRecord[];
}

export interface RankFacts {
  rankPower: number;
  level: number;
  corePeaks: number[];
  standardizedAssessments: number;
  verifiedResults: number;
  bestSpecializationPower: number;
}

export function rankFacts(input: RankInput): RankFacts {
  const validated = input.evidence.filter((e) => e.validationStatus === 'accepted' || e.validationStatus === 'verified');
  const standardizedTypes = new Set(
    validated
      .filter((e) => (e.source === 'standardized_test' || e.source === 'verified_competition') && getAssessmentType(e.assessmentType)?.standardized)
      .map((e) => e.assessmentType),
  );
  const verifiedEvidence = validated.filter((e) => e.source === 'verified_competition' || e.validationStatus === 'verified').length;
  const verifiedMilestones = input.milestones.filter((m) => m.verification === 'verified').length;
  return {
    rankPower: input.rankPower,
    level: input.level,
    // Not-applicable attributes (A14) are already filtered out by the caller.
    corePeaks: input.coreAttributes.map((a) => a.peak ?? 0),
    standardizedAssessments: standardizedTypes.size,
    verifiedResults: verifiedEvidence + verifiedMilestones,
    bestSpecializationPower: input.bestSpecializationPower,
  };
}

export function checkRank(rank: RankDef, facts: RankFacts): RequirementCheck[] {
  const r = rank.requirements;
  const checks: RequirementCheck[] = [
    { key: 'rank_power', label: 'Rank power', met: facts.rankPower >= r.minRankPower, current: facts.rankPower, required: r.minRankPower },
    { key: 'level', label: 'Level', met: facts.level >= r.minLevel, current: facts.level, required: r.minLevel },
  ];
  if (r.coreAttributes) {
    const have = facts.corePeaks.filter((p) => p >= r.coreAttributes!.minScore).length;
    const required = Math.min(r.coreAttributes.count, facts.corePeaks.length);
    checks.push({
      key: 'core_attributes',
      label: `Core attributes at ${r.coreAttributes.minScore}+`,
      met: have >= required,
      current: have,
      required,
    });
  }
  if (r.standardizedAssessments) {
    checks.push({
      key: 'standardized_assessments',
      label: 'Standardized tests on record',
      met: facts.standardizedAssessments >= r.standardizedAssessments,
      current: facts.standardizedAssessments,
      required: r.standardizedAssessments,
    });
  }
  if (r.minSpecializationPower) {
    checks.push({
      key: 'specialization_power',
      label: 'Specialization power',
      met: facts.bestSpecializationPower >= r.minSpecializationPower,
      current: facts.bestSpecializationPower,
      required: r.minSpecializationPower,
    });
  }
  if (r.verifiedResults) {
    checks.push({
      key: 'verified_results',
      label: 'Verified results',
      met: facts.verifiedResults >= r.verifiedResults,
      current: facts.verifiedResults,
      required: r.verifiedResults,
    });
  }
  return checks;
}

/**
 * Highest rank whose requirements — and those of every rank below it — are
 * all met. XP alone only ever satisfies the level requirement.
 */
export function evaluateRank(input: RankInput): RankEvaluation {
  const facts = rankFacts(input);
  let index = 0;
  for (let i = 1; i < RANKS.length; i++) {
    if (checkRank(RANKS[i]!, facts).every((c) => c.met)) index = i;
    else break;
  }
  const current = RANKS[index]!;
  const nextDef = RANKS[index + 1];
  let next: RankEvaluation['next'] = null;
  if (nextDef) {
    const requirements = checkRank(nextDef, facts);
    next = {
      rankKey: nextDef.key,
      name: nextDef.name,
      requirements,
      progress: requirements.filter((c) => c.met).length / requirements.length,
    };
  }
  return { rankKey: current.key, rankIndex: index, rankPower: facts.rankPower, next };
}
