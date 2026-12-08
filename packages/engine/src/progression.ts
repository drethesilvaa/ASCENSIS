import { computeAttribute } from './attributes/compute.js';
import { validNotApplicable } from './config/adaptive.js';
import { freezeEvidence } from './pause/pause.js';
import { computeMastery, computeRediscovery } from './attributes/mastery.js';
import { CORE_ATTRIBUTES } from './config/attributes.js';
import { DISCIPLINES, getDiscipline } from './config/disciplines.js';
import { masteryTier } from './config/attributes.js';
import { classAffinities, evolutionOptions, evolutionPath } from './evolution/eligibility.js';
import { computeMind } from './games/mind.js';
import { computeLifestyle } from './lifestyle/compute.js';
import { estimatePotential } from './potential/estimate.js';
import { computePower } from './power/compute.js';
import { evaluateRank } from './ranks/eligibility.js';
import { reassessmentPrompts } from './reassessment/triggers.js';
import type { ProgressionInput, ProgressionResult } from './types.js';
import { ENGINE_VERSION } from './version.js';
import { levelFromXp } from './xp/compute.js';

/**
 * The single entry point for "what is this athlete's character right now?".
 *
 * Pure and deterministic: the same input always yields the same result, and
 * the result depends only on the evidence and activities that currently
 * exist. That is what makes edits and deletions safe, the caller removes
 * the record and runs this again; there is no incremental state to repair.
 */
export function computeProgression(input: ProgressionInput): ProgressionResult {
  const mastery = computeMastery(input.activities);
  // Practising a discipline enrols the athlete in it, declared or not.
  const enrolled = [...new Set([...input.disciplines.map((d) => d.key), ...Object.keys(mastery.byDiscipline)])];

  // ── attributes ──
  // Paused time does not age evidence (A10); dates shown are mapped back to the real ones.
  const frozen = freezeEvidence(input.evidence, input.now, input.pauses);
  const real = <T extends { lastEvidenceAt: string | null; peakAt?: string | null }>(a: T): T =>
    frozen.realDate.size === 0
      ? a
      : { ...a, lastEvidenceAt: a.lastEvidenceAt ? (frozen.realDate.get(a.lastEvidenceAt) ?? a.lastEvidenceAt) : null, ...(a.peakAt ? { peakAt: frozen.realDate.get(a.peakAt) ?? a.peakAt } : {}) };
  const core = CORE_ATTRIBUTES.map((def) => real(computeAttribute(def, frozen.evidence, input.now, mastery.byAttribute[def.key] ?? 0)));
  const specialization = DISCIPLINES.flatMap((d) =>
    d.attributes.map((def) => real(computeAttribute(def, frozen.evidence, input.now, mastery.byDiscipline[d.key]?.hours ?? 0))),
  );
  const lifestyle = computeLifestyle(input.activities, input.today, input.profile, input.now, input.protectedDates);
  // Mind is reported beside the others. It can unlock a mind class, but never reaches power, rank or evolution.
  const mind = computeMind(input.gameResults ?? [], input.today, input.now);
  const attributes = [...core, ...specialization, ...lifestyle.attributes, ...mind];

  // ── power: current (competitive) and peak (rank) ──
  const notApplicable = validNotApplicable(input.notApplicable);
  const applicableCore = core.filter((a) => !notApplicable.includes(a.key));
  const powerInput = {
    attributes: [...core, ...specialization],
    lifestyleIndex: lifestyle.index,
    lifestyleAttributes: lifestyle.attributes,
    enrolledDisciplines: enrolled,
    notApplicable,
  };
  const power = computePower(powerInput, 'current');
  const peakPower = computePower(powerInput, 'peak');

  // ── level, rank ──
  const level = levelFromXp(input.totalXp);
  const bestPeakSpecialization = peakPower.specializations[0]?.power ?? 0;
  const rank = evaluateRank({
    rankPower: peakPower.overall,
    level: level.level,
    coreAttributes: applicableCore,
    bestSpecializationPower: bestPeakSpecialization,
    evidence: input.evidence,
    milestones: input.milestones,
  });

  // ── mastery, rediscovery ──
  const rediscovery = computeRediscovery(mastery, input.disciplines, input.today);
  const disciplineKeys = new Set([...Object.keys(mastery.byDiscipline), ...enrolled]);
  const disciplineMastery = [...disciplineKeys]
    .map((key) => {
      const d = mastery.byDiscipline[key];
      return {
        disciplineKey: key,
        name: getDiscipline(key)?.name ?? key,
        hours: d?.hours ?? 0,
        tier: masteryTier(d?.hours ?? 0),
        lastActivityAt: d?.lastActivityAt ?? null,
      };
    })
    .sort((a, b) => b.hours - a.hours);
  const maxDisciplineMasteryHours = disciplineMastery[0]?.hours ?? 0;

  // ── potential ──
  const potential = estimatePotential({
    power,
    coreAttributes: applicableCore,
    disciplineValue: lifestyle.attributes.find((a) => a.key === 'discipline')?.current ?? null,
    totalMasteryHours: disciplineMastery.reduce((s, d) => s + d.hours, 0),
    powerHistory: input.powerHistory ?? [],
    now: input.now,
  });

  // ── classes, evolutions ──
  const classes = classAffinities(attributes, notApplicable);
  const evolutionFacts = {
    level: level.level,
    rankIndex: rank.rankIndex,
    coreAttributes: core,
    bestSpecializationPower: bestPeakSpecialization,
    maxDisciplineMasteryHours,
    lifestyleIndex: lifestyle.index,
    notApplicable,
  };
  const evolutions = evolutionOptions(input.currentRaceKey ?? 'human', evolutionFacts);
  const pathSteps = evolutionPath(input.currentRaceKey ?? 'human', evolutionFacts);

  // ── reassessment ── (never for attributes that do not apply)
  const allPrompts = reassessmentPrompts({
    attributes: [...core, ...specialization, ...lifestyle.attributes],
    activities: input.activities,
    rediscovery,
    enrolledDisciplines: enrolled,
    requested: input.requestedReassessments,
    today: input.today,
  });
  const reassessments = allPrompts.filter((p) => !notApplicable.includes(p.attributeKey));

  return {
    engineVersion: ENGINE_VERSION,
    evaluatedAt: input.now,
    level,
    attributes,
    power,
    rank,
    potential,
    classes,
    evolutions,
    evolutionPath: pathSteps,
    reassessments,
    rediscovery,
    disciplineMastery,
  };
}
