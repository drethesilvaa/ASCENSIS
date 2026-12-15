import { describe, expect, it } from 'vitest';
import { deriveFromActivity, isNewRecord } from '../src/activities/derive.js';
import { findDuplicate } from '../src/activities/duplicates.js';
import { validateActivity } from '../src/activities/validate.js';
import { scoreAssessment } from '../src/assessments/score.js';
import { ASSESSMENT_TYPES } from '../src/config/assessments.js';
import { ACTIVITY_TYPES } from '../src/config/activities.js';
import { CORE_ATTRIBUTES } from '../src/config/attributes.js';
import { SPECIALIZATION_ATTRIBUTES } from '../src/config/disciplines.js';
import { estimateOneRepMax } from '../src/config/exercises.js';
import type { ActivityInput } from '../src/types.js';
import { interpolate, powerMean } from '../src/util/math.js';
import { activity, daysAgo, FEMALE_60, MALE_80, NOW } from './helpers.js';

const ctx = { now: NOW, profile: MALE_80 };
const input = (typeKey: string, minutes: number, metrics: ActivityInput['metrics'] = {}, startedAt = daysAgo(0, 8)): ActivityInput => ({
  typeKey,
  startedAt,
  durationSec: minutes * 60,
  source: 'manual',
  metrics,
});
const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);

describe('math helpers', () => {
  it('interpolates linearly between anchors and clamps outside the table', () => {
    const anchors = [[0, 0], [10, 50], [20, 100]] as const;
    expect(interpolate(anchors, 5)).toBe(25);
    expect(interpolate(anchors, 15)).toBe(75);
    expect(interpolate(anchors, -5)).toBe(0);
    expect(interpolate(anchors, 999)).toBe(100);
  });

  it('handles descending (lower-is-better) tables', () => {
    const anchors = [[300, 10], [200, 60], [100, 100]] as const;
    expect(interpolate(anchors, 250)).toBe(35);
    expect(interpolate(anchors, 50)).toBe(100);
  });

  it('power mean with p < 1 sits below the arithmetic mean for uneven values', () => {
    const even = powerMean([{ value: 50, weight: 1 }, { value: 50, weight: 1 }], 0.5);
    const uneven = powerMean([{ value: 90, weight: 1 }, { value: 10, weight: 1 }], 0.5);
    expect(even).toBeCloseTo(50, 6);
    expect(uneven).toBeCloseTo(((Math.sqrt(90) + Math.sqrt(10)) / 2) ** 2, 6);
    expect(uneven).toBeLessThan(50);
  });
});

describe('catalogue integrity', () => {
  const indicatorKeys = new Set([...CORE_ATTRIBUTES, ...SPECIALIZATION_ATTRIBUTES].flatMap((a) => a.indicators.map((i) => i.key)));

  it('every assessment type feeds only indicators that exist', () => {
    for (const t of ASSESSMENT_TYPES) {
      for (const i of t.indicators) expect(indicatorKeys.has(i.key), `${t.key} → ${i.key}`).toBe(true);
    }
  });

  it('every indicator can be assessed by at least one assessment type', () => {
    const assessed = new Set(ASSESSMENT_TYPES.flatMap((t) => t.indicators.map((i) => i.key)));
    for (const key of indicatorKeys) expect(assessed.has(key), key).toBe(true);
  });

  it('anchor tables are monotonic in the declared direction and stay within 0–100', () => {
    for (const t of ASSESSMENT_TYPES) {
      const sorted = [...t.anchors].sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < sorted.length; i++) {
        const rising = sorted[i]![1] >= sorted[i - 1]![1];
        expect(t.better === 'higher' ? rising : !rising || sorted[i]![1] === sorted[i - 1]![1], `${t.key} anchors`).toBe(true);
      }
      for (const [, score] of t.anchors) {
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
      }
    }
  });

  it('activity affinities never credit more than one hour of mastery per hour trained', () => {
    for (const a of ACTIVITY_TYPES) {
      const total = Object.values(a.affinity).reduce((s: number, v) => s + (v ?? 0), 0);
      expect(total, a.key).toBeLessThanOrEqual(1.0001);
    }
  });
});

describe('scoreAssessment', () => {
  it('scores a 23:00 5 km for a male athlete at the 56 anchor', () => {
    const r = scoreAssessment('run_5k', 1380, { profile: MALE_80, source: 'standardized_test' });
    expect(r.ok).toBe(true);
    expect(r.score).toBe(56);
  });

  it('scores the same time higher for a female athlete (reference-group adjustment)', () => {
    const male = scoreAssessment('run_5k', 1380, { profile: MALE_80, source: 'standardized_test' });
    const female = scoreAssessment('run_5k', 1380, { profile: FEMALE_60, source: 'standardized_test' });
    const open = scoreAssessment('run_5k', 1380, { profile: { sex: 'unspecified' }, source: 'standardized_test' });
    expect(female.score!).toBeGreaterThan(male.score!);
    expect(open.score!).toBeGreaterThan(male.score!);
    expect(open.score!).toBeLessThan(female.score!);
  });

  it('scores lifts relative to bodyweight: 120 kg squat at 80 kg = 1.5× → 63', () => {
    const r = scoreAssessment('e1rm_squat', 120, { profile: MALE_80, source: 'workout_record' });
    expect(r.normalizedValue).toBe(1.5);
    expect(r.score).toBe(63);
  });

  it('refuses to score a lift without bodyweight instead of guessing', () => {
    const r = scoreAssessment('e1rm_squat', 120, { profile: { sex: 'male' }, source: 'workout_record' });
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain('bodyweight_required');
  });

  it('rejects values outside plausible bounds', () => {
    expect(scoreAssessment('run_5k', 300, { profile: MALE_80, source: 'standardized_test' }).status).toBe('rejected');
    expect(scoreAssessment('vertical_jump', 400, { profile: MALE_80, source: 'standardized_test' }).status).toBe('rejected');
  });

  it('flags world-class results for review rather than trusting them', () => {
    const r = scoreAssessment('run_5k', 800, { profile: MALE_80, source: 'standardized_test' });
    expect(r.ok).toBe(true);
    expect(r.status).toBe('flagged');
  });

  it('caps self-reported results', () => {
    const self = scoreAssessment('bjj_grappling', 10, { profile: MALE_80, source: 'self_reported' });
    const verified = scoreAssessment('bjj_grappling', 10, { profile: MALE_80, source: 'verified_competition' });
    expect(self.score).toBe(65);
    expect(self.capped).toBe(true);
    expect(verified.score).toBe(95);
    expect(verified.status).toBe('verified');
  });

  it('never yields a score outside 0–100', () => {
    for (const t of ASSESSMENT_TYPES) {
      for (const raw of [t.bounds.min, t.bounds.max, (t.bounds.min + t.bounds.max) / 2]) {
        const r = scoreAssessment(t.key, raw, { profile: MALE_80, source: 'standardized_test' });
        if (r.ok) {
          expect(r.score!).toBeGreaterThanOrEqual(0);
          expect(r.score!).toBeLessThanOrEqual(100);
        }
      }
    }
  });
});

describe('validateActivity', () => {
  it('accepts an ordinary run', () => {
    const r = validateActivity(input('running', 30, { distanceKm: 5 }), ctx);
    expect(r.status).toBe('accepted');
    expect(r.issues).toHaveLength(0);
  });

  it('rejects a physically impossible pace', () => {
    // 10 km in 20 min = 30 km/h
    const r = validateActivity(input('running', 20, { distanceKm: 10 }), ctx);
    expect(r.status).toBe('rejected');
    expect(codes(r)).toContain('speed_impossible');
  });

  it('flags an elite pace for review', () => {
    // 10 km in 28 min ≈ 21.4 km/h
    const r = validateActivity(input('running', 28, { distanceKm: 10 }), ctx);
    expect(r.status).toBe('flagged');
    expect(codes(r)).toContain('speed_elite');
  });

  it('rejects activities in the future and unknown types', () => {
    expect(validateActivity(input('running', 30, {}, '2026-11-11T12:00:00Z'), ctx).status).toBe('rejected');
    expect(validateActivity(input('quidditch', 30), ctx).status).toBe('rejected');
  });

  it('rejects an activity that would end in the future', () => {
    const r = validateActivity(input('running', 600, {}, daysAgo(0, 8)), ctx);
    expect(codes(r)).toContain('ends_in_future');
  });

  it('rejects over-long sessions and out-of-range heart rate', () => {
    expect(codes(validateActivity(input('strength_training', 6 * 60, {}, daysAgo(1, 8)), ctx))).toContain('duration_too_long');
    expect(codes(validateActivity(input('running', 30, { avgHeartRate: 260 }), ctx))).toContain('heart_rate_out_of_range');
    expect(codes(validateActivity(input('running', 30, { avgHeartRate: 180, maxHeartRate: 150 }), ctx))).toContain('heart_rate_inconsistent');
  });

  it('validates strength sets', () => {
    const ok = validateActivity(input('strength_training', 0, { sets: [{ exerciseKey: 'back_squat', reps: 5, weightKg: 100 }] }), ctx);
    expect(ok.status).toBe('accepted');
    const bad = validateActivity(input('strength_training', 0, { sets: [{ exerciseKey: 'back_squat', reps: 5, weightKg: 900 }] }), ctx);
    expect(bad.status).toBe('rejected');
    const unknown = validateActivity(input('strength_training', 0, { sets: [{ exerciseKey: 'moon_lift', reps: 5, weightKg: 50 }] }), ctx);
    expect(codes(unknown)).toContain('unknown_exercise');
    const empty = validateActivity(input('strength_training', 0, {}), ctx);
    expect(codes(empty)).toContain('empty_session');
  });

  it('flags an extraordinary load relative to bodyweight', () => {
    const r = validateActivity(input('strength_training', 0, { sets: [{ exerciseKey: 'deadlift', reps: 1, weightKg: 340 }] }), ctx);
    expect(r.status).toBe('flagged');
    expect(codes(r)).toContain('load_extraordinary');
  });

  it('does not reward or accept excessive water', () => {
    expect(validateActivity(input('hydration', 0, { waterMl: 5000 }), ctx).status).toBe('rejected');
    const sameDay = Array.from({ length: 3 }, () => activity('hydration', { minutes: 0, metrics: { waterMl: 2500 } }));
    const r = validateActivity(input('hydration', 0, { waterMl: 500 }), { ...ctx, sameDay });
    expect(r.status).toBe('flagged');
    expect(codes(r)).toContain('water_daily_high');
  });

  it('flags more than eight hours of training in a day', () => {
    const sameDay = [activity('cycling', { minutes: 300 }), activity('running', { minutes: 150 })];
    const r = validateActivity(input('hiit', 60, {}, daysAgo(0, 6)), { ...ctx, sameDay });
    expect(codes(r)).toContain('daily_training_excessive');
    expect(r.status).toBe('flagged');
  });

  it('flags heavily backdated manual entries but not imported ones', () => {
    const manual = validateActivity(input('running', 30, {}, daysAgo(90)), ctx);
    expect(codes(manual)).toContain('backdated');
    const imported = validateActivity({ ...input('running', 30, {}, daysAgo(90)), source: 'apple_health' }, ctx);
    expect(imported.status).toBe('accepted');
  });

  it('applies identical rules to imported data', () => {
    const r = validateActivity({ ...input('running', 20, { distanceKm: 10 }), source: 'health_connect' }, ctx);
    expect(r.status).toBe('rejected');
  });

  it('requires content for lifestyle logs', () => {
    expect(validateActivity(input('nutrition', 0, {}), ctx).status).toBe('rejected');
    expect(validateActivity(input('nutrition', 0, { meals: [{ name: 'Lunch' }] }), ctx).status).toBe('accepted');
    expect(validateActivity(input('habit', 0, {}), ctx).status).toBe('rejected');
    expect(validateActivity(input('sleep', 8 * 60, { sleepQuality: 4 }, daysAgo(1, 22)), ctx).status).toBe('accepted');
  });
});

describe('findDuplicate', () => {
  it('matches the same session imported from a wearable', () => {
    const existing = [activity('running', { daysAgo: 1, hour: 7, minutes: 40 })];
    const candidate: ActivityInput = { typeKey: 'running', startedAt: existing[0]!.startedAt.replace(':00:00', ':02:00'), durationSec: 39 * 60, source: 'apple_health', metrics: {} };
    const match = findDuplicate(candidate, existing);
    expect(match?.existingId).toBe(existing[0]!.id);
  });

  it('matches neighbouring types of the same discipline that overlap', () => {
    const existing = [activity('strength_training', { daysAgo: 1, hour: 18, minutes: 60 })];
    const candidate: ActivityInput = { typeKey: 'bodyweight_training', startedAt: existing[0]!.startedAt, durationSec: 55 * 60, source: 'health_connect', metrics: {} };
    expect(findDuplicate(candidate, existing)).not.toBeNull();
  });

  it('does not match different sessions or point-in-time logs', () => {
    const existing = [activity('running', { daysAgo: 1, hour: 7, minutes: 40 }), activity('hydration', { daysAgo: 0, minutes: 0, metrics: { waterMl: 500 } })];
    expect(findDuplicate({ typeKey: 'running', startedAt: daysAgo(1, 18), durationSec: 1800, source: 'manual', metrics: {} }, existing)).toBeNull();
    expect(findDuplicate({ typeKey: 'hydration', startedAt: existing[1]!.startedAt, durationSec: 0, source: 'manual', metrics: { waterMl: 500 } }, existing)).toBeNull();
    expect(findDuplicate({ typeKey: 'cycling', startedAt: existing[0]!.startedAt, durationSec: 2400, source: 'manual', metrics: {} }, existing)).toBeNull();
  });

  it('ignores rejected and duplicate records', () => {
    const existing = [activity('running', { daysAgo: 1, hour: 7, minutes: 40, status: 'rejected' })];
    expect(findDuplicate({ typeKey: 'running', startedAt: existing[0]!.startedAt, durationSec: 2400, source: 'manual', metrics: {} }, existing)).toBeNull();
  });
});

describe('deriveFromActivity', () => {
  it('estimates 1RM with Epley and only for 1–10 reps', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 5)).toBeCloseTo(116.67, 2);
    expect(estimateOneRepMax(100, 12)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
  });

  it('derives lift evidence from the best working set and ignores warm-ups', () => {
    const r = deriveFromActivity(
      input('strength_training', 60, {
        sets: [
          { exerciseKey: 'back_squat', reps: 3, weightKg: 140, isWarmup: true },
          { exerciseKey: 'back_squat', reps: 5, weightKg: 100 },
          { exerciseKey: 'back_squat', reps: 8, weightKg: 90 },
          { exerciseKey: 'push_up', reps: 32, weightKg: 0 },
          { exerciseKey: 'plank', reps: 1, weightKg: 0, holdSec: 150 },
        ],
      }),
      MALE_80,
    );
    const squat = r.measurements.find((m) => m.assessmentType === 'e1rm_squat')!;
    expect(squat.rawValue).toBe(116.7);
    expect(squat.source).toBe('workout_record');
    expect(r.measurements.find((m) => m.assessmentType === 'abs_squat')?.rawValue).toBe(116.7);
    expect(r.measurements.find((m) => m.assessmentType === 'max_pushups')?.rawValue).toBe(32);
    expect(r.measurements.find((m) => m.assessmentType === 'plank_hold')?.rawValue).toBe(150);
    expect(r.records.map((x) => x.key)).toEqual(expect.arrayContaining(['e1rm:back_squat', 'reps:push_up', 'hold:plank']));
  });

  it('converts a run down to the nearest standard distance (Riegel)', () => {
    const r = deriveFromActivity(input('running', 26, { distanceKm: 5.2 }), MALE_80);
    const fiveK = r.measurements.find((m) => m.assessmentType === 'run_5k')!;
    expect(fiveK.rawValue).toBeCloseTo(1560 * (5 / 5.2) ** 1.06, 0);
    expect(fiveK.source).toBe('manual_activity');
    expect(r.measurements.some((m) => m.assessmentType === 'run_10k')).toBe(false);
    expect(r.measurements.find((m) => m.assessmentType === 'longest_run')?.rawValue).toBe(5.2);
  });

  it('never invents a longer distance than was run', () => {
    const r = deriveFromActivity(input('running', 25, { distanceKm: 4.5 }), MALE_80);
    expect(r.measurements.some((m) => m.assessmentType === 'run_5k')).toBe(false);
    expect(r.measurements.some((m) => m.assessmentType === 'run_1k')).toBe(true);
  });

  it('marks imported workouts as wearable evidence', () => {
    const r = deriveFromActivity({ ...input('running', 50, { distanceKm: 10, avgHeartRate: 150 }), source: 'apple_health' }, MALE_80);
    expect(r.measurements.every((m) => m.source === 'wearable_import')).toBe(true);
    expect(r.measurements.some((m) => m.assessmentType === 'run_efficiency')).toBe(true);
  });

  it('derives pace consistency only when splits are logged', () => {
    const without = deriveFromActivity(input('running', 30, { distanceKm: 6 }), MALE_80);
    const withSplits = deriveFromActivity(input('running', 30, { distanceKm: 6, splitsSecPerKm: [300, 302, 298, 301, 299, 300] }), MALE_80);
    expect(without.measurements.some((m) => m.assessmentType === 'even_pace_cv')).toBe(false);
    expect(withSplits.measurements.find((m) => m.assessmentType === 'even_pace_cv')!.rawValue).toBeLessThan(1);
  });

  it('derives FTP per kilogram only with power and bodyweight', () => {
    const r = deriveFromActivity(input('cycling', 20, { distanceKm: 12, avgPowerW: 280 }), MALE_80);
    expect(r.measurements.find((m) => m.assessmentType === 'ftp_wkg')!.rawValue).toBeCloseTo((280 * 0.95) / 80, 2);
    const noWeight = deriveFromActivity(input('cycling', 20, { distanceKm: 12, avgPowerW: 280 }), { sex: 'male' });
    expect(noWeight.measurements.some((m) => m.assessmentType === 'ftp_wkg')).toBe(false);
  });

  it('detects records in the right direction', () => {
    expect(isNewRecord({ key: 'run:5k', label: '', value: 1400, unit: 'sec', better: 'lower' }, 1450)).toBe(true);
    expect(isNewRecord({ key: 'run:5k', label: '', value: 1500, unit: 'sec', better: 'lower' }, 1450)).toBe(false);
    expect(isNewRecord({ key: 'e1rm:deadlift', label: '', value: 180, unit: 'kg', better: 'higher' }, null)).toBe(true);
  });
});

describe('personal water target', () => {
  it('prefers the athlete target, clamped, over the bodyweight formula', async () => {
    const { hydrationTargetMl } = await import('../src/index.js');
    expect(hydrationTargetMl({ sex: 'male', bodyweightKg: 80 })).toBe(2400);
    expect(hydrationTargetMl({ sex: 'male', bodyweightKg: 80, hydrationTargetMl: 3000 })).toBe(3000);
    expect(hydrationTargetMl({ sex: 'male', hydrationTargetMl: null })).toBe(2000);
    expect(hydrationTargetMl({ sex: 'male', hydrationTargetMl: 99999 })).toBe(6000);
  });
});
