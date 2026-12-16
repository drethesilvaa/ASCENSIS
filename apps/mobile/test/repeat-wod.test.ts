import { describe, expect, it } from 'vitest';
import { repeatWod } from '../src/lib/repeatWod';

describe('repeating a WOD', () => {
  it('copies the workout and leaves the result blank', () => {
    const blocks = [{ kind: 'station' as const, exerciseKey: 'pull_up', reps: 5 }];
    expect(repeatWod({ label: 'Cindy', rounds: 18, wod: { format: 'amrap', division: 'rx', extraReps: 4, blocks } })).toEqual({ label: 'Cindy', rounds: null, wod: { format: 'amrap', division: 'rx', blocks, scalingNote: null } });
    expect(repeatWod({ label: 'Fran', wod: { format: 'for_time', division: 'rx', timeSec: 250 } }).wod).not.toHaveProperty('timeSec');
    expect(repeatWod({ rounds: 30, wod: { format: 'emom' } }).rounds).toBe(30);
  });
});
