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
  | 'unknown';

const SURFACES: ReadonlySet<string> = new Set<TestSurface>([
  'home_card', 'home_rank', 'profile_ring', 'profile_potential', 'profile_journey', 'attribute', 'sport_hub', 'power',
  'quest', 'notification', 'onboarding', 'activity_nudge', 'push', 'catalogue', 'leaderboard', 'heroes', 'classes', 'tutorial', 'baseline', 'unknown',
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

/** The catalogue, optionally opened on a filter. */
export function catalogueHref(from: TestSurface, filter?: 'due' | 'new' | 'noeq'): Href {
  return { pathname: '/assessments', params: filter ? { from, filter } : { from } };
}

/** The 10-minute baseline flow, opened from this surface. */
export function baselineHref(from: TestSurface): Href {
  return { pathname: '/assessments/baseline', params: { from } };
}
