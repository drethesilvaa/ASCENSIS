import { describe, expect, it } from 'vitest';
import { catalogueHref, surfaceOf, testHref, confirmHref, isProvisional } from '../src/lib/testLinks';

describe('test links', () => {
  it('carries the surface into the test route', () => {
    expect(testHref('max_pushups', 'profile_ring')).toEqual({ pathname: '/assessments/[type]', params: { type: 'max_pushups', from: 'profile_ring' } });
  });

  it('opens the catalogue with or without a filter', () => {
    expect(catalogueHref('heroes')).toEqual({ pathname: '/assessments', params: { from: 'heroes' } });
    expect(catalogueHref('heroes', 'new')).toEqual({ pathname: '/assessments', params: { from: 'heroes', filter: 'new' } });
  });

  it('reads a route param back to a known surface only', () => {
    expect(surfaceOf('quest')).toBe('quest');
    expect(surfaceOf(['push', 'quest'])).toBe('push');
    expect(surfaceOf(undefined)).toBe('unknown');
    // A deep link or an old build can send anything: never forward it to analytics.
    expect(surfaceOf('alice@example.com')).toBe('unknown');
  });
});

describe('confirming a training result (R8)', () => {
  it('opens the test prefilled with the session value and time', () => {
    expect(confirmHref('run_5k', 'activity_nudge', { value: 1659, at: '2026-12-01T07:00:00.000Z', activityId: 'a1' })).toEqual({
      pathname: '/assessments/[type]',
      params: { type: 'run_5k', from: 'activity_nudge', prefill: '1659', at: '2026-12-01T07:00:00.000Z', activityId: 'a1' },
    });
  });

  it('marks training values of standardized tests as provisional, and nothing else', () => {
    expect(isProvisional({ typeKey: 'run_5k', activityId: 'a1', source: 'workout_record' })).toBe(true);
    expect(isProvisional({ typeKey: 'run_5k', activityId: null, source: 'standardized_test' })).toBe(false);
    expect(isProvisional({ typeKey: 'e1rm_squat', activityId: 'a1', source: 'workout_record' })).toBe(false);
    expect(isProvisional(null)).toBe(false);
  });
});
