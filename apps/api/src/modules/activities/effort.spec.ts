import { effortToRpe, rpeToEffort, withEffort } from './effort.js';
import { setSchema } from './activities.schemas.js';

describe('per-set effort (0–100) ↔ rpe (1–10)', () => {
  it('converts effort to rpe, clamped to the engine range', () => {
    expect(effortToRpe(80)).toBe(8);
    expect(effortToRpe(85)).toBe(8.5);
    expect(effortToRpe(37)).toBe(3.7);
    expect(effortToRpe(100)).toBe(10);
    expect(effortToRpe(0)).toBe(1);
    expect(effortToRpe(5)).toBe(1);
  });

  it('reads rpe back as effort', () => {
    expect(rpeToEffort(8.5)).toBe(85);
    expect(rpeToEffort(3.7)).toBe(37);
    expect(rpeToEffort(null)).toBeNull();
    expect(withEffort([{ rpe: 9 }, { rpe: null }])).toEqual([{ rpe: 9, effort: 90 }, { rpe: null, effort: null }]);
  });

  it('accepts effort on a set and stores it as rpe', () => {
    const set = setSchema.parse({ exerciseKey: 'back_squat', reps: 5, weightKg: 100, effort: 90 });
    expect(set.rpe).toBe(9);
    expect('effort' in set).toBe(false);
    expect(setSchema.parse({ exerciseKey: 'back_squat', reps: 5, rpe: 7 }).rpe).toBe(7);
    expect(setSchema.parse({ exerciseKey: 'back_squat', reps: 5, rpe: 7, effort: 60 }).rpe).toBe(6);
    expect(() => setSchema.parse({ exerciseKey: 'back_squat', reps: 5, effort: 101 })).toThrow();
  });
});
