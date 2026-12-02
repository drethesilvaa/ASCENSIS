import { attributesForAssessment, dueRetests, NO_EQUIPMENT, POTENTIAL_CONFIG, starterTestFor, testLogistics } from '@ascensis/engine';
import { useAssessmentCatalog, useOverview } from '@/api/hooks';
import { useEffect } from 'react';
import { useTrainingPreferences } from '@/api/training';
import { track } from '@/services/monitoring';
import type { TestSurface } from './testLinks';

/**
 * Every way into a test, and where the athlete came from.
 *
 * Links into /assessments go through these helpers so each one carries a
 * `from` surface. The test screen reads it for the opened / recorded /
 * abandoned events, which is how the funnel in
 * docs/ASSESSMENT_ENGAGEMENT_AUDIT.md §4 is measured.
 */

export { baselineHref, catalogueHref, confirmHref, isProvisional, surfaceOf, testHref, type TestSurface } from './testLinks';

/** The test an "Unlock" for this attribute should open, for this athlete (adaptive, not applicable). */
export function useStarterTest(attributeKey: string | null | undefined): string | null {
  const prefs = useTrainingPreferences();
  if (!attributeKey) return null;
  return starterTestFor(attributeKey, { adaptive: prefs.data?.adaptiveAthlete ?? false, notApplicable: prefs.data?.notApplicableAttributes ?? [] });
}

export interface NextUnlock {
  attributeKey: string;
  attributeName: string;
  typeKey: string;
  minutes: number;
  /** Core attributes not measured yet, this one included. */
  untested: number;
}

/**
 * The best next test for this athlete: the first unmeasured core attribute
 * whose starter test needs no equipment, else the first with any starter test.
 * Null when every applicable core attribute has a value.
 */
export function useNextUnlock(): NextUnlock | null {
  const overview = useOverview().data;
  const prefs = useTrainingPreferences().data;
  if (!overview) return null;
  const options = { adaptive: prefs?.adaptiveAthlete ?? false, notApplicable: prefs?.notApplicableAttributes ?? [] };
  const candidates = overview.attributes
    .filter((a) => a.layer === 'core' && a.current === null)
    .map((a) => ({ a, typeKey: starterTestFor(a.key, options) }))
    .filter((c): c is { a: (typeof c)['a']; typeKey: string } => !!c.typeKey);
  const pick = candidates.find((c) => NO_EQUIPMENT.has(testLogistics(c.typeKey)?.equipment ?? 'gym')) ?? candidates[0];
  if (!pick) return null;
  return { attributeKey: pick.a.key, attributeName: pick.a.name, typeKey: pick.typeKey, minutes: testLogistics(pick.typeKey)?.minutes ?? 2, untested: candidates.length };
}

/**
 * Core attributes with a standardized result on record, or null until known.
 * Older API builds do not say which results are standardized: measured core
 * attributes stand in.
 */
export function useStandardizedCore(): number | null {
  const catalog = useAssessmentCatalog().data;
  const overview = useOverview().data;
  if (!catalog) return null;
  if (catalog.types.some((x) => x.standardizedOnRecord !== undefined)) {
    const keys = new Set(catalog.types.filter((x) => x.standardizedOnRecord).flatMap((x) => attributesForAssessment(x.key).filter((a) => a.layer === 'core').map((a) => a.key)));
    return keys.size;
  }
  return overview ? overview.attributes.filter((a) => a.layer === 'core' && a.current !== null).length : null;
}

/** The baseline is worth offering until this many core attributes have standardized evidence. */
export const BASELINE_UNTIL = POTENTIAL_CONFIG.minAssessedForBand;

/**
 * Where "take a test" should go (R6): 'baseline' while fewer than 3 core
 * attributes have standardized results, else the most overdue test the
 * athlete has taken, else null (the catalogue).
 */
export function useTestTarget(): string | null {
  const catalog = useAssessmentCatalog().data;
  const overview = useOverview().data;
  const standardized = useStandardizedCore();
  if (standardized !== null && standardized < BASELINE_UNTIL) return 'baseline';
  if (!catalog || !overview) return null;
  const taken = catalog.types.flatMap((x) => (x.latest && !x.latest.activityId && !x.latest.milestoneId ? [{ typeKey: x.key, localDate: x.latest.measuredAt.slice(0, 10), source: x.latest.source }] : []));
  return dueRetests(taken, overview.today)[0]?.typeKey ?? null;
}

// ───────────────────────── Prompt events ─────────────────────────

/** Prompts already reported this app session, so a re-render or a revisit does not count twice. */
const seen = new Set<string>();

/**
 * Report that a prompt to take a test was shown (once per surface and
 * attribute per app session). Pass `enabled = false` while the prompt is not
 * rendered.
 */
export function usePromptSeen(surface: TestSurface, attribute?: string | null, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const id = `${surface}:${attribute ?? ''}`;
    if (seen.has(id)) return;
    seen.add(id);
    track('assessment_prompt_seen', attribute ? { surface, attribute } : { surface });
  }, [surface, attribute, enabled]);
}

/** Renders nothing; reports the prompt it sits next to. For prompts drawn inside render callbacks, where hooks cannot run. */
export function PromptSeen({ surface, attribute }: { surface: TestSurface; attribute?: string | null }) {
  usePromptSeen(surface, attribute);
  return null;
}

/** Report a tap on a prompt. `target`: a single test, the catalogue, or the baseline flow. */
export function trackPromptTap(surface: TestSurface, target: 'test' | 'catalogue' | 'baseline', attribute?: string | null) {
  track('assessment_prompt_tapped', attribute ? { surface, target, attribute } : { surface, target });
}

/** For tests. */
export function resetPromptsSeen() {
  seen.clear();
}
