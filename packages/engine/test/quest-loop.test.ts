import { describe, expect, it } from 'vitest';
import { DEFAULT_QUESTS } from '../src/content/quests.js';
import { REALITY_TEXT } from '../src/edition/reality.js';
import { adaptiveStepTarget, BONUS_QUEST_KEYS, evaluateObjective, isBonusQuest, questSafetyIssues, questWindow, withParams } from '../src/quests/evaluate.js';
import { addDays } from '../src/util/math.js';
import { activity, MALE_80, TODAY } from './helpers.js';

const ctx = (dailyCompletions: { date: string; done: number; total: number }[]) => ({ activities: [], assessments: [], records: [], profile: MALE_80, dailyCompletions });
const steps = (n: number, daysAgo: number) => activity('steps', { daysAgo, minutes: 0, metrics: { steps: n } });

describe('bonus quests', () => {
  it('completes the full set only when every daily of the day is finished', () => {
    const day = { start: TODAY, end: TODAY };
    expect(evaluateObjective({ kind: 'daily_set', target: 1 }, day, ctx([{ date: TODAY, done: 2, total: 3 }])).completed).toBe(false);
    expect(evaluateObjective({ kind: 'daily_set', target: 1 }, day, ctx([{ date: TODAY, done: 3, total: 3 }])).completed).toBe(true);
    // A day with nothing offered is never a full set.
    expect(evaluateObjective({ kind: 'daily_set', target: 1 }, day, ctx([{ date: TODAY, done: 0, total: 0 }])).completed).toBe(false);
  });

  it('stamps any day with one finished daily; days need not be consecutive', () => {
    const week = questWindow({ category: 'weekly', key: '' }, TODAY);
    const days = [0, 2, 4, 5, 6].map((i) => ({ date: addDays(week.start, i), done: 1, total: 3 }));
    const four = evaluateObjective({ kind: 'daily_days', target: 5 }, week, ctx([...days.slice(0, 4), { date: addDays(week.start, 1), done: 0, total: 3 }]));
    expect(four).toMatchObject({ progress: 4, completed: false });
    expect(evaluateObjective({ kind: 'daily_days', target: 5 }, week, ctx(days)).completed).toBe(true);
    // Days outside the week do not count.
    expect(evaluateObjective({ kind: 'daily_days', target: 5 }, week, ctx([{ date: addDays(week.start, -1), done: 3, total: 3 }])).progress).toBe(0);
  });

  it('ships both bonus quests and three friend quests, all within the safety limits, with Reality wording', () => {
    const bonus = DEFAULT_QUESTS.filter(isBonusQuest).map((q) => q.key).sort();
    expect(bonus).toEqual([BONUS_QUEST_KEYS.set, BONUS_QUEST_KEYS.stamps].sort());
    const friends = DEFAULT_QUESTS.filter((q) => q.category === 'friends');
    expect(friends).toHaveLength(3);
    for (const q of [...DEFAULT_QUESTS.filter(isBonusQuest), ...friends]) {
      expect(questSafetyIssues(q)).toEqual([]);
      expect(REALITY_TEXT.quests[q.key]?.title).toBeTruthy();
    }
  });

  it('gives every quest a Reality title', () => {
    for (const q of DEFAULT_QUESTS) expect(REALITY_TEXT.quests[q.key]?.title, q.key).toBeTruthy();
  });
});

describe('adaptive step goal', () => {
  it('needs five days of history', () => {
    expect(adaptiveStepTarget([1, 2, 3, 4].map((d) => steps(9000, d)), TODAY)).toBeNull();
  });

  it('sits a little above the median, rounded to 500, and ignores today', () => {
    const history = [6000, 7000, 8000, 9000, 10000].map((n, i) => steps(n, i + 1));
    // Median 8,000 × 1.1 = 8,800 → 9,000.
    expect(adaptiveStepTarget([...history, steps(30000, 0)], TODAY)).toBe(9000);
  });

  it('stays between 4,000 and 15,000 steps', () => {
    expect(adaptiveStepTarget([1, 2, 3, 4, 5].map((d) => steps(1500, d)), TODAY)).toBe(4000);
    expect(adaptiveStepTarget([1, 2, 3, 4, 5].map((d) => steps(25000, d)), TODAY)).toBe(15000);
  });

  it('applies to a step objective only', () => {
    expect(withParams({ kind: 'step_days', steps: 7000, target: 1 }, { steps: 9000 })).toEqual({ kind: 'step_days', steps: 9000, target: 1 });
    expect(withParams({ kind: 'activity_count', target: 1 }, { steps: 9000 })).toEqual({ kind: 'activity_count', target: 1 });
  });
});
