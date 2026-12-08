import { describe, expect, it } from 'vitest';
import { DEFAULT_ACHIEVEMENTS, SIGNATURE_ACHIEVEMENTS, conditionProgress, newlyUnlocked } from '../src/content/achievements.js';
import { SIGNATURE_DEFS, SIGNATURE_TROPHIES, isBenchmarkWod, signatureMetrics, sportSectionOf, topTiers } from '../src/content/signature.js';
import { SPORT_FAMILIES } from '../src/config/sportFamilies.js';
import { PT } from '../src/i18n/pt.js';
import type { ActivityRecord } from '../src/types.js';

const base = { activitiesLogged: 0, activeWeeks: 0, level: 1, rankTier: 1, evolutionStage: 0, standardizedAssessments: 0, personalRecords: 0, questsCompleted: 0, disciplinesPractised: 0, maxDisciplineMasteryHours: 0, establishedAttributes: 0, rediscoveryStarted: false, guildMember: false, rivalriesCompleted: 0, rivalriesWon: 0, challengesCompleted: 0 };

let n = 0;
const act = (typeKey: string, durationSec: number, metrics: ActivityRecord['metrics'] = {}, extra: Partial<ActivityRecord> = {}): ActivityRecord => ({
  id: `a${++n}`, typeKey, startedAt: `2026-11-${String((n % 28) + 1).padStart(2, '0')}T08:00:00Z`, localDate: `2026-11-${String((n % 28) + 1).padStart(2, '0')}`,
  durationSec, source: 'manual', metrics, loggedAt: '2026-11-30T00:00:00Z', validationStatus: 'accepted', ...extra,
});
const keys = (metrics: ReturnType<typeof signatureMetrics>) => newlyUnlocked(SIGNATURE_ACHIEVEMENTS, { ...base, sportMetrics: metrics }, new Set());

describe('signature trophies', () => {
  it('covers the 55 IDs with unique keys and pt-PT text', () => {
    expect(SIGNATURE_DEFS).toHaveLength(55);
    expect(new Set(DEFAULT_ACHIEVEMENTS.map((a) => a.key)).size).toBe(DEFAULT_ACHIEVEMENTS.length);
    for (const t of SIGNATURE_TROPHIES) {
      expect(PT[t.title]).toBe(t.titlePt);
      expect(PT[t.description]).toBe(t.descriptionPt);
    }
    expect(SIGNATURE_ACHIEVEMENTS.every((a) => a.xp === 0)).toBe(true);
  });

  it('counts a 4.97 km run as a first 5K, and its time towards Quick Five', () => {
    const got = keys(signatureMetrics([act('running', 1750, { distanceKm: 4.97 })]));
    expect(got).toContain('sig_R1');
    expect(got).not.toContain('sig_R2');
    expect(got).toEqual(expect.arrayContaining(['sig_R6_1', 'sig_R6_2']));
    expect(got).not.toContain('sig_R6_3');
  });

  it('ignores assisted, indoor and unaccepted sessions for distance', () => {
    const m = signatureMetrics([
      act('cycling', 7200, { distanceKm: 120 }, { assisted: true }),
      act('cycling', 7200, { distanceKm: 120 }, { indoor: true }),
      act('running', 3600, { distanceKm: 42.2 }, { validationStatus: 'flagged' }),
    ]);
    expect(m.ride_longest_km).toBeUndefined();
    expect(m.run_longest_km).toBeUndefined();
  });

  it('reads lifts, bodyweight sets and BJJ logs', () => {
    const m = signatureMetrics([
      act('strength_training', 3600, { sets: [
        { exerciseKey: 'back_squat', reps: 1, weightKg: 100, isWarmup: false },
        { exerciseKey: 'bench_press', reps: 1, weightKg: 60, isWarmup: false },
        { exerciseKey: 'deadlift', reps: 1, weightKg: 140, isWarmup: false },
        { exerciseKey: 'deadlift', reps: 1, weightKg: 300, isWarmup: true },
        { exerciseKey: 'pull_up', reps: 6, weightKg: 0, isWarmup: false },
      ] }),
      act('bjj', 5400, { bjj: { kind: 'competition', competition: { medal: 'silver' }, rolls: [{ subs: ['armbar', 'Armbar ', 'triangle'] }] } }),
    ]);
    expect(m.total_kg).toBe(300);
    expect(m.pullups).toBe(6);
    expect(m.bjj_subs).toBe(2);
    const got = keys(m);
    expect(got).toEqual(expect.arrayContaining(['sig_L4_2', 'sig_L6_2', 'sig_K1', 'sig_K2_2']));
    expect(got).not.toContain('sig_L3_3');
    expect(got).not.toContain('sig_K2_3');
  });

  it('shows progress for counts but not for times', () => {
    const facts = { ...base, sportMetrics: { run_km: 42.7, run_5k_sec: 1900 } };
    expect(conditionProgress({ kind: 'sport_metric', metric: 'run_km', value: 100 }, facts)).toEqual({ current: 42, target: 100 });
    expect(conditionProgress({ kind: 'sport_metric', metric: 'run_5k_sec', value: 1800, lower: true }, facts)).toBeNull();
  });

  it('counts WODs, and a WOD under a benchmark name as a benchmark result', () => {
    expect(isBenchmarkWod('Cindy')).toBe(true);
    expect(isBenchmarkWod(' fran RX ')).toBe(true);
    expect(isBenchmarkWod('Murph (vest)')).toBe(true);
    expect(isBenchmarkWod('Francesca')).toBe(false);
    expect(isBenchmarkWod('Tuesday grinder')).toBe(false);
    const m = signatureMetrics([
      act('wod', 1200, { label: 'Cindy' }), act('crossfit', 900, { label: 'Fran' }), act('wod', 1200, { label: 'Engine day' }),
      act('wod', 1200, { label: 'Grace' }, { validationStatus: 'flagged' }),
    ], { benchmarkResults: 1 });
    expect(m.wods).toBe(3);
    expect(m.benchmark_results).toBe(3);
    expect(keys(m)).toEqual(expect.arrayContaining(['sig_H2_1', 'sig_H2_2']));
  });

  it('keeps only the top tier of each ladder', () => {
    const got = topTiers([{ key: 'sig_L6_2' }, { key: 'sig_L6_1' }, { key: 'sig_L7_1' }, { key: 'first_step' }, { key: 'sig_R1' }]).map((t) => t.key);
    expect(got).toEqual(['sig_L6_2', 'sig_L7_1', 'first_step', 'sig_R1']);
  });
});

describe('family hours ladders', () => {
  it('counts hours per sport family and unlocks the bronze tier at 10 hours', () => {
    const acts = Array.from({ length: 10 }, (_, i) => act('football', 3600, {}, { id: `f${i}` }));
    const m = signatureMetrics(acts);
    expect(m.hours_football).toBe(10);
    expect(keys(m)).toContain('sig_T1_1');
    expect(signatureMetrics([act('yoga', 1800, {}), act('stretching', 1800, {})]).hours_mobility_yoga).toBe(1);
    expect(signatureMetrics([act('running', 3600, {})]).hours_running).toBeUndefined();
  });
});

describe('sportSectionOf', () => {
  it('places practice and signature trophies in a sport section, other keys nowhere', () => {
    expect(sportSectionOf('practice_football_2')).toBe('team');
    expect(sportSectionOf('practice_wheelchair_rugby_1')).toBe('team');
    expect(sportSectionOf('sig_T1_1')).toBe('team');
    expect(sportSectionOf('sig_R4')).toBe('endurance');
    expect(sportSectionOf('sig_B1_2')).toBe('combat');
    expect(sportSectionOf('sig_X1_1')).toBe('multisport');
    expect(sportSectionOf('first_step')).toBeNull();
    expect(sportSectionOf('sig_Z9')).toBeNull();
  });
  it('covers every sport family', () => {
    for (const f of SPORT_FAMILIES) expect(sportSectionOf(`practice_${f.key}_1`)).not.toBe('multisport');
  });
});
