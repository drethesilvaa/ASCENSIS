import { describe, expect, it } from 'vitest';
import { groupSets, liftRows, wodRows } from '../src/components/share/logic';

describe('share cards with distance and calorie sets', () => {
  const rows = groupSets([
    { exerciseKey: 'row', reps: 1, weightKg: 0, distanceM: 500 },
    { exerciseKey: 'back_squat', reps: 1, weightKg: 200, style: 'missed' },
  ]);
  it('writes metres instead of one rep, and leaves out missed lifts', () => {
    expect(rows.map((r) => r.exerciseKey)).toEqual(['row']);
    expect(liftRows(rows, 'kg', 'en', true)[0]!.top).toBe('500 m');
    expect(wodRows(rows, 'kg', 'en', true)[0]!.scheme).toBe('500 m');
  });
});
