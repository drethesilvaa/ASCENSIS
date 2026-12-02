import { describe, expect, it } from 'vitest';
import {
  ADAPTIVE_ASSESSMENTS,
  dueRetests,
  confirmableResult,
  testQuestDue,
  assessmentDailyCap,
  baselineExemptionOpen,
  testWindowSeconds,
  ASSESSMENT_TYPES,
  attributesForAssessment,
  BASELINE_BATTERY,
  BASELINE_BATTERY_ADAPTIVE,
  baselineBattery,
  CORE_ATTRIBUTES,
  getAssessmentType,
  NO_EQUIPMENT,
  rankTestGap,
  SPECIALIZATION_ATTRIBUTES,
  STARTER_TEST,
  STARTER_TEST_ADAPTIVE,
  starterTestFor,
  TEST_LOGISTICS,
  testRewardPreview,
  XP_RULES,
} from '../src/index.js';
import type { RankEvaluation } from '../src/types.js';

const NOW = '2026-12-02T12:00:00.000Z';
const daysAgo = (d: number) => new Date(Date.parse(NOW) - d * 86_400_000).toISOString();

const attrs = (current: Record<string, number | null>) =>
  CORE_ATTRIBUTES.map((a) => ({ key: a.key, name: a.name, layer: 'core', current: current[a.key] ?? null }));

const next = (requirements: { key: string; met: boolean; current: number; required: number }[]): NonNullable<RankEvaluation['next']> => ({
  rankKey: 'ridgewalker',
  name: 'Intermediate',
  progress: 0.5,
  requirements: requirements.map((r) => ({ ...r, label: r.key })),
});

describe('test logistics', () => {
  it('covers every assessment type, and nothing else', () => {
    expect(Object.keys(TEST_LOGISTICS).sort()).toEqual(ASSESSMENT_TYPES.map((t) => t.key).sort());
  });

  it('gives every test you can take a duration', () => {
    for (const [key, l] of Object.entries(TEST_LOGISTICS)) {
      if (l.equipment === 'from_training') expect(l.minutes, key).toBe(0);
      else expect(l.minutes, key).toBeGreaterThan(0);
    }
  });
});

describe('starter tests', () => {
  it('has a standardized test for every core attribute', () => {
    for (const a of CORE_ATTRIBUTES) {
      const key = STARTER_TEST[a.key];
      expect(key, a.key).toBeDefined();
      expect(getAssessmentType(key!)?.standardized, key).toBe(true);
      expect(attributesForAssessment(key!).map((x) => x.key), key).toContain(a.key);
    }
  });

  it('uses seated tests for adaptive athletes where one exists', () => {
    for (const [attribute, key] of Object.entries(STARTER_TEST_ADAPTIVE)) {
      expect(attributesForAssessment(key).map((x) => x.key), key).toContain(attribute);
      expect(starterTestFor(attribute, { adaptive: true })).toBe(key);
    }
    expect(starterTestFor('explosiveness', { adaptive: true })).toBe('seated_med_ball_throw');
    expect(ADAPTIVE_ASSESSMENTS.has(starterTestFor('explosiveness', { adaptive: true })!)).toBe(true);
    // No seated agility test: the standard one.
    expect(starterTestFor('agility', { adaptive: true })).toBe(STARTER_TEST.agility);
  });

  it('suggests nothing for a not-applicable attribute', () => {
    expect(starterTestFor('speed', { notApplicable: ['speed'] })).toBeNull();
  });

  it('finds a takeable test for every specialization attribute that has one', () => {
    for (const a of SPECIALIZATION_ATTRIBUTES) {
      const key = starterTestFor(a.key);
      if (key === null) continue;
      const def = getAssessmentType(key)!;
      expect(def.standardized || def.inputKind === 'rating' || def.inputKind === 'load', key).toBe(true);
    }
  });
});

describe('baseline', () => {
  it('is all standardized and needs nothing beyond a tape measure', () => {
    for (const key of BASELINE_BATTERY) {
      expect(getAssessmentType(key)?.standardized, key).toBe(true);
      expect(NO_EQUIPMENT.has(TEST_LOGISTICS[key]!.equipment), key).toBe(true);
    }
  });

  it('covers six of the eight core attributes', () => {
    const covered = new Set(BASELINE_BATTERY.flatMap((k) => attributesForAssessment(k).filter((a) => a.layer === 'core').map((a) => a.key)));
    expect(covered.size).toBe(6);
    expect([...covered].sort()).toEqual(['coordination', 'endurance', 'explosiveness', 'mobility', 'recovery', 'strength']);
  });

  it('has only standardized tests in the adaptive battery', () => {
    for (const key of BASELINE_BATTERY_ADAPTIVE) expect(getAssessmentType(key)?.standardized, key).toBe(true);
  });

  it('drops tests whose only core attributes are not applicable', () => {
    const battery = baselineBattery({ notApplicable: ['coordination'] });
    expect(battery).not.toContain('single_leg_balance');
    expect(battery).toContain('max_pushups');
  });
});

describe('rankTestGap', () => {
  it('is null when tests are met or not required', () => {
    expect(rankTestGap(null)).toBeNull();
    expect(rankTestGap(next([{ key: 'min_level', met: false, current: 3, required: 9 }]))).toBeNull();
    expect(rankTestGap(next([{ key: 'standardized_assessments', met: true, current: 1, required: 1 }]))).toBeNull();
  });

  it('says when tests are the only thing left', () => {
    const only = rankTestGap(next([
      { key: 'min_level', met: true, current: 10, required: 9 },
      { key: 'standardized_assessments', met: false, current: 0, required: 1 },
    ]));
    expect(only).toMatchObject({ rankKey: 'ridgewalker', have: 0, need: 1, onlyBlocker: true });
    const more = rankTestGap(next([
      { key: 'min_level', met: false, current: 4, required: 9 },
      { key: 'standardized_assessments', met: false, current: 0, required: 1 },
    ]));
    expect(more?.onlyBlocker).toBe(false);
  });
});

describe('testRewardPreview', () => {
  const base = { typeKey: 'max_pushups', now: NOW, attributes: attrs({ endurance: 40, speed: 40 }) };

  it('pays XP when never paid', () => {
    expect(testRewardPreview(base)).toMatchObject({ xp: XP_RULES.assessment.xp, xpInDays: null });
  });

  it('counts down the cooldown', () => {
    const p = testRewardPreview({ ...base, lastPaidAt: daysAgo(10) });
    expect(p.xp).toBe(0);
    expect(p.xpInDays).toBe(XP_RULES.assessment.cooldownDays - 10);
  });

  it('pays nothing over the daily cap, without a cooldown', () => {
    expect(testRewardPreview({ ...base, paidToday: XP_RULES.assessment.maxPerDay })).toMatchObject({ xp: 0, xpInDays: null });
  });

  it('lists the attributes it fills in or updates', () => {
    const p = testRewardPreview(base);
    expect(p.attributes).toEqual([
      { key: 'strength', name: 'Strength', current: null },
      { key: 'endurance', name: 'Endurance', current: 40 },
    ]);
  });

  it('counts down to potential, including the attribute it would unlock', () => {
    // endurance + speed assessed; push-ups add strength → potential shown.
    expect(testRewardPreview(base).potentialLeft).toBe(0);
    expect(testRewardPreview({ ...base, attributes: attrs({}) }).potentialLeft).toBe(1);
  });

  it('says whether it counts toward the rank gate', () => {
    const nextRank = next([{ key: 'standardized_assessments', met: false, current: 0, required: 1 }]);
    expect(testRewardPreview({ ...base, nextRank }).rankGate).toMatchObject({ counts: true, have: 0, need: 1 });
    expect(testRewardPreview({ ...base, nextRank, alreadyStandardized: true }).rankGate?.counts).toBe(false);
    expect(testRewardPreview({ ...base, typeKey: 'e1rm_squat', nextRank }).rankGate?.counts).toBe(false);
  });
});

describe('baseline XP exemption', () => {
  it('is open until a baseline day has passed', () => {
    expect(baselineExemptionOpen(null, '2026-12-02')).toBe(true);
    expect(baselineExemptionOpen('2026-12-02', '2026-12-02')).toBe(true);
    expect(baselineExemptionOpen('2026-12-01', '2026-12-02')).toBe(false);
  });

  it('raises the daily cap only for baseline results while open', () => {
    expect(assessmentDailyCap(true, true)).toBe(XP_RULES.assessment.baselineMaxPerDay);
    expect(assessmentDailyCap(true, false)).toBe(XP_RULES.assessment.maxPerDay);
    expect(assessmentDailyCap(false, true)).toBe(XP_RULES.assessment.maxPerDay);
  });

  it('lets the whole battery pay', () => {
    expect(XP_RULES.assessment.baselineMaxPerDay).toBeGreaterThanOrEqual(BASELINE_BATTERY.length);
  });
});

describe('test windows', () => {
  it('times the fixed-window tests and their units are counts or distances', () => {
    expect(testWindowSeconds('burpees_5min')).toBe(300);
    expect(testWindowSeconds('max_pushups')).toBeNull();
    for (const key of ['burpees_5min', 'push_6min', 'arm_crank_6min']) {
      expect(getAssessmentType(key)?.inputKind).not.toBe('duration');
    }
  });
});

describe('due retests and the test quest', () => {
  const today = '2026-12-02';
  const push = getAssessmentType('max_pushups')!;

  it('wants a test from an athlete with no standardized result', () => {
    expect(testQuestDue([], today)).toBe(true);
    // An estimate is not a standardized result.
    expect(testQuestDue([{ typeKey: 'max_pushups', localDate: today, source: 'self_reported' }], today)).toBe(true);
  });

  it('does not want one while every test is fresh', () => {
    expect(testQuestDue([{ typeKey: 'max_pushups', localDate: today, source: 'standardized_test' }], today)).toBe(false);
  });

  it('wants one once a taken test is ready to retest, most overdue first', () => {
    const taken = [
      { typeKey: 'max_pushups', localDate: '2026-10-01', source: 'standardized_test' },
      { typeKey: 'plank_hold', localDate: '2026-11-25', source: 'standardized_test' },
      { typeKey: 'broad_jump', localDate: '2026-08-01', source: 'standardized_test' },
    ];
    expect(testQuestDue(taken, today)).toBe(true);
    const due = dueRetests(taken, today);
    expect(due.map((d) => d.typeKey)).toEqual(['broad_jump', 'max_pushups']);
    expect(due[1]).toMatchObject({ days: 62, overdue: 62 - push.retestDays });
  });

  it('counts the latest result per test and ignores wearable imports', () => {
    const taken = [
      { typeKey: 'max_pushups', localDate: '2026-01-01', source: 'standardized_test' },
      { typeKey: 'max_pushups', localDate: today, source: 'standardized_test' },
      { typeKey: 'resting_hr', localDate: '2026-01-01', source: 'wearable_import' },
    ];
    expect(dueRetests(taken, today)).toEqual([]);
  });
});

describe('confirming a training result', () => {
  it('offers the race distance from a run, never an estimated 1RM', () => {
    expect(confirmableResult([
      { typeKey: 'longest_run', rawValue: 6, source: 'workout_record' },
      { typeKey: 'run_5k', rawValue: 1659, source: 'workout_record' },
    ])).toEqual({ typeKey: 'run_5k', rawValue: 1659, label: '5 km', kind: 'distance' });
    expect(confirmableResult([{ typeKey: 'e1rm_squat', rawValue: 120, source: 'workout_record' }])).toBeNull();
  });

  it('offers a bodyweight max as a max effort, and skips results that already count as tests', () => {
    expect(confirmableResult([{ typeKey: 'max_pushups', rawValue: 32, source: 'manual_activity' }])).toMatchObject({ typeKey: 'max_pushups', label: 'Max push-ups', kind: 'effort' });
    expect(confirmableResult([{ typeKey: 'max_pushups', rawValue: 32, source: 'standardized_test' }])).toBeNull();
    expect(confirmableResult([])).toBeNull();
  });
});
