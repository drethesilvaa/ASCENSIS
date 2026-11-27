import { describe, expect, it } from 'vitest';
import {
  hubForDiscipline, hybridSummary, publicHybrid, publicRunning, publicStrength, runningSummary, strengthSummary, weekOf,
  type LiftSessionItem, type RunItem,
} from '../src/index.js';

const TODAY = '2026-11-25';
const lift = (id: string, localDate: string, sets: [string, number, number][], typeKey = 'strength_training'): LiftSessionItem => ({
  id, localDate, startedAt: `${localDate}T18:00:00.000Z`, durationSec: 3600, typeKey,
  sets: sets.map(([exerciseKey, weightKg, reps]) => ({ exerciseKey, weightKg, reps, isWarmup: false })),
});
const run = (id: string, localDate: string, km: number | null, sec: number): RunItem => ({ id, localDate, startedAt: `${localDate}T07:00:00.000Z`, durationSec: sec, distanceKm: km });

describe('hubs', () => {
  it('maps disciplines to hubs', () => {
    expect(hubForDiscipline('strength')).toBe('strength');
    expect(hubForDiscipline('football')).toBeNull();
    expect(weekOf('2026-11-25')).toBe('2026-11-23');
  });
});

describe('strengthSummary', () => {
  const items = [
    lift('a', '2026-09-10', [['back_squat', 100, 5], ['bench_press', 80, 5], ['deadlift', 140, 5]]),
    lift('b', '2026-10-12', [['back_squat', 110, 5], ['bench_press', 85, 3]]),
    lift('c', '2026-11-03', [['deadlift', 160, 5], ['bench_press', 85, 5]]),
    { ...lift('d', '2026-11-20', []), sets: [] },
    { ...lift('w', '2026-11-21', [['back_squat', 300, 1]]), assisted: true },
  ];
  const s = strengthSummary(items, 80, TODAY);

  it('totals the best estimated 1RMs and relative strength', () => {
    expect(s.total.squat).toBeCloseTo(128.3, 1);
    expect(s.total.deadlift).toBeCloseTo(186.7, 1);
    expect(s.total.sum).toBeCloseTo(128.3 + 99.2 + 186.7, 0);
    expect(s.relative).toBeCloseTo(s.total.sum! / 80, 2);
  });
  it('ignores assisted sets for bests and nudges lifting sessions with no sets', () => {
    expect(s.total.squat).toBeLessThan(200);
    expect(s.waitingForSets.map((w) => w.id)).toEqual(['d']);
  });
  it('counts PRs only when a previous best is beaten, and picks the lift of the month', () => {
    expect(s.thisMonth.prs).toBe(2);
    expect(s.liftOfTheMonth?.key).toBe('deadlift');
    expect(s.liftOfTheMonth?.gainKg).toBeCloseTo(186.7 - 163.3, 0);
    expect(s.lifts.find((l) => l.key === 'back_squat')?.months).toHaveLength(6);
  });
  it('dates milestones and gives progress on the rest', () => {
    expect(s.milestones.find((m) => m.key === 'squat_100')).toMatchObject({ reached: true, reachedOn: '2026-09-10' });
    // 140 kg × 5 already estimates past 2 × 80 kg.
    expect(s.milestones.find((m) => m.key === 'deadlift_2bw')).toMatchObject({ reached: true, reachedOn: '2026-09-10' });
    expect(s.milestones.find((m) => m.key === 'deadlift_200')).toMatchObject({ reached: false });
    const m500 = s.milestones.find((m) => m.key === 'total_500')!;
    expect(m500.reached).toBe(false);
    expect(m500.progress).toBeGreaterThan(0.8);
  });
  it('leaves bodyweight milestones out without a bodyweight', () => {
    expect(strengthSummary(items, null, TODAY).milestones.some((m) => m.key.includes('bw'))).toBe(false);
  });
  it('never shows friends bodyweight or anything that reveals it', () => {
    const pub = publicStrength(s);
    const text = JSON.stringify(pub);
    expect(text).not.toMatch(/bodyweight|relative|_bw|2bw|"80"/i);
    expect(pub.milestones.every((m) => !m.key.includes('bw'))).toBe(true);
    expect(pub.total.sum).toBe(s.total.sum);
  });
});

describe('runningSummary', () => {
  const runs = [
    run('a', '2026-08-01', 5, 1740),
    run('b', '2026-10-01', 10.2, 3060),
    run('c', '2026-11-10', 5, 1480),
    run('d', '2026-11-18', null, 1800),
  ];
  const s = runningSummary(runs, TODAY);

  it('totals runs and keeps the best time per distance', () => {
    expect(s).toMatchObject({ runs: 4, km: 20.2, thisMonth: { runs: 2, km: 5 } });
    // The 10.2 km run converts down to a faster 5 km than the 5 km run itself, as records do.
    expect(s.bests.find((b) => b.key === 'run:5k')!.on).toBe('2026-10-01');
    expect(s.bests.find((b) => b.key === 'run:5k')!.sec).toBeLessThan(1480);
    expect(s.bests.find((b) => b.key === 'run:10k')!.sec).toBeLessThan(3060);
    expect(s.longest).toEqual({ km: 10.2, on: '2026-10-01' });
    expect(s.weeks).toHaveLength(8);
    expect(s.averagePaceSecPerKm).toBe(Math.round((1740 + 3060 + 1480) / 20.2));
    expect(s.recent.map((r) => r.id)).toEqual(['d', 'c', 'b', 'a']);
  });
  it('dates milestones and nudges runs without a distance', () => {
    expect(s.milestones.find((m) => m.key === 'sub30_5k')).toMatchObject({ reached: true, reachedOn: '2026-08-01' });
    expect(s.milestones.find((m) => m.key === 'sub25_5k')).toMatchObject({ reached: true, reachedOn: '2026-10-01' });
    expect(s.milestones.find((m) => m.key === 'sub20_5k')!.reached).toBe(false);
    expect(s.milestones.find((m) => m.key === 'first_half')!.reached).toBe(false);
    expect(s.waitingForDistance.map((w) => w.id)).toEqual(['d']);
    expect(s.runOfTheMonth?.km).toBe(5);
  });
  it('shows friends reached milestones only', () => {
    expect(publicRunning(s).milestones.every((m) => m.reachedOn)).toBe(true);
    expect(JSON.stringify(publicRunning(s))).not.toContain('waiting');
  });
});

describe('hybridSummary', () => {
  const lifts = [lift('l1', '2026-11-05', [['back_squat', 120, 3], ['bench_press', 90, 3], ['deadlift', 160, 3]]), lift('l2', '2026-11-12', [['deadlift', 170, 1]])];
  const runs = [run('r1', '2026-11-06', 5, 1450), run('r2', '2026-11-13', 6, 2000), run('r3', '2026-11-20', 8, 2800)];
  const s = hybridSummary({ lifts, runs, conditioning: [{ localDate: '2026-11-19' }], strengthScore: 62, enduranceScore: 48, bodyweightKg: 82, races: [{ label: 'Hyrox Lisbon', event: 'Hyrox', result: '1:12:40', on: '2026-10-04' }], today: TODAY });

  it('weighs strength against endurance and splits the weeks', () => {
    expect(s.balance).toEqual({ strength: 62, endurance: 48, behind: 'endurance' });
    expect(s.weeks).toHaveLength(8);
    expect(s.thisMonth).toMatchObject({ runs: 3, km: 19, liftSessions: 2, conditioning: 1 });
    expect(s.crowdedOut).toBeNull();
  });
  it('awards a combo when both halves land in the same month', () => {
    expect(s.milestones.find((m) => m.key === 'combo_30_300')).toMatchObject({ reached: true, reachedOn: '2026-11-01' });
    expect(s.milestones.find((m) => m.key === 'combo_25_2bw')).toMatchObject({ reached: true });
    expect(s.milestones.find((m) => m.key === 'combo_20_500')!.reached).toBe(false);
  });
  it('flags a side being crowded out', () => {
    const onlyRuns = hybridSummary({ lifts: [], runs: [run('a', '2026-11-10', 5, 1600), run('b', '2026-11-12', 5, 1600), run('c', '2026-11-17', 5, 1600), run('d', '2026-11-19', 5, 1600)], conditioning: [], strengthScore: null, enduranceScore: null, bodyweightKg: null, races: [], today: TODAY });
    expect(onlyRuns.crowdedOut).toBe('lifting');
  });
  it('keeps bodyweight combos private', () => {
    expect(publicHybrid(s).milestones.some((m) => m.key === 'combo_25_2bw')).toBe(false);
    expect(publicHybrid(s).races[0]!.label).toBe('Hyrox Lisbon');
  });
});
