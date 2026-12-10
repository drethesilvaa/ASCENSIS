import { describe, expect, it } from 'vitest';
import { DEFAULT_QUESTS } from '../src/content/quests.js';
import {
  checkInState,
  currentPeriod,
  cycleGapNote,
  cycleInsight,
  cycleLengths,
  cycleProtectedDates,
  estimateNext,
  estimateOverdueDays,
  periodsToEstimate,
  gentleCardHidden,
  gentleQuestToday,
  isPeriodDay,
  isSymptomDay,
  periods,
  type CycleDayLog,
} from '../src/cycle/cycle.js';
import { computeLifestyle } from '../src/lifestyle/compute.js';
import { evaluateObjective, protectedActiveDaysTarget, questSafetyIssues, questWindow } from '../src/quests/evaluate.js';
import type { ActivityRecord } from '../src/types.js';
import { addDays } from '../src/util/math.js';
import { MALE_80, NOW, TODAY } from './helpers.js';

/** Period days `len` long starting on each date. */
const flows = (starts: string[], len = 4, flow: CycleDayLog['flow'] = 'medium'): CycleDayLog[] =>
  starts.flatMap((s) => Array.from({ length: len }, (_, i) => ({ date: addDays(s, i), flow })));

/** Period starts `lengths` apart, beginning at `first`. */
const startsFrom = (first: string, lengths: number[]): string[] => lengths.reduce((acc, n) => [...acc, addDays(acc[acc.length - 1]!, n)], [first]);

describe('cycle: days and periods', () => {
  it('handles no logs', () => {
    expect(periods([])).toEqual([]);
    expect(estimateNext([])).toMatchObject({ date: null, confidence: 'none', basedOn: 0, lastError: null });
    expect(cycleLengths([])).toEqual([]);
  });

  it('a single entry is a one-day period with no estimate', () => {
    const p = periods([{ date: '2026-03-01', flow: 'light' }]);
    expect(p).toEqual([{ start: '2026-03-01', end: '2026-03-01' }]);
    expect(estimateNext(p).confidence).toBe('none');
  });

  it('spotting alone is not a period day and not a symptom day', () => {
    expect(isPeriodDay({ flow: 'spotting' })).toBe(false);
    expect(isSymptomDay({ flow: 'spotting', symptoms: [] })).toBe(false);
    expect(periods([{ date: '2026-03-01', flow: 'spotting' }])).toEqual([]);
    expect(isSymptomDay({ flow: 'none', symptoms: ['cramps'] })).toBe(true);
    expect(isSymptomDay({ flow: 'light' })).toBe(true);
  });

  it('merges gaps of up to two days (a missed log) and splits longer ones', () => {
    const days: CycleDayLog[] = [
      { date: '2026-03-01', flow: 'heavy' },
      { date: '2026-03-04', flow: 'light' }, // 2-day gap → same period
      { date: '2026-03-08', flow: 'light' }, // 3-day gap → new period
    ];
    expect(periods(days)).toEqual([{ start: '2026-03-01', end: '2026-03-04' }, { start: '2026-03-08', end: '2026-03-08' }]);
  });

  it('works on plain strings regardless of input order or duplicates (no timezone math)', () => {
    const days: CycleDayLog[] = [{ date: '2026-03-02', flow: 'light' }, { date: '2026-03-01', flow: 'heavy' }, { date: '2026-03-02', flow: 'medium' }];
    expect(periods(days)).toEqual([{ start: '2026-03-01', end: '2026-03-02' }]);
    // Month and year boundaries.
    expect(periods(flows(['2026-12-30'], 4))).toEqual([{ start: '2026-12-30', end: '2027-01-02' }]);
  });

  it('current period: inside it or ended yesterday', () => {
    const p = periods(flows(['2026-03-01'], 4));
    expect(currentPeriod(p, '2026-03-03')).toEqual({ start: '2026-03-01', end: '2026-03-04' });
    expect(currentPeriod(p, '2026-03-05')).not.toBeNull();
    expect(currentPeriod(p, '2026-03-06')).toBeNull();
  });
});

describe('cycle: estimateNext', () => {
  it('needs two valid lengths, then is preliminary', () => {
    const one = periods(flows(startsFrom('2026-01-01', [28])));
    expect(estimateNext(one).confidence).toBe('none');
    const two = periods(flows(startsFrom('2026-01-01', [28, 30])));
    const e = estimateNext(two);
    expect(e.confidence).toBe('preliminary');
    expect(e.basedOn).toBe(2);
    // Median of 28 and 30 is 29, from the last start (2026-02-28).
    expect(e.date).toBe('2026-03-29');
    expect(e.windowStart).toBe('2026-03-26');
    expect(e.windowEnd).toBe('2026-04-01');
  });

  it('is established from four valid lengths and uses at most the last six', () => {
    const p = periods(flows(startsFrom('2025-06-01', [40, 40, 27, 28, 28, 29, 28, 27])));
    const e = estimateNext(p);
    expect(e.confidence).toBe('established');
    expect(e.basedOn).toBe(6);
    const last = p[p.length - 1]!.start;
    expect(e.date).toBe(addDays(last, 28));
  });

  it('drops probable missed logs (> 45 days) and too-short lengths (< 21)', () => {
    const p = periods(flows(startsFrom('2026-01-01', [28, 90, 29, 15, 30]), 3));
    const e = estimateNext(p);
    expect(e.basedOn).toBe(3);
    expect(e.confidence).toBe('preliminary');
  });

  it('a wide spread is irregular, with a window from the shortest to the longest length', () => {
    const p = periods(flows(startsFrom('2026-01-01', [24, 38, 30, 26])));
    const e = estimateNext(p);
    const last = p[p.length - 1]!.start;
    expect(e.confidence).toBe('irregular');
    expect(e.windowStart).toBe(addDays(last, 24));
    expect(e.windowEnd).toBe(addDays(last, 38));
    expect(e.date).toBe(addDays(last, 28));
  });

  it('reports the error of the previous estimate', () => {
    const p = periods(flows(startsFrom('2026-01-01', [28, 28, 31])));
    // Previous estimate: last-but-one start + 28; actual came 3 days later.
    expect(estimateNext(p).lastError).toBe(3);
  });

  it('editing a past start or deleting a period changes the estimate', () => {
    const days = flows(startsFrom('2026-01-01', [28, 28, 28]));
    const before = estimateNext(periods(days));
    // Move the last period's start three days later (edit) …
    const edited = days.map((d) => (d.date >= '2026-03-26' ? { ...d, date: addDays(d.date, 3) } : d));
    expect(estimateNext(periods(edited))).not.toEqual(before);
    // … or delete the last period: one fewer length.
    const deleted = days.filter((d) => d.date < '2026-03-26');
    expect(estimateNext(periods(deleted)).basedOn).toBe(2);
  });
});

describe('cycle: protected days', () => {
  const run = (date: string, minutes = 40): ActivityRecord =>
    ({ id: `a-${date}`, typeKey: 'running', localDate: date, startedAt: `${date}T07:00:00.000Z`, durationSec: minutes * 60, metrics: {}, validationStatus: 'accepted' }) as unknown as ActivityRecord;

  it('protects symptom days only', () => {
    const map = cycleProtectedDates([{ date: '2026-03-01', flow: 'medium' }, { date: '2026-03-02', symptoms: ['cramps'] }, { date: '2026-03-03', flow: 'spotting' }]);
    expect([...map.keys()]).toEqual(['2026-03-01', '2026-03-02']);
    expect(map.get('2026-03-01')).toBe('cycle');
  });

  it('active-days quests take protected rest days out of the window (personal, weekly or longer)', () => {
    const week = { start: '2026-03-02', end: '2026-03-08' };
    expect(protectedActiveDaysTarget(4, week, 0)).toBe(4);
    expect(protectedActiveDaysTarget(4, week, 3)).toBe(3); // ceil(4 × 4/7)
    expect(protectedActiveDaysTarget(1, week, 6)).toBe(1);
    expect(protectedActiveDaysTarget(1, { start: '2026-03-02', end: '2026-03-02' }, 1)).toBe(1); // daily: unchanged
  });

  it('logging yesterday\'s cramps today restores yesterday\'s protection (recomputed from data)', () => {
    const objective = { kind: 'active_days' as const, target: 4 };
    const window = questWindow({ category: 'weekly', key: 'x' }, '2026-03-06'); // Mon 2 … Sun 8
    const activities = ['2026-03-02', '2026-03-03', '2026-03-04'].map((d) => run(d));
    const ctx = { activities, assessments: [], records: [], profile: MALE_80 };
    const before = evaluateObjective(objective, window, ctx);
    expect(before).toMatchObject({ progress: 3, target: 4, completed: false });

    // Thursday 5 and Friday 6 logged after the fact as symptom days.
    const logs: CycleDayLog[] = [{ date: '2026-03-05', symptoms: ['cramps'] }, { date: '2026-03-06', flow: 'heavy' }];
    const after = evaluateObjective(objective, window, { ...ctx, protectedDates: cycleProtectedDates(logs) });
    expect(after).toMatchObject({ progress: 3, target: 3, completed: true });
    // A protected day you trained on is simply an active day: no double credit.
    const trained = evaluateObjective(objective, window, { ...ctx, activities: [...activities, run('2026-03-05')], protectedDates: cycleProtectedDates(logs) });
    expect(trained.target).toBe(4);
  });

  it('Recovery Habits treats a protected day as rest, never as extra credit', () => {
    // Eight hard days in a row: the rest half of Recovery Habits is lost …
    const days = Array.from({ length: 8 }, (_, i) => addDays(TODAY, -i));
    const activities = days.map((d) => run(d));
    const pick = (r: ReturnType<typeof computeLifestyle>) => r.attributes.find((a) => a.key === 'recovery_habits')!.current;
    const plain = pick(computeLifestyle(activities, TODAY, MALE_80, NOW));
    // … unless one of those days was a protected (symptom) day: then the run is broken.
    const protectedDay = cycleProtectedDates([{ date: addDays(TODAY, -4), symptoms: ['fatigue'] }]);
    const withProtection = pick(computeLifestyle(activities, TODAY, MALE_80, NOW, protectedDay));
    expect(withProtection!).toBeGreaterThan(plain!);
    // Same score as if that day had been an ordinary rest day.
    const restDay = pick(computeLifestyle(activities.filter((a) => a.localDate !== addDays(TODAY, -4)), TODAY, MALE_80, NOW));
    expect(withProtection).toBe(restDay);
    // Protection on a day already resting changes nothing.
    const already = pick(computeLifestyle(activities.filter((a) => a.localDate !== addDays(TODAY, -4)), TODAY, MALE_80, NOW, protectedDay));
    expect(already).toBe(restDay);
  });
});

describe('cycle: gentle quests', () => {
  const gentle = DEFAULT_QUESTS.filter((q) => q.category === 'gentle');

  it('the pool passes the guardrails, pays no reward of its own and never says why', () => {
    expect(gentle.length).toBeGreaterThanOrEqual(3);
    for (const q of gentle) {
      expect(questSafetyIssues(q)).toEqual([]);
      expect(q.reward.xp).toBe(0);
      expect(`${q.title} ${q.description}`.toLowerCase()).not.toMatch(/cycle|period|pms|menstru/);
    }
    expect(questWindow(gentle[0]!, '2026-03-05')).toEqual({ periodKey: '2026-03-05', start: '2026-03-05', end: '2026-03-05' });
  });

  it('asks only on a symptom day and offers the quest only after "Gentle movement"', () => {
    const today = '2026-03-05';
    expect(checkInState([], today)).toEqual({ ask: false });
    expect(checkInState([{ date: today, flow: 'spotting' }], today)).toEqual({ ask: false });
    expect(checkInState([{ date: today, symptoms: ['cramps'] }], today)).toEqual({ ask: true, choice: null });
    expect(gentleQuestToday([{ date: today, symptoms: ['cramps'], checkIn: 'rest' }], today)).toBe(false);
    expect(gentleQuestToday([{ date: today, symptoms: ['cramps'], checkIn: 'gentle' }], today)).toBe(true);
  });

  it('"No suggestions" hides the check-in for the rest of the cycle', () => {
    const days: CycleDayLog[] = [
      { date: '2026-03-01', flow: 'heavy', checkIn: 'none' },
      { date: '2026-03-02', flow: 'heavy' },
      { date: '2026-03-03', flow: 'medium' },
    ];
    expect(checkInState(days, '2026-03-03')).toEqual({ ask: false });
    expect(gentleCardHidden(days, '2026-03-20')).toBe(true);
    // The next period, a cycle later, brings it back.
    const next = [...days, { date: '2026-03-29', flow: 'heavy' as const }];
    expect(checkInState(next, '2026-03-29')).toEqual({ ask: true, choice: null });
    // A period starting within a week of the choice (chosen on a PMS day) stays quiet.
    const pms: CycleDayLog[] = [{ date: '2026-03-01', symptoms: ['bloating'], checkIn: 'none' }, { date: '2026-03-03', flow: 'heavy' }];
    expect(checkInState(pms, '2026-03-03')).toEqual({ ask: false });
    // Never longer than 35 days.
    expect(gentleCardHidden([{ date: '2026-01-01', symptoms: ['cramps'], checkIn: 'none' }], '2026-02-10')).toBe(false);
  });
});

describe('cycle: personal insight', () => {
  const p = periods(flows(startsFrom('2026-01-01', [28, 28, 28]), 5));
  const session = (date: string, minutes: number) => ({ date, minutes });

  it('needs three complete cycles and enough sessions on both sides', () => {
    expect(cycleInsight(periods(flows(startsFrom('2026-01-01', [28, 28]))), [])).toBeNull();
    expect(cycleInsight(p, [session('2026-01-02', 30)])).toBeNull();
  });

  it('counts sessions on period days and other days, and their average length', () => {
    const sessions = [
      session('2026-01-02', 30), session('2026-01-30', 40), session('2026-02-27', 44), // period days
      ...['2026-01-10', '2026-01-15', '2026-01-20', '2026-02-10', '2026-02-15', '2026-03-10', '2026-03-15'].map((d) => session(d, 45)),
      session('2026-03-27', 60), // after the last complete cycle: not counted
    ];
    expect(cycleInsight(p, sessions)).toEqual({ cycles: 3, periodSessions: 3, otherSessions: 7, periodAvgMin: 38, otherAvgMin: 45 });
  });
});

describe('cycle: gap note', () => {
  const base = { enabled: true, context: 'none', periods: [{ start: '2026-01-01', end: '2026-01-05' }], lastLoggedDate: '2026-04-20', dismissedOn: null, today: '2026-04-25', under18: false };

  it('fires after more than 90 days without a period while the app is in use', () => {
    expect(cycleGapNote(base)).toEqual({ audience: 'adult', since: '2026-01-01' });
    expect(cycleGapNote({ ...base, under18: true })?.audience).toBe('under18');
  });

  it('needs a logged period, the feature on, no context, and recent use', () => {
    expect(cycleGapNote({ ...base, periods: [] })).toBeNull();
    expect(cycleGapNote({ ...base, enabled: false })).toBeNull();
    expect(cycleGapNote({ ...base, context: 'hormonal_contraception' })).toBeNull();
    expect(cycleGapNote({ ...base, lastLoggedDate: '2026-04-01' })).toBeNull();
    expect(cycleGapNote({ ...base, today: '2026-03-31' })).toBeNull();
  });

  it('is dismissed once per gap, compared as calendar days', () => {
    expect(cycleGapNote({ ...base, dismissedOn: '2026-04-24' })).toBeNull();
    // Dismissed in an earlier gap (before the last period started): shows again.
    expect(cycleGapNote({ ...base, dismissedOn: '2025-12-20' })).not.toBeNull();
    // Dismissed on the very day the last period started still covers this gap.
    expect(cycleGapNote({ ...base, dismissedOn: '2026-01-01' })).toBeNull();
  });
});

describe('cycle: overdue estimate', () => {
  const list = periods(flows(startsFrom('2026-01-01', [28, 30])));
  const e = estimateNext(list); // window ends 2026-04-01

  it('is null until the window has passed', () => {
    expect(estimateOverdueDays(e, list, '2026-03-20')).toBeNull();
    expect(estimateOverdueDays(e, list, '2026-04-01')).toBeNull();
  });
  it('counts days past the window end', () => {
    expect(estimateOverdueDays(e, list, '2026-04-02')).toBe(1);
    expect(estimateOverdueDays(e, list, '2026-04-11')).toBe(10);
  });
  it('is null with no estimate, or once a period is under way', () => {
    expect(estimateOverdueDays(estimateNext([]), [], '2026-04-11')).toBeNull();
    expect(estimateOverdueDays(null, list, '2026-04-11')).toBeNull();
    const started = periods([...flows(startsFrom('2026-01-01', [28, 30])), { date: '2026-04-08', flow: 'medium' }]);
    expect(estimateOverdueDays(e, started, '2026-04-08')).toBeNull();
  });
});

describe('cycle: periods left to an estimate', () => {
  it('counts down from three periods, ignoring mis-logged gaps', () => {
    expect(periodsToEstimate([])).toBe(3);
    expect(periodsToEstimate(periods(flows(startsFrom('2026-01-01', []))))).toBe(2);
    expect(periodsToEstimate(periods(flows(startsFrom('2026-01-01', [28]))))).toBe(1);
    expect(periodsToEstimate(periods(flows(startsFrom('2026-01-01', [28, 30]))))).toBe(0);
    // A 60-day gap is a probable missed log: it counts for nothing.
    expect(periodsToEstimate(periods(flows(startsFrom('2026-01-01', [60, 28]))))).toBe(1);
  });
});
