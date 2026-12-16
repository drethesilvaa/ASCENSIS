import { describe, expect, it } from 'vitest';
import { validateActivity } from '../src/activities/validate.js';
import { amrapValue, benchmarkName, cleanWod, formatAmrap, wodRecord, type WodResult } from '../src/activities/wod.js';
import type { AthleteProfile } from '../src/types.js';
import { EXERCISES, matchesExercise } from '../src/config/exercises.js';
import { untaggedExercises } from '../src/config/muscles.js';

const find = (q: string) => EXERCISES.filter((e) => matchesExercise(e, q)).map((e) => e.key);

describe('WOD score', () => {
  it('keeps only the fields the format uses', () => {
    expect(cleanWod('crossfit', { format: 'amrap', division: 'rx', extraReps: 5, totalReps: 90, loadKg: 60, capped: true, scalingNote: '  ' })).toEqual({ format: 'amrap', division: 'rx', extraReps: 5 });
    expect(cleanWod('wod', { format: 'for_time', capped: true, totalReps: 80 })).toEqual({ format: 'for_time', capped: true, totalReps: 80 });
    expect(() => cleanWod('running', { format: 'amrap' })).toThrow();
  });

  it('names a benchmark only when the label is the benchmark', () => {
    expect(benchmarkName('Fran Rx')).toBe('fran');
    expect(benchmarkName('Fight Gone Bad')).toBe('fight gone bad');
    expect(benchmarkName('Murph half')).toBeNull();
    expect(benchmarkName('Monday metcon')).toBeNull();
  });

  it('records benchmarks per format and division', () => {
    expect(wodRecord('Fran', { format: 'for_time', division: 'rx', timeSec: 252 }, null)).toEqual({ key: 'wod:fran:rx:for_time', label: 'Fran (Rx)', value: 252, unit: 'sec', better: 'lower' });
    expect(wodRecord('Fran', { format: 'for_time', division: 'scaled', timeSec: 252 }, null)?.key).toBe('wod:fran:scaled:for_time');
    expect(wodRecord('Fran', { format: 'for_time', timeSec: 252 }, null)).toBeNull();
    expect(wodRecord('Fran', { format: 'for_time', division: 'rx', capped: true, timeSec: 600 }, null)).toBeNull();
    // The session length is not a WOD time.
    expect(wodRecord('Fran', { format: 'for_time', division: 'rx' }, null)).toBeNull();
    expect(wodRecord('Cindy', { format: 'amrap', division: 'rx', extraReps: 7 }, 18)?.value).toBe(18.007);
  });

  it('writes an AMRAP score as rounds plus reps', () => {
    expect(formatAmrap(amrapValue(18, 5))).toBe('18 + 5');
    expect(formatAmrap(amrapValue(20, 0))).toBe('20');
    expect(amrapValue(18, 10)).toBeGreaterThan(amrapValue(18, 9));
  });
});

describe('WOD plausibility', () => {
  const check = (label: string, wod: WodResult, rounds?: number, durationSec = 900) =>
    validateActivity(
      { typeKey: 'crossfit', startedAt: '2026-12-16T10:00:00Z', durationSec, source: 'manual', metrics: { label, wod, rounds } },
      { now: '2026-12-16T18:00:00Z', profile: { bodyweightKg: 80, sex: 'male' } as AthleteProfile },
    ).status;

  it('holds impossible benchmark scores for review', () => {
    expect(check('Fran', { format: 'for_time', division: 'rx', timeSec: 1 })).toBe('flagged');
    expect(check('Grace', { format: 'max_load', division: 'rx', loadKg: 1000 })).toBe('flagged');
    expect(check('Cindy', { format: 'amrap', division: 'rx' }, 500, 1200)).toBe('flagged');
    expect(check('Fran', { format: 'for_time', division: 'rx', timeSec: 150 })).toBe('accepted');
    expect(check('Fran', { format: 'for_time', division: 'scaled', timeSec: 80 })).toBe('accepted');
  });

  it('refuses a WOD longer than its session', () => {
    expect(check('Fran', { format: 'for_time', division: 'rx', timeSec: 7200 }, undefined, 600)).toBe('rejected');
  });
});

describe('CrossFit movements', () => {
  it('finds movements by abbreviation and by name without hyphens', () => {
    expect(find('t2b')).toContain('toes_to_bar');
    expect(find('toes to bar')).toContain('toes_to_bar');
    expect(find('HSPU')).toContain('handstand_push_up');
    expect(find('du')).toContain('double_under');
  });

  it('has unique keys and muscles for every exercise', () => {
    expect(new Set(EXERCISES.map((e) => e.key)).size).toBe(EXERCISES.length);
    expect(untaggedExercises()).toEqual([]);
  });
});
