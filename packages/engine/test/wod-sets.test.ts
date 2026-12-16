import { describe, expect, it } from 'vitest';
import { deriveFromActivity } from '../src/activities/derive.js';
import { wodSets } from '../src/activities/wod-sets.js';
import type { AthleteProfile } from '../src/types.js';

const blocks = [{ kind: 'station' as const, name: 'Pull-ups', reps: 5 }, { kind: 'run' as const, distanceM: 400 }, { kind: 'station' as const, name: 'Something new', reps: 9 }];

describe('WOD movements as sets', () => {
  it('counts an AMRAP once per full round', () => {
    const sets = wodSets({ format: 'amrap', blocks }, 3);
    expect(sets.map((s) => s.exerciseKey)).toEqual(['pull_up', 'run', 'pull_up', 'run', 'pull_up', 'run']);
    expect(sets[1]).toMatchObject({ reps: 1, distanceM: 400, fromWod: true });
  });

  it('counts nothing when the amount is unknown', () => {
    expect(wodSets({ format: 'amrap', blocks }, null)).toEqual([]);
    expect(wodSets({ format: 'for_time', capped: true, blocks }, null)).toEqual([]);
  });

  it('leaves out movements already logged as sets', () => {
    expect(wodSets({ format: 'for_time', blocks }, null, [{ exerciseKey: 'pull_up' }]).map((s) => s.exerciseKey)).toEqual(['run']);
  });

  it('is never a record or a test result', () => {
    const sets = wodSets({ format: 'for_time', blocks: [{ kind: 'station', exerciseKey: 'pull_up', reps: 100 }, { kind: 'station', exerciseKey: 'thruster', reps: 5, weightKg: 43 }] }, null);
    const derived = deriveFromActivity({ typeKey: 'crossfit', startedAt: '2026-12-16T10:00:00Z', durationSec: 600, source: 'manual', metrics: { sets } }, { bodyweightKg: 80 } as AthleteProfile);
    expect(derived).toEqual({ records: [], measurements: [] });
  });
});
