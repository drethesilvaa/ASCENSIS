import { describe, expect, it } from 'vitest';
import { exerciseTotal } from '../src/components/share/logic';

const set = (over: Partial<Parameters<typeof exerciseTotal>[0][number]> = {}) => ({ reps: 1, weightKg: 0, holdSec: null, ...over });

describe("an exercise's total on a friend's session", () => {
  it('counts the ground covered for rows and carries, not their marker rep', () => {
    expect(exerciseTotal([set({ distanceM: 500 }), set({ distanceM: 500 })])).toEqual({ kind: 'metres', value: 1000 });
    expect(exerciseTotal([set({ distanceM: 40, weightKg: 32 })])).toEqual({ kind: 'metres', value: 40 });
    expect(exerciseTotal([set({ calories: 20 }), set({ calories: 15 })])).toEqual({ kind: 'calories', value: 35 });
  });

  it('keeps volume for lifts, seconds for holds and reps otherwise', () => {
    expect(exerciseTotal([set({ reps: 5, weightKg: 100 })])).toEqual({ kind: 'volume', value: 500 });
    expect(exerciseTotal([set({ holdSec: 45 })])).toEqual({ kind: 'seconds', value: 45 });
    expect(exerciseTotal([set({ reps: 15 }), set({ reps: 10 })])).toEqual({ kind: 'reps', value: 25 });
  });
});
