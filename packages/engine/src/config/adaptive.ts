/**
 * Adaptive-athlete model (A14, report F13 / D11).
 *
 * An athlete can mark attributes as not applicable — a wheelchair user and
 * running speed, an amputee and a particular lift. Those attributes are left
 * out of power, rank and evolution requirements and class affinities instead
 * of being counted at the neutral prior or as zero, and are never prompted
 * for retests. At least `MIN_APPLICABLE_CORE` core attributes always remain,
 * so the game still measures something.
 */
import { CORE_ATTRIBUTES, type AttributeDef } from './attributes.js';
import { SPECIALIZATION_ATTRIBUTES } from './disciplines.js';

export const MIN_APPLICABLE_CORE = 3;
/** Lifestyle attributes are about habits, not bodies; they cannot be marked not applicable. */
const MARKABLE: ReadonlySet<string> = new Set([...CORE_ATTRIBUTES, ...SPECIALIZATION_ATTRIBUTES].map((a: AttributeDef) => a.key));
const CORE: ReadonlySet<string> = new Set(CORE_ATTRIBUTES.map((a) => a.key));

/** Keys that can be marked not applicable. */
export const NOT_APPLICABLE_CHOICES: readonly string[] = [...MARKABLE];

/** Drop unknown keys and keep at least `MIN_APPLICABLE_CORE` core attributes counted. */
export function validNotApplicable(keys: readonly string[] | null | undefined): string[] {
  const unique = [...new Set(keys ?? [])].filter((k) => MARKABLE.has(k));
  const core = unique.filter((k) => CORE.has(k));
  const maxCore = CORE.size - MIN_APPLICABLE_CORE;
  const keptCore = new Set(core.slice(0, maxCore));
  return unique.filter((k) => !CORE.has(k) || keptCore.has(k));
}

/** Problems with a requested list, for the API to reject rather than silently trim. */
export function notApplicableIssues(keys: readonly string[]): string[] {
  const issues: string[] = [];
  const unknown = keys.filter((k) => !MARKABLE.has(k));
  if (unknown.length) issues.push(`Unknown or unmarkable attribute: ${unknown.join(', ')}.`);
  const core = new Set(keys.filter((k) => CORE.has(k)));
  if (core.size > CORE.size - MIN_APPLICABLE_CORE) issues.push(`At least ${MIN_APPLICABLE_CORE} core attributes must stay counted.`);
  return issues;
}

/** Seated / adaptive alternatives to standing tests (shown first for adaptive athletes). */
export const ADAPTIVE_ASSESSMENTS: ReadonlySet<string> = new Set(['push_6min', 'arm_crank_6min', 'wheelchair_sprint_20m', 'seated_med_ball_throw', 'back_scratch', 'seated_balance_reach']);
/** Adaptive sports (shown first in pickers for adaptive athletes). */
export const ADAPTIVE_ACTIVITY_TYPES: readonly string[] = ['wheelchair_racing', 'handcycling', 'wheelchair_basketball', 'wheelchair_rugby', 'sitting_volleyball', 'boccia', 'para_swimming', 'seated_strength'];
