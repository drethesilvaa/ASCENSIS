import { describe, expect, it } from 'vitest';
import { notificationTarget } from '../src/lib/notificationTarget';

describe('notificationTarget', () => {
  it('opens the test a retest reminder names, marked as from a push', () => {
    expect(notificationTarget({ screen: 'test', typeKey: 'max_pushups', reminder: 'retest_due' })).toEqual({ pathname: '/assessments/[type]', params: { type: 'max_pushups', from: 'push' } });
    expect(notificationTarget({ screen: 'test' })).toEqual({ pathname: '/assessments', params: { from: 'push' } });
  });

  it('returns null for unknown screens', () => {
    expect(notificationTarget({ screen: 'nowhere' })).toBeNull();
    expect(notificationTarget(null)).toBeNull();
  });
});
