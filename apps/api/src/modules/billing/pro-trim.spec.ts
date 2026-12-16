import { describe, expect, it } from 'vitest';
import type { ClassAffinity, EvolutionPathStep } from '@ascensis/engine';
import { trimCharacterHistoryForFree, trimClassesForFree, trimEvolutionPathForFree } from './pro-trim.js';

const cls = (classKey: string, affinity: number, unlocked = false): ClassAffinity => ({
  classKey, name: classKey, affinity, unlocked,
  drivers: [{ attributeKey: 'strength', value: 50, weight: 1, assessed: true }],
  requirement: { unlockAffinity: 70, minAssessed: 1, assessed: 1, missingRequired: [] },
} as ClassAffinity);

describe('trimClassesForFree', () => {
  it('keeps the current, unlocked and closest locked class; locks the rest', () => {
    const out = trimClassesForFree([cls('a', 90, true), cls('b', 40), cls('c', 60), cls('d', 20), cls('e', 10)], 'e');
    const by = new Map(out.map((c) => [c.classKey, c]));
    expect(by.get('a')!.locked).toBeUndefined();
    expect(by.get('e')!.locked).toBeUndefined();
    expect(by.get('c')!.locked).toBeUndefined();
    expect(by.get('b')).toMatchObject({ locked: 'pro', drivers: [], requirement: undefined, affinity: 40, measured: true, unlockAffinity: 70 });
    expect(by.get('d')!.locked).toBe('pro');
  });
});

describe('trimEvolutionPathForFree', () => {
  it('keeps only profiles reachable now', () => {
    const path = [{ raceKey: 'x', reachable: true }, { raceKey: 'y', reachable: false }] as EvolutionPathStep[];
    expect(trimEvolutionPathForFree(path).map((p) => p.raceKey)).toEqual(['x']);
  });
});

describe('trimCharacterHistoryForFree', () => {
  it('keeps what is current plus the window', () => {
    const since = new Date('2026-10-18');
    const old = new Date('2026-01-01');
    const recent = new Date('2026-12-01');
    const out = trimCharacterHistoryForFree({
      evolutions: [{ createdAt: old, k: 1 }, { createdAt: old, k: 2 }],
      ranks: [{ achievedAt: old, revokedAt: null }, { achievedAt: old, revokedAt: old }, { achievedAt: recent, revokedAt: null }],
      classes: [{ selectedAt: old, endedAt: old }, { selectedAt: old, endedAt: recent }, { selectedAt: old, endedAt: null }],
    }, since);
    expect(out.evolutions.map((e) => e.k)).toEqual([2]);
    expect(out.ranks).toHaveLength(2);
    expect(out.classes).toHaveLength(2);
  });
});
