import { describe, expect, it } from 'vitest';
import { computeAttribute, computeIndicator } from '../src/attributes/compute.js';
import { computeMastery, computeRediscovery } from '../src/attributes/mastery.js';
import { CORE_ATTRIBUTES } from '../src/config/attributes.js';
import { PRIOR_SCORE } from '../src/config/confidence.js';
import { SPECIALIZATION_ATTRIBUTES } from '../src/config/disciplines.js';
import { computeLifestyle, sleepDurationScore } from '../src/lifestyle/compute.js';
import { computePower } from '../src/power/compute.js';
import { computeProgression } from '../src/progression.js';
import type { ActivityRecord, AttributeResult, Evidence, ProgressionInput } from '../src/types.js';
import { activity, evidence, MALE_80, NOW, TODAY } from './helpers.js';

const core = (key: string) => CORE_ATTRIBUTES.find((a) => a.key === key)!;
const spec = (key: string) => SPECIALIZATION_ATTRIBUTES.find((a) => a.key === key)!;
const indicator = (attr: string, key: string) => core(attr).indicators.find((i) => i.key === key)!;

const baseInput = (over: Partial<ProgressionInput> = {}): ProgressionInput => ({
  now: NOW,
  today: TODAY,
  profile: MALE_80,
  disciplines: [],
  activities: [],
  evidence: [],
  milestones: [],
  totalXp: 0,
  ...over,
});

describe('indicator: current value, confidence and freshness', () => {
  const aerobic = indicator('endurance', 'core.endurance.aerobic');

  it('is empty without evidence', () => {
    const r = computeIndicator(aerobic, [], NOW);
    expect(r.current).toBeNull();
    expect(r.confidenceLevel).toBe('none');
  });

  it('one standardized test is "developing"; a repeat makes it "established"', () => {
    const one = computeIndicator(aerobic, [evidence('run_5k', 1380)], NOW);
    expect(one.current).toBe(56);
    expect(one.confidence).toBe(0.75);
    expect(one.confidenceLevel).toBe('developing');

    const two = computeIndicator(aerobic, [evidence('run_5k', 1380), evidence('run_5k', 1390, { daysAgo: 10 })], NOW);
    // 1 − (1 − 0.75)(1 − 0.75 × 0.5) = 0.84375
    expect(two.confidence).toBeCloseTo(0.844, 3);
    expect(two.confidenceLevel).toBe('established');
  });

  it('a self-reported result is only "provisional"', () => {
    const r = computeIndicator(aerobic, [evidence('run_5k', 1380, { source: 'self_reported' })], NOW);
    expect(r.confidence).toBe(0.35);
    expect(r.confidenceLevel).toBe('provisional');
  });

  it('a verified competition result is fully trusted', () => {
    const r = computeIndicator(aerobic, [evidence('run_5k', 1380, { source: 'verified_competition' })], NOW);
    expect(r.confidence).toBe(1);
    expect(r.confidenceLevel).toBe('established');
  });

  it('takes the best recent everyday effort, not the average', () => {
    const r = computeIndicator(
      aerobic,
      [
        evidence('run_5k', 1700, { source: 'manual_activity', daysAgo: 3 }), // easy run
        evidence('run_5k', 1400, { source: 'manual_activity', daysAgo: 10 }), // hard run
        evidence('run_5k', 1650, { source: 'manual_activity', daysAgo: 20 }),
      ],
      NOW,
    );
    const best = evidence('run_5k', 1400, { source: 'manual_activity' }).score;
    expect(r.current).toBe(best);
  });

  it('averages different tests of the same quality, weighted by trust', () => {
    const fiveK = evidence('run_5k', 1380); // 56
    const cooper = evidence('cooper_12min', 3000); // 74
    const r = computeIndicator(aerobic, [fiveK, cooper], NOW);
    expect(r.current).toBe(65);
  });

  it('never reduces a score for being old — it lowers confidence and asks for a retest', () => {
    const fresh = computeIndicator(aerobic, [evidence('run_5k', 1380, { daysAgo: 5 })], NOW);
    const old = computeIndicator(aerobic, [evidence('run_5k', 1380, { daysAgo: 200 })], NOW);
    expect(old.current).toBe(fresh.current);
    expect(old.freshness).toBe('stale');
    expect(old.confidence).toBeLessThan(fresh.confidence);
    expect(old.confidence).toBeCloseTo(0.75 * 0.35, 2);

    const attr = computeAttribute(core('endurance'), [evidence('run_5k', 1380, { daysAgo: 200 })], NOW);
    expect(attr.current).toBe(56);
    expect(attr.needsReassessment).toBe(true);
  });

  it('flags conflicting recent test results', () => {
    const r = computeIndicator(aerobic, [evidence('run_5k', 1100, { daysAgo: 2 }), evidence('run_5k', 1900, { daysAgo: 12 })], NOW);
    expect(r.conflicting).toBe(true);
    const calm = computeIndicator(aerobic, [evidence('run_5k', 1380, { daysAgo: 2 }), evidence('run_5k', 1400, { daysAgo: 12 })], NOW);
    expect(calm.conflicting).toBe(false);
  });
});

describe('current, peak and historical mastery are independent', () => {
  const strength = core('strength');

  it('current capability drops with new evidence while the peak is preserved', () => {
    const peakYears = [evidence('e1rm_squat', 200, { daysAgo: 400 }), evidence('e1rm_squat', 195, { daysAgo: 380 })];
    const now = [evidence('e1rm_squat', 120, { daysAgo: 3 })];

    const before = computeAttribute(strength, peakYears, NOW);
    const after = computeAttribute(strength, [...peakYears, ...now], NOW);

    expect(before.current).toBe(93); // carried forward, stale
    expect(before.needsReassessment).toBe(true);
    expect(after.current).toBe(63); // 1.5× bodyweight today
    expect(after.peak).toBe(93); // 2.5× bodyweight, kept
    expect(after.needsReassessment).toBe(false);
    expect(after.peakAt).toBe(peakYears[0]!.measuredAt);
  });

  it('a peak comes from validated evidence only, and disappears when that evidence is removed', () => {
    const flagged = evidence('e1rm_squat', 250, { status: 'flagged' });
    const real = evidence('e1rm_squat', 120);
    const withFlagged = computeAttribute(strength, [flagged, real], NOW);
    const maxOnly = withFlagged.indicators.find((i) => i.key === 'core.strength.max')!;
    expect(maxOnly.peak).toBe(63);
    expect(maxOnly.current).toBe(63); // the validated result takes precedence over the flagged one

    // A flagged result of a *different* test cannot move the indicator either.
    const otherFlagged = computeAttribute(strength, [evidence('e1rm_deadlift', 290, { status: 'flagged' }), real], NOW);
    expect(otherFlagged.indicators.find((i) => i.key === 'core.strength.max')!.current).toBe(63);

    const onlyFlagged = computeAttribute(strength, [flagged], NOW);
    expect(onlyFlagged.peak).toBeNull(); // never a peak, never a rank
    expect(onlyFlagged.current).toBe(100); // shown, but…
    expect(onlyFlagged.confidenceLevel).toBe('provisional'); // …at half weight, so it barely moves power

    const big = evidence('e1rm_squat', 200, { daysAgo: 300 });
    expect(computeAttribute(strength, [big, real], NOW).peak).toBe(93);
    expect(computeAttribute(strength, [real], NOW).peak).toBe(63); // "deleted"
  });

  it('rejected and pending evidence never counts', () => {
    const r = computeAttribute(strength, [evidence('e1rm_squat', 200, { status: 'rejected' }), evidence('e1rm_squat', 200, { status: 'pending' })], NOW);
    expect(r.current).toBeNull();
  });

  it('mastery accumulates with capped practice and does not decay', () => {
    const old: ActivityRecord[] = Array.from({ length: 40 }, (_, i) => activity('bjj', { daysAgo: 400 + i * 3, minutes: 90 }));
    const m = computeMastery(old);
    expect(m.byDiscipline.bjj!.hours).toBe(60);
    expect(m.byDiscipline.bjj!.sessions).toBe(40);
    // 60 h × 0.25 strength affinity
    expect(m.byAttribute.strength).toBe(15);
  });

  it('caps credited time per activity and per day', () => {
    const marathonSession = computeMastery([activity('bjj', { minutes: 600 })]);
    expect(marathonSession.byDiscipline.bjj!.hours).toBe(2.5);
    const threeADay = computeMastery([
      activity('bjj', { hour: 6, minutes: 120 }),
      activity('bjj', { hour: 12, minutes: 120 }),
      activity('bjj', { hour: 18, minutes: 120 }),
    ]);
    expect(threeADay.byDiscipline.bjj!.hours).toBe(3.5);
  });

  it('flagged, rejected and duplicate activities earn no mastery', () => {
    const m = computeMastery([
      activity('running', { status: 'flagged' }),
      activity('running', { status: 'rejected' }),
      activity('running', { status: 'duplicate' }),
    ]);
    expect(m.byDiscipline.running).toBeUndefined();
  });
});

describe('incompatible measurements are never mixed', () => {
  it('a 100 m sprint and a half marathon feed different indicators', () => {
    const sprint = evidence('sprint_100m', 12.5);
    const half = evidence('run_half_marathon', 6300);

    const speed = computeAttribute(core('speed'), [sprint, half], NOW);
    const endurance = computeAttribute(core('endurance'), [sprint, half], NOW);

    const byKey = (a: AttributeResult, k: string) => a.indicators.find((i) => i.key === k)!;
    expect(byKey(speed, 'core.speed.max_sprint').current).toBe(72);
    expect(byKey(speed, 'core.speed.sustained').current).toBeNull();
    expect(byKey(endurance, 'core.endurance.aerobic').current).toBe(57);
    expect(byKey(endurance, 'core.endurance.anaerobic').current).toBeNull();
  });

  it('a BJJ belt informs Technical Mastery only — never a physical attribute', () => {
    const belt = evidence('bjj_belt', 3, { source: 'self_reported' }); // brown
    for (const def of CORE_ATTRIBUTES) {
      expect(computeAttribute(def, [belt], NOW).current, def.key).toBeNull();
    }
    expect(computeAttribute(spec('bjj.technical_mastery'), [belt], NOW).current).toBe(78);
    expect(computeAttribute(spec('bjj.grappling'), [belt], NOW).current).toBeNull();
  });

  it('absolute lift load feeds the strength specialization, not the core attribute', () => {
    const abs = evidence('abs_squat', 180);
    expect(computeAttribute(core('strength'), [abs], NOW).current).toBeNull();
    expect(computeAttribute(spec('strength.maximum_strength'), [abs], NOW).current).toBe(77);
  });
});

describe('power', () => {
  const attrsFrom = (ev: Evidence[]) => [...CORE_ATTRIBUTES, ...SPECIALIZATION_ATTRIBUTES].map((d) => computeAttribute(d, ev, NOW));
  const power = (ev: Evidence[], lifestyleIndex = 25, mode: 'current' | 'peak' = 'current') =>
    computePower({ attributes: attrsFrom(ev), lifestyleIndex }, mode);

  it('an unassessed athlete sits at the documented baseline', () => {
    const p = power([]);
    expect(p.physicalIndex).toBe(PRIOR_SCORE);
    expect(p.specializationIndex).toBe(PRIOR_SCORE);
    // 0.45 × 10 + 0.40 × 10 + 0.15 × 25 = 12.25
    expect(p.overall).toBe(1225);
    expect(p.confidenceLevel).toBe('none');
  });

  it('reproduces the documented formula on an explicit case', () => {
    // One verified 5 km (score 56, confidence 1.0 on the indicator).
    const p = power([evidence('run_5k', 1380, { source: 'verified_competition' })]);
    // endurance: value 56, coverage 0.4 → confidence 1 × (0.6 + 0.4 × 0.4) = 0.76
    const endurance = 10 + (56 - 10) * 0.76; // 44.96
    // speed: sustained (trust 0.6) → indicator confidence 0.6, coverage 0.3 → 0.6 × 0.72 = 0.432
    const speed = 10 + (56 - 10) * 0.432; // 29.872
    const physical = ((Math.sqrt(endurance) + Math.sqrt(speed) + 6 * Math.sqrt(10)) / 8) ** 2;
    expect(p.physicalIndex).toBeCloseTo(physical, 1);
    expect(p.physical).toBe(Math.round(physical * 10));
  });

  it('one outstanding attribute cannot compensate for the rest', () => {
    // Same arithmetic mean of effective values, very different shapes.
    const make = (values: number[]): AttributeResult[] =>
      CORE_ATTRIBUTES.map((d, i) => ({
        ...computeAttribute(d, [], NOW),
        current: values[i]!,
        effective: values[i]!,
        peakEffective: values[i]!,
        confidence: 1,
        confidenceLevel: 'established' as const,
      }));
    const balanced = computePower({ attributes: make([50, 50, 50, 50, 50, 50, 50, 50]), lifestyleIndex: 50 });
    const spiky = computePower({ attributes: make([100, 100, 100, 100, 0, 0, 0, 0]), lifestyleIndex: 50 });
    const oneTrick = computePower({ attributes: make([100, 43, 43, 43, 43, 43, 43, 42]), lifestyleIndex: 50 });
    expect(balanced.physicalIndex).toBe(50);
    expect(spiky.physicalIndex).toBe(25);
    expect(oneTrick.physicalIndex).toBeLessThan(balanced.physicalIndex);
  });

  it('weighs evidence by confidence: the same score counts less when self-reported', () => {
    const tested = power([evidence('vertical_jump', 60)]);
    const claimed = power([evidence('vertical_jump', 60, { source: 'self_reported' })]);
    expect(claimed.physical).toBeLessThan(tested.physical);
    expect(claimed.physical).toBeGreaterThan(power([]).physical);
  });

  it('treats a runner and a lifter symmetrically', () => {
    // Equal scores (63) on the dominant indicator of each one's attribute.
    const lifter = power([evidence('e1rm_squat', 120), evidence('e1rm_squat', 120, { daysAgo: 7 })]);
    const runner = power([evidence('run_5k', 1288), evidence('run_5k', 1288, { daysAgo: 7 })]);
    expect(evidence('run_5k', 1288).score).toBeCloseTo(63, 0);
    // The runner's 5 km also informs sustained speed, so the runner is, if anything, ahead.
    expect(runner.physical).toBeGreaterThanOrEqual(lifter.physical);
    expect(Math.abs(runner.physical - lifter.physical)).toBeLessThan(25);
  });

  it('a weightlifter does not receive endurance for lifting', () => {
    const r = computeProgression(
      baseInput({
        evidence: [evidence('e1rm_squat', 200), evidence('e1rm_deadlift', 240), evidence('e1rm_bench', 140)],
        activities: Array.from({ length: 60 }, (_, i) => activity('strength_training', { daysAgo: i * 2, minutes: 90 })),
      }),
    );
    expect(r.attributes.find((a) => a.key === 'strength')!.current).toBeGreaterThan(80);
    expect(r.attributes.find((a) => a.key === 'endurance')!.current).toBeNull();
  });

  it('keeps specialization ratings separate and counts the best in full', () => {
    const p = computePower({
      attributes: attrsFrom([evidence('run_5k', 1140, { source: 'verified_competition' }), evidence('bjj_grappling', 6, { source: 'self_reported' })]),
      lifestyleIndex: 25,
      enrolledDisciplines: ['running', 'bjj'],
    });
    expect(p.specializations.map((s) => s.disciplineKey).slice(0, 2)).toEqual(['running', 'bjj']);
    const [running, bjj] = p.specializations;
    expect(running!.power).toBeGreaterThan(bjj!.power);
    expect(p.specializationIndex).toBeCloseTo(running!.index + 0.25 * (bjj!.index - PRIOR_SCORE), 1);
    expect(p.breakdown.overall.map((t) => t.key)).toEqual(['physical', 'specialization', 'lifestyle']);
  });

  it('rating confidence reflects evidence quality, with a breadth floor', () => {
    const twice = (type: string, raw: number) => [evidence(type, raw), evidence(type, raw, { daysAgo: 9 })];
    // Two core attributes, well tested: still provisional (too narrow to rank).
    expect(power([...twice('t_test', 10.4), ...twice('vertical_jump', 55)]).confidenceLevel).toBe('provisional');
    // Three or more core attributes on repeated standardized tests: rankable.
    const broad = power([...twice('run_5k', 1300), ...twice('vertical_jump', 55), ...twice('t_test', 10.4), ...twice('max_pushups', 40)]);
    expect(['developing', 'established']).toContain(broad.confidenceLevel);
    // The same breadth on self-reports alone is not.
    const claimed = power(['run_5k', 'vertical_jump', 't_test', 'max_pushups'].map((t, i) => evidence(t, [1300, 55, 10.4, 40][i]!, { source: 'self_reported' })));
    expect(claimed.confidenceLevel).toBe('provisional');
    // Nor on results held for review.
    const flagged = power(['run_5k', 'vertical_jump', 't_test', 'max_pushups'].map((t, i) => evidence(t, [1300, 55, 10.4, 40][i]!, { status: 'flagged' })));
    expect(flagged.confidenceLevel).toBe('provisional');
  });

  it('enrolling in extra disciplines without evidence adds nothing', () => {
    const ev = [evidence('run_5k', 1380)];
    const one = computePower({ attributes: attrsFrom(ev), lifestyleIndex: 25, enrolledDisciplines: ['running'] });
    const many = computePower({ attributes: attrsFrom(ev), lifestyleIndex: 25, enrolledDisciplines: ['running', 'bjj', 'cycling', 'swimming'] });
    expect(many.overall).toBe(one.overall);
  });

  it('peak mode uses peak attributes; current mode does not', () => {
    const ev = [evidence('e1rm_squat', 200, { daysAgo: 400 }), evidence('e1rm_squat', 120, { daysAgo: 2 })];
    expect(power(ev, 25, 'peak').physical).toBeGreaterThan(power(ev, 25, 'current').physical);
  });
});

describe('activity volume does not buy power', () => {
  const evidenceSet = [evidence('run_5k', 1380), evidence('e1rm_squat', 120)];
  const weeks = (perWeek: number, minutes: number): ActivityRecord[] =>
    Array.from({ length: 8 }, (_, w) => Array.from({ length: perWeek }, (_, d) => activity('hiit', { daysAgo: w * 7 + d, minutes }))).flat();

  it('training 7 days a week scores no higher than 3 days a week', () => {
    const three = computeProgression(baseInput({ evidence: evidenceSet, activities: weeks(3, 45) }));
    const seven = computeProgression(baseInput({ evidence: evidenceSet, activities: weeks(7, 45) }));
    const discipline = (r: typeof three) => r.attributes.find((a) => a.key === 'discipline')!.current;
    expect(discipline(three)).toBe(100);
    expect(discipline(seven)).toBe(100);
    expect(seven.power.physical).toBe(three.power.physical);
    // Seven straight days a week actually costs Recovery Habits.
    expect(seven.power.overall).toBeLessThanOrEqual(three.power.overall);
  });

  it('longer sessions do not raise power either', () => {
    const short = computeProgression(baseInput({ evidence: evidenceSet, activities: weeks(3, 30) }));
    const long = computeProgression(baseInput({ evidence: evidenceSet, activities: weeks(3, 240) }));
    expect(long.power.overall).toBe(short.power.overall);
  });
});

describe('lifestyle', () => {
  it('scores sleep highest inside the 7–9 h band, lower on both sides', () => {
    expect(sleepDurationScore(8)).toBe(1);
    expect(sleepDurationScore(7)).toBe(1);
    expect(sleepDurationScore(5.5)).toBe(0.5);
    expect(sleepDurationScore(4)).toBe(0);
    expect(sleepDurationScore(10.5)).toBe(0.5);
  });

  it('rest days cost nothing', () => {
    const acts = Array.from({ length: 8 }, (_, w) => [0, 2, 4].map((d) => activity('running', { daysAgo: w * 7 + d }))).flat();
    const r = computeLifestyle(acts, TODAY, MALE_80, NOW);
    expect(r.attributes.find((a) => a.key === 'discipline')!.current).toBe(100);
    // Rest pattern is perfect; no deliberate recovery sessions logged → 50.
    expect(r.attributes.find((a) => a.key === 'recovery_habits')!.current).toBe(50);
  });

  it('does not penalise a newcomer for the weeks before they started', () => {
    const acts = [0, 2, 4].map((d) => activity('running', { daysAgo: d }));
    const d = computeLifestyle(acts, TODAY, MALE_80, NOW).attributes.find((a) => a.key === 'discipline')!;
    expect(d.current).toBe(100);
    expect(d.confidenceLevel).toBe('provisional');
  });

  it('nutrition consistency rewards logging and hydration, never eating less', () => {
    const light = Array.from({ length: 20 }, (_, i) => activity('nutrition', { daysAgo: i, minutes: 0, metrics: { meals: [{ name: 'Meal', items: [{ name: 'Salad', kcal: 200 }] }] } }));
    const hearty = Array.from({ length: 20 }, (_, i) => activity('nutrition', { daysAgo: i, minutes: 0, metrics: { meals: [{ name: 'Meal', items: [{ name: 'Stew', kcal: 900 }] }] } }));
    const value = (a: ActivityRecord[]) => computeLifestyle(a, TODAY, MALE_80, NOW).attributes.find((x) => x.key === 'nutrition_consistency')!.current;
    expect(value(light)).toBe(value(hearty));
  });

  it('is empty, not zero, without data', () => {
    const r = computeLifestyle([], TODAY, MALE_80, NOW);
    expect(r.attributes.every((a) => a.current === null)).toBe(true);
    expect(r.index).toBe(25);
  });
});

describe('rediscovery', () => {
  const history = Array.from({ length: 80 }, (_, i) => activity('bjj', { daysAgo: 300 + i * 3, minutes: 90 })); // 120 h, ended 300 days ago

  it('opens when returning to a discipline after a long break', () => {
    const back = [activity('bjj', { daysAgo: 5, minutes: 60 })];
    const states = computeRediscovery(computeMastery([...history, ...back]), [{ key: 'bjj', isPrimary: true }], TODAY);
    const bjj = states.find((s) => s.disciplineKey === 'bjj')!;
    expect(bjj.active).toBe(true);
    expect(bjj.xpMultiplier).toBe(1.2); // Adept tier (100 h+)
    expect(bjj.gapDays).toBeGreaterThanOrEqual(90);
  });

  it('closes after 28 days and never opens without a break', () => {
    const long = computeRediscovery(computeMastery([...history, activity('bjj', { daysAgo: 40 })]), [], TODAY);
    expect(long.find((s) => s.disciplineKey === 'bjj')!.active).toBe(false);
    const steady = computeRediscovery(computeMastery(Array.from({ length: 30 }, (_, i) => activity('bjj', { daysAgo: i * 3, minutes: 90 }))), [], TODAY);
    expect(steady.find((s) => s.disciplineKey === 'bjj')!.active).toBe(false);
  });

  it('recognises declared prior experience on the first sessions', () => {
    const states = computeRediscovery(computeMastery([activity('swimming', { daysAgo: 2 })]), [{ key: 'swimming', isPrimary: false, declaredYears: 5 }], TODAY);
    expect(states.find((s) => s.disciplineKey === 'swimming')).toMatchObject({ active: true, xpMultiplier: 1.2 });
  });

  it('grants no physical performance: attributes are identical with and without it', () => {
    const back = [activity('bjj', { daysAgo: 5, minutes: 60 })];
    const withHistory = computeProgression(baseInput({ activities: [...history, ...back], disciplines: [{ key: 'bjj', isPrimary: true }] }));
    const without = computeProgression(baseInput({ activities: back, disciplines: [{ key: 'bjj', isPrimary: true }] }));
    expect(withHistory.rediscovery.find((r) => r.disciplineKey === 'bjj')!.active).toBe(true);
    expect(withHistory.power.physical).toBe(without.power.physical);
    expect(withHistory.power.specializations[0]!.power).toBe(without.power.specializations[0]!.power);
    // …but the history itself is recognised.
    expect(withHistory.disciplineMastery[0]).toMatchObject({ disciplineKey: 'bjj', tier: 'Adept' });
  });
});

describe('changing sport (bodybuilder → marathon runner)', () => {
  const liftingYears = [
    evidence('e1rm_squat', 190, { daysAgo: 500 }),
    evidence('e1rm_bench', 140, { daysAgo: 500 }),
    evidence('e1rm_deadlift', 230, { daysAgo: 480 }),
    evidence('e1rm_squat', 195, { daysAgo: 470 }),
  ];
  const liftingSessions = Array.from({ length: 150 }, (_, i) => activity('strength_training', { daysAgo: 420 + i * 2, minutes: 80 }));
  const runningNow = [
    evidence('run_10k', 2700, { daysAgo: 20 }),
    evidence('run_half_marathon', 5900, { daysAgo: 6, source: 'verified_competition' }),
    evidence('e1rm_squat', 130, { daysAgo: 4 }),
    evidence('e1rm_bench', 95, { daysAgo: 4 }),
  ];
  const runs = Array.from({ length: 60 }, (_, i) => activity('running', { daysAgo: i * 3, minutes: 55, metrics: { distanceKm: 10 } }));

  const result = computeProgression(
    baseInput({
      evidence: [...liftingYears, ...runningNow],
      activities: [...liftingSessions, ...runs],
      disciplines: [{ key: 'running', isPrimary: true }, { key: 'strength', isPrimary: false }],
      totalXp: 40_000,
    }),
  );
  const attr = (k: string) => result.attributes.find((a) => a.key === k)!;

  it('current strength reflects today, peak strength is preserved', () => {
    expect(attr('strength').current!).toBeLessThan(attr('strength').peak!);
    expect(attr('strength').peak!).toBeGreaterThan(80);
    expect(attr('strength').current!).toBeLessThan(72);
  });

  it('endurance has risen with new evidence', () => {
    expect(attr('endurance').current!).toBeGreaterThan(55);
  });

  it('historical mastery in the old discipline remains', () => {
    const strength = result.disciplineMastery.find((d) => d.disciplineKey === 'strength')!;
    expect(strength.hours).toBe(200);
    expect(strength.tier).toBe('Adept');
  });

  it('rank is judged on peak capability, current standing on current capability', () => {
    expect(result.rank.rankPower).toBeGreaterThan(result.power.overall);
  });

  it('is deterministic', () => {
    const again = computeProgression(
      baseInput({
        evidence: [...liftingYears, ...runningNow],
        activities: [...liftingSessions, ...runs],
        disciplines: [{ key: 'running', isPrimary: true }, { key: 'strength', isPrimary: false }],
        totalXp: 40_000,
      }),
    );
    expect(again).toEqual(result);
  });
});
