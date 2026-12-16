import { describe, expect, it } from 'vitest';
import { duelTarget, duelValuesShareable, scoreAssessment, type ScoreContext } from '../src/index.js';

const ctx: ScoreContext = { profile: { sex: 'male', bodyweightKg: 75 } as ScoreContext['profile'], source: 'standardized_test' };
const points = (key: string, v: number) => Math.round(scoreAssessment(key, v, ctx).score ?? 0);

describe('duel target', () => {
  it('is the easiest result that reaches the goal, for higher and lower is better', () => {
    const reps = duelTarget('max_pushups', 64, ctx)!;
    expect(points('max_pushups', reps)).toBeGreaterThanOrEqual(64);
    expect(points('max_pushups', reps - 1)).toBeLessThan(64);
    const time = duelTarget('run_5k', 60, ctx)!;
    expect(points('run_5k', time)).toBeGreaterThanOrEqual(60);
    expect(points('run_5k', time + 1)).toBeLessThan(60);
  });

  it('is null when nothing that counts gets there', () => {
    expect(duelTarget('max_pushups', 100, ctx)).toBeNull();
  });

  it('keeps per-bodyweight values private', () => {
    expect(duelValuesShareable('max_pushups')).toBe(true);
    expect(duelValuesShareable('e1rm_squat')).toBe(false);
    expect(duelValuesShareable('nope')).toBe(false);
  });
});
