import { describe, expect, it } from 'vitest';
import { DEFAULT_QUESTS } from '../src/content/quests.js';
import { sleepBand, sleepDurationScore } from '../src/lifestyle/compute.js';
import { evaluateObjective, questSafetyIssues } from '../src/quests/evaluate.js';
import { computeDayXp } from '../src/xp/compute.js';
import { activity, MALE_80, TODAY } from './helpers.js';

describe('personal sleep target (D13)', () => {
  it('defaults to 7–9 h and follows a personal target, never below 6 h', () => {
    expect(sleepBand(MALE_80)).toEqual([7, 9]);
    expect(sleepBand({ sleepTargetHours: 6.5 })).toEqual([6, 8]);
    expect(sleepBand({ sleepTargetHours: 4 })).toEqual([5.5, 7.5]);
    expect(sleepDurationScore(6.5, sleepBand({ sleepTargetHours: 6.5 }))).toBe(1);
  });

  it('pays a full night to a shift worker inside their own band', () => {
    const night = activity('sleep', { minutes: 6.5 * 60 });
    expect(computeDayXp({ activities: [night], profile: MALE_80 })[0]!.amount).toBe(8);
    const own = computeDayXp({ activities: [night], profile: { ...MALE_80, sleepTargetHours: 6.5 } })[0]!;
    expect(own.amount).toBe(20);
    expect(own.reason).toMatch(/6–8 h/);
  });
});

describe('daily steps (D16)', () => {
  const steps = (n: number, daysAgo = 0) => activity('steps', { daysAgo, minutes: 0, metrics: { steps: n } });

  it('pays a light-activity tier from the highest count of the day', () => {
    expect(computeDayXp({ activities: [steps(3000)], profile: MALE_80 })).toEqual([]);
    const award = computeDayXp({ activities: [steps(5200), steps(8100)], profile: MALE_80 });
    expect(award).toHaveLength(1);
    expect(award[0]).toMatchObject({ amount: 10, reason: 'Daily steps: 7,000+' });
  });

  it('has a safe daily-steps quest', () => {
    const quest = DEFAULT_QUESTS.find((q) => q.key === 'daily_steps')!;
    expect(questSafetyIssues(quest)).toEqual([]);
    const ctx = { activities: [steps(7400)], assessments: [], records: [], profile: MALE_80 };
    expect(evaluateObjective(quest.objective, { start: TODAY, end: TODAY }, ctx as never).completed).toBe(true);
  });
});
