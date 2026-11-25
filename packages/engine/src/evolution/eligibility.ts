import { CLASSES } from '../config/classes.js';
import { getRace, RACES, REATTUNE_COOLDOWN_DAYS, type RaceDef } from '../config/races.js';
import { RANKS } from '../config/ranks.js';
import type { AttributeResult, ClassAffinity, EvolutionOption, EvolutionPathStep, RequirementCheck } from '../types.js';
import { DAY_MS, round, toMs } from '../util/math.js';
import { editionCopy } from '../edition/index.js';

export interface EvolutionFacts {
  level: number;
  rankIndex: number;
  /** Core attributes (peak values are used). */
  coreAttributes: readonly AttributeResult[];
  bestSpecializationPower: number;
  maxDisciplineMasteryHours: number;
  lifestyleIndex: number;
  /** Not-applicable attributes (A14). */
  notApplicable?: readonly string[];
}

export function checkEvolution(race: RaceDef, facts: EvolutionFacts): RequirementCheck[] {
  const r = race.requirements;
  const checks: RequirementCheck[] = [];
  const na = new Set(facts.notApplicable ?? []);
  const applicable = facts.coreAttributes.filter((a) => !na.has(a.key));
  const peakOf = (key: string) => facts.coreAttributes.find((a) => a.key === key)?.peak ?? 0;
  // A14: a required attribute that does not apply is replaced by the athlete's best applicable one.
  const bestApplicable = applicable.reduce<AttributeResult | null>((best, a) => ((a.peak ?? 0) > (best?.peak ?? -1) ? a : best), null);

  if (r.minLevel) checks.push({ key: 'level', label: 'Level', met: facts.level >= r.minLevel, current: facts.level, required: r.minLevel });
  if (r.minRankKey) {
    const requiredIndex = RANKS.findIndex((x) => x.key === r.minRankKey);
    checks.push({
      key: 'rank',
      label: 'Rank',
      met: facts.rankIndex >= requiredIndex,
      current: RANKS[facts.rankIndex]?.name ?? 'Dormant',
      required: RANKS[requiredIndex]?.name ?? r.minRankKey,
    });
  }
  for (const a of r.attributes ?? []) {
    if (na.has(a.key) && bestApplicable) {
      const v = bestApplicable.peak ?? 0;
      checks.push({ key: `attribute:${a.key}`, label: `${bestApplicable.name} (peak, in place of ${a.key})`, met: v >= a.minScore, current: round(v, 0), required: a.minScore });
      continue;
    }
    const name = facts.coreAttributes.find((x) => x.key === a.key)?.name ?? a.key;
    checks.push({ key: `attribute:${a.key}`, label: `${name} (peak)`, met: peakOf(a.key) >= a.minScore, current: round(peakOf(a.key), 0), required: a.minScore });
  }
  if (r.anyCoreAttributes) {
    const have = applicable.filter((a) => (a.peak ?? 0) >= r.anyCoreAttributes!.minScore).length;
    const required = Math.min(r.anyCoreAttributes.count, applicable.length);
    checks.push({
      key: 'core_attributes',
      label: `Core attributes at ${r.anyCoreAttributes.minScore}+`,
      met: have >= required,
      current: have,
      required,
    });
  }
  if (r.minSpecializationPower) {
    checks.push({ key: 'specialization_power', label: 'Specialization power', met: facts.bestSpecializationPower >= r.minSpecializationPower, current: facts.bestSpecializationPower, required: r.minSpecializationPower });
  }
  if (r.minDisciplineMasteryHours) {
    checks.push({ key: 'mastery', label: 'Mastery hours in one discipline', met: facts.maxDisciplineMasteryHours >= r.minDisciplineMasteryHours, current: round(facts.maxDisciplineMasteryHours, 0), required: r.minDisciplineMasteryHours });
  }
  if (r.minLifestyleIndex) {
    checks.push({ key: 'lifestyle', label: 'Lifestyle index', met: facts.lifestyleIndex >= r.minLifestyleIndex, current: round(facts.lifestyleIndex, 0), required: r.minLifestyleIndex });
  }
  return checks;
}

/**
 * Forms reachable from the current race: the next stage along the tree, and
 * (for Attuned forms) the sibling forms, which can be re-attuned to.
 */
export function evolutionOptions(currentRaceKey: string, facts: EvolutionFacts): EvolutionOption[] {
  const current = getRace(currentRaceKey) ?? RACES[0]!;
  return RACES.filter((race) => {
    if (race.key === current.key) return false;
    if (race.from.includes(current.key)) return true;
    return race.stage === current.stage && current.stage === 2; // re-attunement
  }).map((race) => {
    const requirements = checkEvolution(race, facts);
    return { raceKey: race.key, name: race.name, stage: race.stage, eligible: requirements.every((c) => c.met), requirements };
  });
}

/**
 * The whole path: every profile after the starting one, each with its
 * requirements checked, so an athlete can see what any profile takes long
 * before it is the next step. `eligible` only matters when `reachable`.
 */
export function evolutionPath(currentRaceKey: string, facts: EvolutionFacts): EvolutionPathStep[] {
  const reachable = new Map(evolutionOptions(currentRaceKey, facts).map((o) => [o.raceKey, o]));
  return RACES.filter((race) => race.stage > 0).map((race) => {
    const option = reachable.get(race.key);
    if (option) return { ...option, reachable: true };
    const requirements = checkEvolution(race, facts);
    return { raceKey: race.key, name: race.name, stage: race.stage, eligible: requirements.every((c) => c.met), requirements, reachable: false };
  });
}

export interface EvolveDecision {
  allowed: boolean;
  reason?: string;
  reattunement: boolean;
}

/** Final gate used by the API before applying an evolution. */
export function canEvolve(
  currentRaceKey: string,
  targetRaceKey: string,
  facts: EvolutionFacts,
  lastEvolvedAt: string | null,
  now: string,
): EvolveDecision {
  const option = evolutionOptions(currentRaceKey, facts).find((o) => o.raceKey === targetRaceKey);
  const current = getRace(currentRaceKey);
  const target = getRace(targetRaceKey);
  if (!option || !current || !target) return { allowed: false, reason: editionCopy().formUnreachable, reattunement: false };
  const reattunement = target.stage === current.stage;
  if (!option.eligible) {
    const missing = option.requirements.filter((r) => !r.met).map((r) => r.label);
    return { allowed: false, reason: `Requirements not met: ${missing.join(', ')}.`, reattunement };
  }
  if (reattunement && lastEvolvedAt) {
    const days = (toMs(now) - toMs(lastEvolvedAt)) / DAY_MS;
    if (days < REATTUNE_COOLDOWN_DAYS) {
      return { allowed: false, reason: editionCopy().reattuneCooldown(Math.ceil(REATTUNE_COOLDOWN_DAYS - days)), reattunement };
    }
  }
  return { allowed: true, reattunement };
}

/**
 * Class affinities from the measured attribute profile.
 * A class unlocks only when enough of its drivers have actually been assessed.
 */
export function classAffinities(attributes: readonly AttributeResult[], notApplicable: readonly string[] = []): ClassAffinity[] {
  const byKey = new Map(attributes.map((a) => [a.key, a]));
  const na = new Set(notApplicable);
  return CLASSES.map((c) => {
    // A14: drivers that do not apply are left out and the rest re-weighted.
    const drivers = Object.entries(c.drivers).filter(([attributeKey]) => !na.has(attributeKey)).map(([attributeKey, weight]) => ({
      attributeKey,
      weight,
      value: byKey.get(attributeKey)?.effective ?? 0,
      assessed: (byKey.get(attributeKey)?.current ?? null) !== null,
    }));
    const totalWeight = drivers.reduce((s, d) => s + d.weight, 0);
    const affinity = totalWeight > 0 ? drivers.reduce((s, d) => s + d.weight * d.value, 0) / totalWeight : 0;
    const assessed = drivers.filter((d) => d.assessed).length;
    // A14 again: a class never asks for more assessed drivers than still apply.
    const minAssessed = Math.min(c.minAssessed, drivers.length);
    const missingRequired = (c.requires ?? []).filter((k) => !na.has(k) && !drivers.some((d) => d.attributeKey === k && d.assessed));
    return {
      classKey: c.key,
      name: c.name,
      affinity: round(affinity, 1),
      unlocked: drivers.length > 0 && affinity >= c.unlockAffinity && assessed >= minAssessed && missingRequired.length === 0,
      drivers: drivers.map(({ attributeKey, value, weight, assessed: tested }) => ({ attributeKey, value: round(value, 1), weight, assessed: tested })),
      requirement: { unlockAffinity: c.unlockAffinity, minAssessed, assessed, missingRequired },
    };
  }).sort((a, b) => b.affinity - a.affinity);
}
