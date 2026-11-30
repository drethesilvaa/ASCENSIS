import { describe, expect, it } from 'vitest';
import { lastSessionOf, noRouteLabel, recentFirst, recentSportKeys } from '../src/lib/recentSports';

describe('recent sports', () => {
  const log = [{ typeKey: 'padel' }, { typeKey: 'sleep' }, { typeKey: 'running' }, { typeKey: 'padel' }, { typeKey: 'bjj' }];
  const timed = (k: string) => k !== 'sleep';

  it('keeps the newest first, once each, and only sports that can be timed', () => {
    expect(recentSportKeys(log, timed)).toEqual(['padel', 'running', 'bjj']);
    expect(recentSportKeys(log, timed, 2)).toEqual(['padel', 'running']);
  });

  it('puts recent sports before the defaults without repeating them', () => {
    expect(recentFirst(['padel', 'running'], ['strength_training', 'running', 'cycling'], 4)).toEqual(['padel', 'running', 'strength_training', 'cycling']);
    expect(recentFirst([], ['a', 'b'], 1)).toEqual(['a']);
  });
});

describe('lastSessionOf and noRouteLabel', () => {
  it('finds the newest session of a sport', () => {
    const items = [{ typeKey: 'cycling', id: 'c1' }, { typeKey: 'running', id: 'r2' }, { typeKey: 'running', id: 'r1' }];
    expect(lastSessionOf(items, 'running')?.id).toBe('r2');
    expect(lastSessionOf(items, 'swimming')).toBeUndefined();
  });

  it('names the empty route by sport', () => {
    expect(noRouteLabel('running')).toBe('Free run');
    expect(noRouteLabel('handcycling')).toBe('Free ride');
    expect(noRouteLabel('wheelchair_racing')).toBe('No route');
  });
});
