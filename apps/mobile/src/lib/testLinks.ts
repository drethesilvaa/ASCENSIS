import { getAssessmentType } from '@ascensis/engine';
import type { Href } from 'expo-router';

/**
 * Links into assessments, with the surface they came from. Pure (no app
 * imports) so it can be unit-tested; lib/assessmentLinks re-exports it with
 * the analytics helpers.
 */

/** Where a link into assessments lives. Enum-like on purpose: it is sent to analytics. */
export type TestSurface =
  | 'home_card'
  | 'home_rank'
  | 'profile_ring'
  | 'profile_potential'
  | 'profile_journey'
  | 'attribute'
  | 'sport_hub'
  | 'power'
  | 'quest'
  | 'notification'
  | 'onboarding'
  | 'activity_nudge'
  | 'push'
  | 'catalogue'
  | 'leaderboard'
  | 'heroes'
  | 'classes'
  | 'tutorial'
  | 'baseline'
  | 'feed'
  | 'duel'
  | 'unknown';

const SURFACES: ReadonlySet<string> = new Set<TestSurface>([
  'home_card', 'home_rank', 'profile_ring', 'profile_potential', 'profile_journey', 'attribute', 'sport_hub', 'power',
  'quest', 'notification', 'onboarding', 'activity_nudge', 'push', 'catalogue', 'leaderboard', 'heroes', 'classes', 'tutorial', 'baseline', 'feed', 'duel', 'unknown',
]);

/** A route param back to a known surface; anything else (a deep link, an old build) is "unknown". */
export function surfaceOf(param: string | string[] | undefined): TestSurface {
  const value = Array.isArray(param) ? param[0] : param;
  return value && SURFACES.has(value) ? (value as TestSurface) : 'unknown';
}

/** One test's form. */
export function testHref(typeKey: string, from: TestSurface): Href {
  return { pathname: '/assessments/[type]', params: { type: typeKey, from } };
}

/**
 * One test's form, prefilled from a logged session (R8): the session's value,
 * its start time (the result is dated then) and its id.
 */
export function confirmHref(typeKey: string, from: TestSurface, session: { value: number; at: string; activityId: string }): Href {
  return { pathname: '/assessments/[type]', params: { type: typeKey, from, prefill: String(session.value), at: session.at, activityId: session.activityId } };
}

/**
 * A result taken from a logged session for a test that has its own protocol
 * (a 5 km time from a run): shown as "From training · provisional" with
 * "Confirm with a test" (R8).
 */
export function isProvisional(result: { typeKey: string; activityId: string | null; source: string } | null | undefined): boolean {
  return !!result?.activityId && result.source !== 'standardized_test' && result.source !== 'verified_competition' && !!getAssessmentType(result.typeKey)?.standardized;
}

/** The catalogue, optionally opened on a filter. */
export function catalogueHref(from: TestSurface, filter?: 'due' | 'new' | 'noeq'): Href {
  return { pathname: '/assessments', params: filter ? { from, filter } : { from } };
}

/** The 10-minute baseline flow, opened from this surface. */
export function baselineHref(from: TestSurface): Href {
  return { pathname: '/assessments/baseline', params: { from } };
}
