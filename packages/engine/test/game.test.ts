import { describe, expect, it } from 'vitest';
import { APPEARANCE_OPTIONS, DEFAULT_APPEARANCE, invalidAppearanceFields, LEGACY_OUTFITS, normalizeAppearance } from '../src/config/appearance.js';
import { computeAttribute } from '../src/attributes/compute.js';
import { CORE_ATTRIBUTES } from '../src/config/attributes.js';
import { RANKS } from '../src/config/ranks.js';
import { RACES } from '../src/config/races.js';
import { XP_RULES } from '../src/config/xp.js';
import { conditionMet, DEFAULT_ACHIEVEMENTS, newlyUnlocked, noLongerEarned, type AchievementFacts } from '../src/content/achievements.js';
import { correctedImportType, correctedPlatformType, sourceAppName } from '../src/activities/sourceApps.js';
import { DEFAULT_QUESTS } from '../src/content/quests.js';
import { DEFAULT_HEROES, DEFAULT_LORE, DEFAULT_UNIVERSES } from '../src/content/world.js';
import { canEvolve, classAffinities, evolutionOptions, evolutionPath } from '../src/evolution/eligibility.js';
import { ascentRate, cappedActiveDays, cappedDisciplineMinutes, isRankable, percentile } from '../src/fairness/compare.js';
import { estimatePotential, weeklyTrend } from '../src/potential/estimate.js';
import { computeProgression } from '../src/progression.js';
import { evaluateObjective, questSafetyIssues, questWindow, type QuestDefinition } from '../src/quests/evaluate.js';
import { disciplineShift } from '../src/reassessment/triggers.js';
import type { ActivityRecord, AttributeResult, Evidence, ProgressionInput } from '../src/types.js';
import { isoWeekKey, weekStart } from '../src/util/math.js';
import { assessmentXpDue, computeDayXp, levelFromXp, xpForLevel, xpToAdvance } from '../src/xp/compute.js';
import { activity, daysAgo, evidence, MALE_80, NOW, TODAY } from './helpers.js';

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
const total = (awards: { amount: number }[]) => awards.reduce((s, a) => s + a.amount, 0);
const dayXp = (activities: ActivityRecord[], rediscovery?: Record<string, number>) => computeDayXp({ activities, profile: MALE_80, rediscovery });

describe('XP', () => {
  it('pays per credited minute: 45 min of strength training = 72 XP', () => {
    const awards = dayXp([activity('strength_training', { minutes: 45 })]);
    expect(awards).toHaveLength(1);
    expect(awards[0]!.amount).toBe(72); // 45 × 1.6
  });

  it('stops paying beyond the per-session cap', () => {
    const ninety = total(dayXp([activity('running', { minutes: 90 })]));
    const fiveHours = total(dayXp([activity('running', { minutes: 300 })]));
    expect(ninety).toBe(135);
    expect(fiveHours).toBe(135);
  });

  it('second session earns half, third and later earn nothing', () => {
    const awards = dayXp([
      activity('running', { hour: 6, minutes: 40 }),
      activity('strength_training', { hour: 12, minutes: 40 }),
      activity('hiit', { hour: 18, minutes: 40 }),
      activity('cycling', { hour: 20, minutes: 40 }),
    ]);
    expect(awards.map((a) => a.amount)).toEqual([60, 32, 0, 0]);
  });

  it('enforces the daily activity cap', () => {
    const awards = dayXp([
      activity('hiit', { hour: 6, minutes: 60, metrics: { rpe: 10 } }),
      activity('running', { hour: 10, minutes: 90, metrics: { rpe: 10 } }),
      activity('walking', { hour: 14, minutes: 120 }),
      activity('mobility', { hour: 16, minutes: 45 }),
      activity('stretching', { hour: 18, minutes: 30 }),
    ]);
    expect(total(awards)).toBeLessThanOrEqual(XP_RULES.dailyActivityCap);
  });

  it('flagged, rejected and duplicate activities earn nothing', () => {
    const awards = dayXp([
      activity('running', { status: 'flagged' }),
      activity('running', { status: 'rejected', hour: 10 }),
      activity('running', { status: 'duplicate', hour: 12 }),
    ]);
    expect(total(awards)).toBe(0);
  });

  it('entries logged more than a week late are kept but unpaid', () => {
    const awards = dayXp([activity('running', { minutes: 40, loggedDaysLater: 9 })]);
    expect(awards[0]!.amount).toBe(0);
    expect(awards[0]!.reason).toMatch(/7 days/);
    // Imported history is not "backdated by the user".
    expect(total(dayXp([activity('running', { minutes: 40, loggedDaysLater: 9, source: 'apple_health' })]))).toBe(60);
  });

  it('rewards a healthy night more than a short one, and never rewards sleeping less', () => {
    const healthy = total(dayXp([activity('sleep', { minutes: 8 * 60 })]));
    const short = total(dayXp([activity('sleep', { minutes: 5 * 60 })]));
    const veryShort = total(dayXp([activity('sleep', { minutes: 3 * 60 })]));
    expect(healthy).toBe(20);
    expect(short).toBe(8);
    expect(veryShort).toBe(8);
  });

  it('pays the hydration goal once, when the target is crossed', () => {
    // 80 kg × 30 ml = 2400 ml
    const awards = dayXp([
      activity('hydration', { hour: 8, minutes: 0, metrics: { waterMl: 1000 } }),
      activity('hydration', { hour: 12, minutes: 0, metrics: { waterMl: 1000 } }),
      activity('hydration', { hour: 16, minutes: 0, metrics: { waterMl: 1000 } }),
      activity('hydration', { hour: 20, minutes: 0, metrics: { waterMl: 1000 } }),
    ]);
    expect(awards).toHaveLength(1);
    expect(awards[0]!.amount).toBe(10);
  });

  it('caps lifestyle XP per day', () => {
    const awards = dayXp([
      activity('sleep', { minutes: 8 * 60, hour: 0 }),
      activity('nutrition', { minutes: 0, hour: 9, metrics: { meals: [{ name: 'Breakfast' }], waterMl: 2500 } }),
      activity('recovery', { minutes: 20, hour: 10 }),
      activity('habit', { minutes: 0, hour: 11, metrics: { label: 'Read' } }),
      activity('habit', { minutes: 0, hour: 12, metrics: { label: 'Journal' } }),
      activity('habit', { minutes: 0, hour: 13, metrics: { label: 'Third' } }),
    ]);
    const habit = awards.filter((a) => a.kind === 'habit');
    expect(total(habit)).toBe(XP_RULES.lifestyle.dailyCap);
  });

  it('applies the rediscovery multiplier, bounded', () => {
    const base = total(dayXp([activity('bjj', { minutes: 60 })]));
    const boosted = total(dayXp([activity('bjj', { minutes: 60 })], { bjj: 1.2 }));
    const abused = total(dayXp([activity('bjj', { minutes: 60 })], { bjj: 5 }));
    expect(base).toBe(96);
    expect(boosted).toBe(115);
    expect(abused).toBe(Math.round(96 * 1.3));
  });

  it('deleting an activity lowers the recomputed day total', () => {
    const a = activity('running', { hour: 6, minutes: 40 });
    const b = activity('strength_training', { hour: 12, minutes: 40 });
    expect(total(dayXp([a, b]))).toBe(92);
    expect(total(dayXp([b]))).toBe(64); // b becomes the first session and is paid in full
    expect(total(dayXp([]))).toBe(0);
  });

  it('follows the documented level curve', () => {
    expect(xpToAdvance(1)).toBe(100);
    expect(xpToAdvance(2)).toBe(260);
    expect(xpToAdvance(10)).toBe(2510);
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(3)).toBe(360);
    expect(levelFromXp(0)).toMatchObject({ level: 1, xpIntoLevel: 0, xpForNextLevel: 100 });
    expect(levelFromXp(99).level).toBe(1);
    expect(levelFromXp(100).level).toBe(2);
    expect(levelFromXp(359).level).toBe(2);
    expect(levelFromXp(360)).toMatchObject({ level: 3, xpIntoLevel: 0 });
    expect(levelFromXp(-50).level).toBe(1);
    expect(levelFromXp(1e12).level).toBe(XP_RULES.level.max);
  });

  it('pays assessment XP once per cooldown', () => {
    expect(assessmentXpDue(null, NOW)).toBe(true);
    expect(assessmentXpDue(daysAgo(10), NOW)).toBe(false);
    expect(assessmentXpDue(daysAgo(29), NOW)).toBe(true);
  });
});

describe('ranks', () => {
  it('XP alone never earns a rank', () => {
    const r = computeProgression(baseInput({ totalXp: 5_000_000 }));
    expect(r.level.level).toBeGreaterThan(50);
    expect(r.rank.rankKey).toBe('dormant');
    expect(r.rank.next!.requirements.find((c) => c.key === 'level')!.met).toBe(true);
    expect(r.rank.next!.requirements.find((c) => c.key === 'rank_power')!.met).toBe(false);
  });

  it('capability alone is not enough either: the level requirement holds', () => {
    const strong: Evidence[] = [
      evidence('e1rm_squat', 160), evidence('run_5k', 1200), evidence('vertical_jump', 60), evidence('t_test', 10), evidence('sit_and_reach', 20),
      evidence('max_pullups', 15), evidence('sprint_100m', 12.5), evidence('single_leg_balance', 60),
    ];
    const lowLevel = computeProgression(baseInput({ evidence: strong, totalXp: 0 }));
    const highLevel = computeProgression(baseInput({ evidence: strong, totalXp: 60_000 }));
    expect(lowLevel.rank.rankKey).toBe('dormant');
    expect(highLevel.rank.rankIndex).toBeGreaterThan(lowLevel.rank.rankIndex);
  });

  it('standardized-test requirements count distinct standardized types only', () => {
    const derived = computeProgression(
      baseInput({
        totalXp: 60_000,
        evidence: [
          evidence('run_5k', 1100, { source: 'manual_activity' }), evidence('e1rm_squat', 180, { source: 'workout_record' }),
          evidence('vertical_jump', 65, { source: 'self_reported' }), evidence('t_test', 9.8, { source: 'self_reported' }),
        ],
      }),
    );
    const check = derived.rank.next?.requirements.find((c) => c.key === 'standardized_assessments');
    if (check) expect(check.current).toBe(0);
    expect(derived.rank.rankIndex).toBeLessThan(RANKS.findIndex((r) => r.key === 'ridgewalker'));
  });

  it('thresholds are strictly increasing and the top rank is not reachable from the baseline', () => {
    for (let i = 1; i < RANKS.length; i++) {
      expect(RANKS[i]!.requirements.minRankPower).toBeGreaterThan(RANKS[i - 1]!.requirements.minRankPower);
      expect(RANKS[i]!.requirements.minLevel).toBeGreaterThan(RANKS[i - 1]!.requirements.minLevel);
    }
    expect(RANKS[1]!.requirements.minRankPower).toBeGreaterThan(computeProgression(baseInput()).power.overall);
  });

  it('a rank earned on peak capability is not lost when current capability declines', () => {
    const peakYears = [
      evidence('e1rm_squat', 180, { daysAgo: 300 }), evidence('e1rm_squat', 180, { daysAgo: 290 }),
      evidence('run_5k', 1200, { daysAgo: 300 }), evidence('run_5k', 1210, { daysAgo: 290 }),
      evidence('vertical_jump', 60, { daysAgo: 300 }), evidence('t_test', 10, { daysAgo: 300 }),
    ];
    const then = computeProgression(baseInput({ evidence: peakYears, totalXp: 30_000 }));
    const now = computeProgression(baseInput({ evidence: [...peakYears, evidence('e1rm_squat', 110, { daysAgo: 2 }), evidence('run_5k', 1700, { daysAgo: 2 })], totalXp: 30_000 }));
    expect(now.power.overall).not.toBe(then.power.overall);
    expect(now.rank.rankIndex).toBeGreaterThanOrEqual(then.rank.rankIndex);
  });

  it('removing the evidence a rank rested on removes the rank', () => {
    const ev = [evidence('e1rm_squat', 180), evidence('e1rm_squat', 180, { daysAgo: 9 }), evidence('run_5k', 1200), evidence('run_5k', 1200, { daysAgo: 9 }), evidence('vertical_jump', 60)];
    const withEvidence = computeProgression(baseInput({ evidence: ev, totalXp: 30_000 }));
    const without = computeProgression(baseInput({ evidence: [], totalXp: 30_000 }));
    expect(withEvidence.rank.rankIndex).toBeGreaterThan(0);
    expect(without.rank.rankKey).toBe('dormant');
  });
});

describe('potential', () => {
  it('is "uncharted" until enough is assessed and always carries its disclaimer', () => {
    const r = computeProgression(baseInput({ evidence: [evidence('run_5k', 1380)] }));
    expect(r.potential.band).toBe('uncharted');
    expect(r.potential.disclaimer).toMatch(/not a genetic limit/);
    expect(r.potential.score).toBeGreaterThanOrEqual(0);
    expect(r.potential.score).toBeLessThanOrEqual(100);
  });

  it('fits the recent trend and projects it, within bounds', () => {
    const history = [0, 1, 2, 3, 4, 5].map((w) => ({ at: daysAgo((5 - w) * 7), overall: 2000 + w * 40 }));
    expect(weeklyTrend(history, NOW)).toBeCloseTo(40, 1);
    expect(weeklyTrend(history.slice(0, 2), NOW)).toBeNull();

    const core = CORE_ATTRIBUTES.map((d) => computeAttribute(d, [evidence('run_5k', 1380), evidence('e1rm_squat', 120), evidence('vertical_jump', 50)], NOW));
    const power = computeProgression(baseInput({ evidence: [evidence('run_5k', 1380)] })).power;
    const p = estimatePotential({ power, coreAttributes: core, disciplineValue: 100, totalMasteryHours: 50, powerHistory: history, now: NOW });
    expect(p.projectedOverall).toBe(power.overall + 480);
    const wild = estimatePotential({ power, coreAttributes: core, disciplineValue: 100, totalMasteryHours: 50, powerHistory: history.map((h, i) => ({ ...h, overall: 1000 + i * 900 })), now: NOW });
    expect(wild.projectedOverall).toBe(power.overall + 1500);
  });

  it('newer athletes have more estimated room than long-trained ones', () => {
    const core = CORE_ATTRIBUTES.map((d) => computeAttribute(d, [evidence('run_5k', 1380), evidence('e1rm_squat', 120), evidence('vertical_jump', 50)], NOW));
    const power = computeProgression(baseInput()).power;
    const novice = estimatePotential({ power, coreAttributes: core, disciplineValue: 80, totalMasteryHours: 10, powerHistory: [], now: NOW });
    const veteran = estimatePotential({ power, coreAttributes: core, disciplineValue: 80, totalMasteryHours: 3000, powerHistory: [], now: NOW });
    expect(novice.score).toBeGreaterThan(veteran.score);
  });
});

describe('evolutions and classes', () => {
  const facts = (over = {}) => ({
    level: 1, rankIndex: 0, coreAttributes: CORE_ATTRIBUTES.map((d) => computeAttribute(d, [], NOW)), bestSpecializationPower: 100, maxDisciplineMasteryHours: 0, lifestyleIndex: 25, ...over,
  });
  const withPeaks = (peaks: Record<string, number>): AttributeResult[] =>
    CORE_ATTRIBUTES.map((d) => ({ ...computeAttribute(d, [], NOW), peak: peaks[d.key] ?? null, current: peaks[d.key] ?? null }));

  it('everyone starts human with one way forward', () => {
    const options = evolutionOptions('human', facts());
    expect(options.map((o) => o.raceKey)).toEqual(['wakened']);
    expect(options[0]!.eligible).toBe(false);
  });

  it('Wakened requires level, rank and assessed attributes', () => {
    const ready = facts({ level: 6, rankIndex: 2, coreAttributes: withPeaks({ strength: 30, endurance: 40 }) });
    expect(evolutionOptions('human', ready)[0]!.eligible).toBe(true);
    expect(canEvolve('human', 'wakened', ready, null, NOW).allowed).toBe(true);
    expect(canEvolve('human', 'wakened', facts({ level: 50 }), null, NOW).allowed).toBe(false);
    expect(canEvolve('human', 'solari', ready, null, NOW).allowed).toBe(false);
  });

  it('Attuned forms follow the attribute actually developed', () => {
    const lifter = facts({ level: 20, rankIndex: 4, coreAttributes: withPeaks({ strength: 70, explosiveness: 40 }) });
    const options = evolutionOptions('wakened', lifter);
    expect(options.find((o) => o.raceKey === 'stoneblood')!.eligible).toBe(true);
    expect(options.find((o) => o.raceKey === 'galeborn')!.eligible).toBe(false);
  });

  it('no form is a dead end: Attuned forms can re-attune, after a cooldown', () => {
    const both = facts({ level: 20, rankIndex: 4, coreAttributes: withPeaks({ strength: 70, endurance: 70 }) });
    expect(evolutionOptions('stoneblood', both).map((o) => o.raceKey)).toEqual(expect.arrayContaining(['galeborn', 'solari', 'nocturne']));
    expect(canEvolve('stoneblood', 'galeborn', both, daysAgo(10), NOW)).toMatchObject({ allowed: false, reattunement: true });
    expect(canEvolve('stoneblood', 'galeborn', both, daysAgo(70), NOW)).toMatchObject({ allowed: true, reattunement: true });
  });

  it('the full path shows every profile and its requirements, not only the next step', () => {
    const lifter = facts({ level: 20, rankIndex: 4, coreAttributes: withPeaks({ strength: 70 }) });
    const path = evolutionPath('human', lifter);
    expect(path.map((s) => s.raceKey)).toEqual(RACES.filter((r) => r.stage > 0).map((r) => r.key));
    const strength = path.find((s) => s.raceKey === 'stoneblood')!;
    expect(strength.reachable).toBe(false);
    expect(strength.requirements.length).toBeGreaterThan(0);
    expect(strength.requirements.find((r) => r.key === 'attribute:strength')!.met).toBe(true);
    // Reachable steps match the options exactly, so notifications and the evolve gate stay unchanged.
    const reachable = path.filter((s) => s.reachable).map(({ reachable: _r, ...o }) => o);
    expect(reachable).toEqual(evolutionOptions('human', lifter));
  });

  it('every non-human race is reachable from another race', () => {
    for (const race of RACES.filter((r) => r.stage > 0)) {
      expect(race.from.length, race.key).toBeGreaterThan(0);
      for (const f of race.from) expect(RACES.some((r) => r.key === f)).toBe(true);
    }
  });

  it('classes unlock from measured attributes, not from choice', () => {
    const none = classAffinities(CORE_ATTRIBUTES.map((d) => computeAttribute(d, [], NOW)));
    expect(none.every((c) => !c.unlocked)).toBe(true);

    const ev = [evidence('e1rm_squat', 180), evidence('e1rm_squat', 180, { daysAgo: 8 }), evidence('max_pullups', 20), evidence('plank_hold', 300), evidence('vertical_jump', 70), evidence('vertical_jump', 70, { daysAgo: 8 }), evidence('e1rm_snatch', 100)];
    const strong = classAffinities(CORE_ATTRIBUTES.map((d) => computeAttribute(d, ev, NOW)));
    expect(strong[0]!.classKey).toBe('vanguard');
    expect(strong[0]!.unlocked).toBe(true);
    expect(strong.find((c) => c.classKey === 'pathfinder')!.unlocked).toBe(false);
  });

  it('says why a class is still locked: which drivers are tested and what is required', () => {
    const none = classAffinities(CORE_ATTRIBUTES.map((d) => computeAttribute(d, [], NOW)));
    const seer = none.find((c) => c.classKey === 'seer')!;
    expect(seer.drivers.every((d) => d.assessed === false)).toBe(true);
    expect(seer.requirement).toMatchObject({ unlockAffinity: 50, minAssessed: 2, assessed: 0, missingRequired: ['discipline'] });

    const ev = [evidence('e1rm_squat', 180), evidence('e1rm_squat', 180, { daysAgo: 8 }), evidence('vertical_jump', 70), evidence('vertical_jump', 70, { daysAgo: 8 })];
    const vanguard = classAffinities(CORE_ATTRIBUTES.map((d) => computeAttribute(d, ev, NOW))).find((c) => c.classKey === 'vanguard')!;
    expect(vanguard.drivers.filter((d) => d.assessed).map((d) => d.attributeKey).sort()).toEqual(['explosiveness', 'strength']);
    expect(vanguard.requirement!.assessed).toBe(2);
  });

  it('never asks for more assessed drivers than still apply', () => {
    // Explosiveness does not apply: Vanguard rests on Strength alone, so one assessed driver is enough.
    const ev = [evidence('e1rm_squat', 220), evidence('e1rm_squat', 220, { daysAgo: 8 }), evidence('max_pullups', 25), evidence('plank_hold', 300)];
    const vanguard = classAffinities(CORE_ATTRIBUTES.map((d) => computeAttribute(d, ev, NOW)), ['explosiveness']).find((c) => c.classKey === 'vanguard')!;
    expect(vanguard.requirement!.minAssessed).toBe(1);
    expect(vanguard.drivers.map((d) => d.attributeKey)).toEqual(['strength']);
    expect(vanguard.unlocked).toBe(vanguard.affinity >= 40);
  });
});

describe('reassessment', () => {
  it('asks for a retest when evidence is stale, without touching the value', () => {
    const r = computeProgression(baseInput({ evidence: [evidence('run_5k', 1380, { daysAgo: 200 })] }));
    const prompt = r.reassessments.find((p) => p.attributeKey === 'endurance')!;
    expect(prompt.reason).toBe('stale_evidence');
    expect(prompt.suggestedAssessments.length).toBeGreaterThan(0);
    expect(r.attributes.find((a) => a.key === 'endurance')!.current).toBe(56);
  });

  it('detects a significant change of training discipline', () => {
    const lifting = Array.from({ length: 12 }, (_, i) => activity('strength_training', { daysAgo: 30 + i * 4 }));
    const running = Array.from({ length: 10 }, (_, i) => activity('running', { daysAgo: i * 2 }));
    expect(disciplineShift([...lifting, ...running], TODAY)).toBe(1);
    expect(disciplineShift([...lifting, ...Array.from({ length: 8 }, (_, i) => activity('strength_training', { daysAgo: i * 3 }))], TODAY)).toBe(0);

    const r = computeProgression(baseInput({ activities: [...lifting, ...running], evidence: [evidence('e1rm_squat', 150, { daysAgo: 60 })] }));
    expect(r.reassessments.find((p) => p.attributeKey === 'strength')!.reason).toBe('discipline_shift');
  });

  it('honours explicit requests and flags conflicting results first', () => {
    const r = computeProgression(
      baseInput({ evidence: [evidence('run_5k', 1100, { daysAgo: 2 }), evidence('run_5k', 1900, { daysAgo: 12 }), evidence('vertical_jump', 50)], requestedReassessments: ['explosiveness'] }),
    );
    expect(r.reassessments[0]).toMatchObject({ attributeKey: 'explosiveness', reason: 'user_requested' });
    expect(r.reassessments.find((p) => p.attributeKey === 'endurance')!.reason).toBe('conflicting_evidence');
  });

  it('only suggests specialization retests for enrolled disciplines', () => {
    const r = computeProgression(baseInput({ disciplines: [{ key: 'running', isPrimary: true }] }));
    const keys = r.reassessments.map((p) => p.attributeKey);
    expect(keys).toContain('running.aerobic_performance');
    expect(keys.some((k) => k.startsWith('bjj.'))).toBe(false);
  });
});

describe('quests', () => {
  const ctx = (activities: ActivityRecord[], extra = {}) => ({ activities, assessments: [], records: [], profile: MALE_80, ...extra });
  const week = questWindow({ category: 'weekly', key: 'x' }, TODAY);

  it('every default quest passes the safety guardrails', () => {
    for (const q of DEFAULT_QUESTS) expect(questSafetyIssues(q), q.key).toEqual([]);
    expect(new Set(DEFAULT_QUESTS.map((q) => q.key)).size).toBe(DEFAULT_QUESTS.length);
  });

  it('rejects quests that would reward overtraining', () => {
    const base: QuestDefinition = { key: 'bad', category: 'weekly', title: 't', description: 'd', objective: { kind: 'active_days', target: 7 }, reward: { xp: 100 } };
    expect(questSafetyIssues(base).map((i) => i.code)).toContain('no_rest_days');
    expect(questSafetyIssues({ ...base, objective: { kind: 'activity_count', target: 14 } }).map((i) => i.code)).toContain('too_many_sessions');
    expect(questSafetyIssues({ ...base, category: 'daily', objective: { kind: 'activity_minutes', target: 300 } }).map((i) => i.code)).toContain('too_many_minutes');
    expect(questSafetyIssues({ ...base, objective: { kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 200 } }).map((i) => i.code)).toContain('too_much_distance');
    expect(questSafetyIssues({ ...base, reward: { xp: 9999 } }).map((i) => i.code)).toContain('reward_out_of_range');
  });

  it('computes period windows', () => {
    expect(isoWeekKey('2026-11-10')).toBe('2026-W46');
    expect(weekStart('2026-11-10')).toBe('2026-11-09');
    expect(week).toEqual({ periodKey: '2026-W46', start: '2026-11-09', end: '2026-11-15' });
    expect(questWindow({ category: 'monthly', key: 'x' }, TODAY)).toEqual({ periodKey: '2026-11', start: '2026-11-01', end: '2026-11-30' });
    expect(questWindow({ category: 'daily', key: 'x' }, TODAY).periodKey).toBe(TODAY);
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53');
  });

  it('"complete three strength sessions this week"', () => {
    const def = DEFAULT_QUESTS.find((q) => q.key === 'weekly_strength_three')!;
    const sessions = [activity('strength_training', { daysAgo: 0 }), activity('bodyweight_training', { daysAgo: 1 })];
    expect(evaluateObjective(def.objective, week, ctx(sessions))).toEqual({ progress: 2, target: 3, completed: false });
    const done = [...sessions, activity('strength_training', { daysAgo: 1, hour: 18 })];
    expect(evaluateObjective(def.objective, week, ctx(done)).completed).toBe(true);
    // last week's session and a run do not count
    expect(evaluateObjective(def.objective, week, ctx([...sessions, activity('strength_training', { daysAgo: 5 }), activity('running', { daysAgo: 0 })])).progress).toBe(2);
  });

  it('"run 10 kilometres over seven days" and deleting a run lowers progress again', () => {
    const def = DEFAULT_QUESTS.find((q) => q.key === 'weekly_run_10k')!;
    const a = activity('running', { daysAgo: 0, metrics: { distanceKm: 6 } });
    const b = activity('running', { daysAgo: 1, metrics: { distanceKm: 5 } });
    expect(evaluateObjective(def.objective, week, ctx([a, b]))).toMatchObject({ progress: 10, completed: true });
    expect(evaluateObjective(def.objective, week, ctx([a]))).toMatchObject({ progress: 6, completed: false });
  });

  it('only accepted activities count toward quests', () => {
    const def = DEFAULT_QUESTS.find((q) => q.key === 'daily_move')!;
    const day = questWindow(def, TODAY);
    expect(evaluateObjective(def.objective, day, ctx([activity('running', { status: 'flagged' })])).completed).toBe(false);
    expect(evaluateObjective(def.objective, day, ctx([activity('running', { minutes: 10 })])).completed).toBe(false);
    expect(evaluateObjective(def.objective, day, ctx([activity('running', { minutes: 25 })])).completed).toBe(true);
  });

  it('rest-day quests reward resting', () => {
    const def = DEFAULT_QUESTS.find((q) => q.key === 'weekly_rest')!;
    const mondayAndWednesday = [activity('running', { daysAgo: 1 }), activity('running', { daysAgo: 0 })];
    // Week starts Monday 9th; today is Tuesday 10th → no rest day between sessions yet.
    expect(evaluateObjective(def.objective, week, ctx(mondayAndWednesday)).progress).toBe(0);
    const spaced = [activity('running', { daysAgo: 1 }), { ...activity('running'), localDate: '2026-11-12' }, { ...activity('running'), localDate: '2026-11-14' }];
    expect(evaluateObjective(def.objective, week, ctx(spaced))).toMatchObject({ progress: 2, completed: true });
  });

  it('habit quests: sleep band, hydration target, meal logging', () => {
    const day = questWindow({ category: 'daily', key: 'x' }, TODAY);
    expect(evaluateObjective({ kind: 'habit_days', habit: 'sleep_in_band', target: 1 }, day, ctx([activity('sleep', { minutes: 480 })])).completed).toBe(true);
    expect(evaluateObjective({ kind: 'habit_days', habit: 'sleep_in_band', target: 1 }, day, ctx([activity('sleep', { minutes: 300 })])).completed).toBe(false);
    expect(evaluateObjective({ kind: 'habit_days', habit: 'hydration_goal', target: 1 }, day, ctx([activity('hydration', { minutes: 0, metrics: { waterMl: 2400 } })])).completed).toBe(true);
    expect(evaluateObjective({ kind: 'habit_days', habit: 'hydration_goal', target: 1 }, day, ctx([activity('hydration', { minutes: 0, metrics: { waterMl: 1500 } })])).completed).toBe(false);
  });

  it('assessment and personal-record quests read their own ledgers', () => {
    expect(evaluateObjective({ kind: 'assessment_completed', target: 1 }, week, ctx([], { assessments: [{ typeKey: 'run_5k', localDate: TODAY }] })).completed).toBe(true);
    expect(evaluateObjective({ kind: 'assessment_completed', target: 1 }, week, ctx([], { assessments: [{ typeKey: 'run_5k', localDate: '2026-10-01' }] })).completed).toBe(false);
    expect(evaluateObjective({ kind: 'personal_record', recordKeyPrefix: 'e1rm:back_squat', target: 1 }, week, ctx([], { records: [{ key: 'e1rm:back_squat', localDate: TODAY }] })).completed).toBe(true);
  });
});

describe('fair comparison', () => {
  it('ascent rate is relative to each athlete\'s own headroom', () => {
    expect(ascentRate(20, 28)).toBe(0.1);
    expect(ascentRate(70, 73)).toBe(0.1);
    expect(ascentRate(50, 45)).toBe(-0.1);
    expect(ascentRate(100, 100)).toBe(0);
  });

  it('caps what can be accumulated in a rivalry', () => {
    const everyDay = Array.from({ length: 14 }, (_, i) => activity('running', { daysAgo: i, minutes: 300 }));
    expect(cappedActiveDays(everyDay, '2026-10-28', TODAY)).toBe(12);
    expect(cappedDisciplineMinutes(everyDay, 'running', '2026-10-28', TODAY)).toBe(14 * 120);
    expect(cappedDisciplineMinutes(everyDay, 'bjj', '2026-10-28', TODAY)).toBe(0);
  });

  it('only sufficiently evidenced ratings are rankable', () => {
    expect(isRankable('none')).toBe(false);
    expect(isRankable('provisional')).toBe(false);
    expect(isRankable('developing')).toBe(true);
    expect(isRankable('established')).toBe(true);
    expect(percentile(50, [10, 20, 50, 80])).toBe(75);
  });
});

describe('achievements and world content', () => {
  const facts: AchievementFacts = {
    activitiesLogged: 0, activeWeeks: 0, level: 1, rankTier: 1, evolutionStage: 0, standardizedAssessments: 0, personalRecords: 0, questsCompleted: 0,
    disciplinesPractised: 0, maxDisciplineMasteryHours: 0, establishedAttributes: 0, rediscoveryStarted: false, guildMember: false, rivalriesCompleted: 0, rivalriesWon: 0, challengesCompleted: 0,
  };

  it('unlocks on lifetime facts and never twice', () => {
    expect(newlyUnlocked(DEFAULT_ACHIEVEMENTS, facts, new Set())).toEqual([]);
    const active = { ...facts, activeWeeks: 4, guildMember: true, level: 10 };
    expect(newlyUnlocked(DEFAULT_ACHIEVEMENTS, active, new Set())).toEqual(expect.arrayContaining(['four_weeks', 'banner', 'level_10']));
    expect(newlyUnlocked(DEFAULT_ACHIEVEMENTS, active, new Set(['four_weeks', 'banner', 'level_10']))).toEqual([]);
  });

  it('takes back trophies whose records were deleted or changed, but keeps time-based ones', () => {
    const active = { ...facts, activitiesLogged: 1, trainingSessions: 1, activeWeeks: 4, level: 10, beltMarks: 1, beltPromotions: 1, verifiedBelts: 1, guildMember: true };
    const earned = new Set([...newlyUnlocked(DEFAULT_ACHIEVEMENTS, active, new Set()), 'belt_hundred_hours']);
    expect([...earned]).toEqual(expect.arrayContaining(['first_stripe', 'belt_promotion', 'belt_verified', 'four_weeks', 'level_10', 'banner']));
    // Everything deleted and the guild left: record-based trophies go; the guild and belt-hours ones stay.
    const gone = noLongerEarned(DEFAULT_ACHIEVEMENTS, facts, earned);
    expect(gone).toEqual(expect.arrayContaining(['first_stripe', 'belt_promotion', 'belt_verified', 'four_weeks', 'level_10']));
    expect(gone).not.toContain('banner');
    expect(gone).not.toContain('belt_hundred_hours');
    // Rank rests on peak power, which falls only when its evidence goes, so a rank trophy follows it.
    const rankKey = DEFAULT_ACHIEVEMENTS.find((d) => d.condition.kind === 'rank_tier')!.key;
    expect(noLongerEarned(DEFAULT_ACHIEVEMENTS, facts, new Set([rankKey]))).toEqual([rankKey]);
    // Nothing deleted: nothing is taken back.
    expect(noLongerEarned(DEFAULT_ACHIEVEMENTS, active, earned).filter((k) => k !== 'belt_hundred_hours')).toEqual([]);
  });

  it('first session, first test and fifty sessions unlock from the facts, not from a quest claim', () => {
    expect(newlyUnlocked(DEFAULT_ACHIEVEMENTS, { ...facts, activitiesLogged: 1 }, new Set())).toContain('first_step');
    expect(newlyUnlocked(DEFAULT_ACHIEVEMENTS, { ...facts, assessmentsCompleted: 1 }, new Set())).toContain('first_measure');
    expect(newlyUnlocked(DEFAULT_ACHIEVEMENTS, { ...facts, trainingSessions: 49 }, new Set())).not.toContain('fifty_ascents');
    expect(newlyUnlocked(DEFAULT_ACHIEVEMENTS, { ...facts, trainingSessions: 50 }, new Set())).toContain('fifty_ascents');
  });

  it('granted achievements are never unlocked by evaluation', () => {
    expect(conditionMet({ kind: 'granted' }, { ...facts, activitiesLogged: 999 })).toBe(false);
  });

  it('seed content is internally consistent', () => {
    const keys = <T extends { key: string }>(xs: readonly T[]) => new Set(xs.map((x) => x.key)).size === xs.length;
    expect(keys(DEFAULT_ACHIEVEMENTS) && keys(DEFAULT_HEROES) && keys(DEFAULT_UNIVERSES) && keys(DEFAULT_LORE)).toBe(true);
    expect(DEFAULT_UNIVERSES.filter((u) => u.isDefault)).toHaveLength(1);
    for (const h of DEFAULT_HEROES) {
      expect(Object.keys(h.attributes).sort()).toEqual(CORE_ATTRIBUTES.map((a) => a.key).sort());
      expect(RACES.some((r) => r.key === h.raceKey) && RANKS.some((r) => r.key === h.rankKey)).toBe(true);
    }
    for (const q of DEFAULT_QUESTS) {
      if (q.reward.achievementKey) expect(DEFAULT_ACHIEVEMENTS.some((a) => a.key === q.reward.achievementKey)).toBe(true);
    }
  });
});

describe('appearance', () => {
  it('maps retired medieval outfit keys to their contemporary replacements', () => {
    expect(normalizeAppearance({ outfit: 'warden', build: 'broad' })).toEqual({ outfit: 'training', build: 'broad', presentation: 'masculine' });
    expect(normalizeAppearance({ outfit: 'city' })).toEqual({ outfit: 'city', presentation: 'masculine' });
    expect(invalidAppearanceFields(normalizeAppearance({ ...DEFAULT_APPEARANCE, outfit: 'adept' }))).toEqual([]);
  });

  it('defaults to a contemporary outfit that exists', () => {
    expect(invalidAppearanceFields(DEFAULT_APPEARANCE)).toEqual([]);
    expect(Object.values(LEGACY_OUTFITS).every((key) => APPEARANCE_OPTIONS.outfit.some((o) => o.key === key))).toBe(true);
  });
});

describe('imported source apps', () => {
  it('names the apps behind Health Connect records', () => {
    expect(sourceAppName('com.garmin.android.apps.connectmobile')).toBe('Garmin Connect');
    expect(sourceAppName('com.strava')).toBe('Strava');
    expect(sourceAppName('com.example.android.runbuddy')).toBe('Example');
    expect(sourceAppName('Strava')).toBe('Strava'); // Apple Health already gives a name
    expect(sourceAppName(null)).toBeNull();
  });

  it("reads Strava's FOOTBALL_AMERICAN as soccer, and repairs imports from older builds", () => {
    expect(correctedPlatformType('FOOTBALL_AMERICAN', 'com.strava')).toBe('SOCCER');
    expect(correctedPlatformType('FOOTBALL_AMERICAN', 'com.garmin.android.apps.connectmobile')).toBe('FOOTBALL_AMERICAN');
    expect(correctedImportType({ typeKey: 'other_sport', sourceApp: 'com.strava', label: 'football american' })).toBe('football');
    expect(correctedImportType({ typeKey: 'other_sport', sourceApp: 'com.strava', label: 'Evening match' })).toBeNull();
    expect(correctedImportType({ typeKey: 'running', sourceApp: 'com.strava', label: null })).toBeNull();
  });
});
