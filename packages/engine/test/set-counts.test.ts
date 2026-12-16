import { describe, expect, it } from 'vitest';
import { getExercise, hasOneRepMax, isWorkingSet } from '../src/config/exercises.js';

describe('which sets count', () => {
  it('leaves out warm-ups and missed lifts', () => {
    expect(isWorkingSet({ style: 'missed' })).toBe(false);
    expect(isWorkingSet({ isWarmup: true })).toBe(false);
    expect(isWorkingSet({ style: 'pause' })).toBe(true);
  });
  it('gives carries and sleds no one-rep max', () => {
    for (const key of ['farmers_carry', 'sled_push', 'sled_pull', 'yoke_carry']) expect(hasOneRepMax(getExercise(key)), key).toBe(false);
    expect(hasOneRepMax(getExercise('back_squat'))).toBe(true);
  });
});
