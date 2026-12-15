import { describe, expect, it } from 'vitest';
import { customExerciseKey, EXERCISE_MUSCLES, EXERCISES, MUSCLES, musclesFor, muscleSets, untaggedExercises } from '../src/index.js';

describe('muscles', () => {
  it('tags every catalogue exercise, with known muscles and no overlap', () => {
    expect(untaggedExercises()).toEqual([]);
    for (const [key, m] of Object.entries(EXERCISE_MUSCLES)) {
      expect(EXERCISES.some((e) => e.key === key), key).toBe(true);
      expect(m.primary.length, key).toBeGreaterThan(0);
      for (const k of [...m.primary, ...m.secondary]) expect(MUSCLES, key).toContain(k);
      expect(m.primary.filter((k) => m.secondary.includes(k)), key).toEqual([]);
    }
  });

  it('puts lifts on the muscles they work', () => {
    expect(musclesFor('bench_press')).toEqual({ primary: ['chest'], secondary: ['shoulders', 'triceps'] });
    expect(musclesFor('lateral_raise')!.primary).toEqual(['shoulders']);
    expect(musclesFor('deadlift')!.primary).toContain('hamstrings');
    expect(musclesFor('biceps_curl')!.primary).toEqual(['biceps']);
  });

  it('counts a full set for main muscles and half for helpers, and skips warm-ups', () => {
    const sets = muscleSets([
      { exerciseKey: 'bench_press', isWarmup: false },
      { exerciseKey: 'bench_press', isWarmup: false },
      { exerciseKey: 'bench_press', isWarmup: true },
      { exerciseKey: 'unknown', isWarmup: false },
    ]);
    expect(sets).toMatchObject({ chest: 2, shoulders: 1, triceps: 1, quads: 0 });
  });

  it('uses the muscles picked for a custom exercise, or its group when none were picked', () => {
    const key = customExerciseKey('push', 'load', 'Cable crossover');
    expect(musclesFor(key, ['chest', 'nonsense'])).toEqual({ primary: ['chest'], secondary: [] });
    expect(musclesFor(key, [])!.primary).toEqual(['chest', 'shoulders', 'triceps']);
    expect(muscleSets([{ exerciseKey: key, isWarmup: false }], new Map([[key, ['chest']]]))).toMatchObject({ chest: 1, shoulders: 0 });
  });

  it('counts helping muscles at half a set, and a muscle in both lists as main', () => {
    const key = customExerciseKey('push', 'load', 'Cable crossover');
    const picked = { primary: ['chest'], secondary: ['shoulders', 'chest', 'nonsense'] };
    expect(musclesFor(key, picked)).toEqual({ primary: ['chest'], secondary: ['shoulders'] });
    expect(muscleSets([{ exerciseKey: key, isWarmup: false }], new Map([[key, picked]]))).toMatchObject({ chest: 1, shoulders: 0.5, triceps: 0 });
    // Helpers alone (no main muscle) keep the group's main muscles and the helpers picked.
    expect(musclesFor(key, { primary: [], secondary: ['abs', 'chest'] })).toEqual({ primary: ['chest', 'shoulders', 'triceps'], secondary: ['abs'] });
    expect(musclesFor(key, { primary: [], secondary: [] })).toEqual(musclesFor(key, []));
  });
});
