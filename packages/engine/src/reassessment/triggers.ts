import { getActivityType } from '../config/activities.js';
import { assessmentTypesForIndicator } from '../config/assessments.js';
import type { ActivityRecord, AttributeResult, ReassessmentPrompt, RediscoveryState } from '../types.js';
import { addDays } from '../util/math.js';

export const REASSESSMENT_CONFIG = {
  /** Recent period compared against the prior period, in days. */
  recentDays: 28,
  priorDays: 56,
  /** Sessions required in each period before a shift is called. */
  minSessions: 3,
  /** Total-variation distance between discipline mixes that counts as a shift. */
  shiftThreshold: 0.4,
} as const;

/** Share of training minutes per discipline inside [start, end]. */
function disciplineMix(activities: readonly ActivityRecord[], start: string, end: string): { mix: Map<string, number>; sessions: number } {
  const minutes = new Map<string, number>();
  let sessions = 0;
  for (const a of activities) {
    if (a.validationStatus !== 'accepted' || a.localDate < start || a.localDate > end) continue;
    const type = getActivityType(a.typeKey);
    if (!type?.isTraining || !type.disciplineKey) continue;
    sessions++;
    minutes.set(type.disciplineKey, (minutes.get(type.disciplineKey) ?? 0) + Math.max(a.durationSec / 60, 20));
  }
  const total = [...minutes.values()].reduce((s, v) => s + v, 0);
  const mix = new Map<string, number>();
  for (const [k, v] of minutes) mix.set(k, total > 0 ? v / total : 0);
  return { mix, sessions };
}

/** 0–1: how different the recent training mix is from the one before it. */
export function disciplineShift(activities: readonly ActivityRecord[], today: string): number {
  const C = REASSESSMENT_CONFIG;
  const recent = disciplineMix(activities, addDays(today, -(C.recentDays - 1)), today);
  const prior = disciplineMix(activities, addDays(today, -(C.recentDays + C.priorDays - 1)), addDays(today, -C.recentDays));
  if (recent.sessions < C.minSessions || prior.sessions < C.minSessions) return 0;
  const keys = new Set([...recent.mix.keys(), ...prior.mix.keys()]);
  let distance = 0;
  for (const k of keys) distance += Math.abs((recent.mix.get(k) ?? 0) - (prior.mix.get(k) ?? 0));
  return distance / 2;
}

function suggestions(attribute: AttributeResult): string[] {
  const types = attribute.indicators.flatMap((i) => assessmentTypesForIndicator(i.key));
  const unique = [...new Map(types.map((t) => [t.key, t])).values()];
  // Standardized protocols first: reassessment should rest on the best available test.
  return unique
    .sort((a, b) => Number(b.standardized) - Number(a.standardized))
    .slice(0, 4)
    .map((t) => t.key);
}

export interface ReassessmentInput {
  attributes: readonly AttributeResult[];
  activities: readonly ActivityRecord[];
  rediscovery: readonly RediscoveryState[];
  enrolledDisciplines: readonly string[];
  requested?: readonly string[];
  today: string;
}

/**
 * Decide which attributes should be re-tested, and why.
 *
 * Nothing here changes a score. A prompt is an invitation: the attribute
 * keeps its last known value (with lower confidence) until new evidence
 * arrives.
 */
export function reassessmentPrompts(input: ReassessmentInput): ReassessmentPrompt[] {
  const prompts = new Map<string, ReassessmentPrompt>();
  const add = (p: ReassessmentPrompt) => {
    const existing = prompts.get(p.attributeKey);
    if (!existing || p.priority < existing.priority) prompts.set(p.attributeKey, p);
  };
  const enrolled = new Set(input.enrolledDisciplines);
  const shift = disciplineShift(input.activities, input.today);
  const returning = new Set(input.rediscovery.filter((r) => r.active).map((r) => r.disciplineKey));

  for (const a of input.attributes) {
    if (a.layer === 'lifestyle') continue;
    if (a.layer === 'specialization' && !enrolled.has(a.disciplineKey ?? '')) continue;
    const suggested = suggestions(a);
    if (suggested.length === 0) continue;

    if (input.requested?.includes(a.key)) {
      add({ attributeKey: a.key, reason: 'user_requested', priority: 0, suggestedAssessments: suggested, message: `You asked to reassess ${a.name}.` });
    }
    if (a.indicators.some((i) => i.conflicting)) {
      add({ attributeKey: a.key, reason: 'conflicting_evidence', priority: 1, suggestedAssessments: suggested, message: `Recent ${a.name} results disagree with each other. One clean retest will settle it.` });
    }
    if (a.layer === 'specialization' && a.disciplineKey && returning.has(a.disciplineKey)) {
      add({ attributeKey: a.key, reason: 'returning_discipline', priority: 1, suggestedAssessments: suggested, message: `Welcome back. Your history in ${a.name} is kept — a fresh result shows where you stand today.` });
    }
    if (a.current !== null && a.needsReassessment) {
      add({ attributeKey: a.key, reason: 'stale_evidence', priority: 2, suggestedAssessments: suggested, message: `Your last ${a.name} result is more than four months old. The value is kept; retest when you are ready.` });
    }
    if (shift >= REASSESSMENT_CONFIG.shiftThreshold && a.layer === 'core' && a.current !== null && a.freshness !== 'fresh') {
      add({ attributeKey: a.key, reason: 'discipline_shift', priority: 2, suggestedAssessments: suggested, message: `Your training has changed a lot lately. A new ${a.name} result will keep your character true to who you are now.` });
    }
    if (a.current === null) {
      add({ attributeKey: a.key, reason: 'never_assessed', priority: 3, suggestedAssessments: suggested, message: `${a.name} has not been assessed yet.` });
    }
  }
  return [...prompts.values()].sort((x, y) => x.priority - y.priority || x.attributeKey.localeCompare(y.attributeKey));
}
