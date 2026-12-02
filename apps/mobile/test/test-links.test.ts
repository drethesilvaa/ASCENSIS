import { describe, expect, it } from 'vitest';
import { catalogueHref, surfaceOf, testHref } from '../src/lib/testLinks';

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
