import { describe, expect, it } from 'vitest';
import { lastClaimDay, lastReminderDay, localHour, overtaken, pickReminder, type ReminderFacts, type ReminderQuest } from './pick.js';

const words = { one: 'goal', many: 'goals' };
// 2026-11-24 is a Tuesday; 2026-11-23 is a Monday.
const base = (over: Partial<ReminderFacts> = {}): ReminderFacts => ({
  today: '2026-11-24', hour: 19, quests: [], claimGraceDays: 7, puzzle: { current: 0, doneToday: false }, sentToday: new Set(), ...over,
});
const quest = (over: Partial<ReminderQuest> = {}): ReminderQuest => ({
  id: 'q1', title: 'Morning Miles', category: 'daily', status: 'active', progress: 0, target: 5, windowEnd: '2026-11-24', xp: 40, ...over,
});

describe('lastClaimDay', () => {
  it('adds the grace to a dated window and never expires an open-ended one', () => {
    expect(lastClaimDay('2026-11-24', 7)).toBe('2026-12-01');
    expect(lastClaimDay('9999-12-31', 7)).toBeNull();
  });

  it('reminds about a milestone only for the grace after it was finished', () => {
    expect(lastReminderDay('2026-11-24', null, 7)).toBe('2026-12-01');
    expect(lastReminderDay('9999-12-31', '2026-11-24', 7)).toBe('2026-12-01');
    expect(lastReminderDay('9999-12-31', null, 7)).toBeNull();
  });
});

describe('pickReminder', () => {
  it('reminds about a finished milestone without calling it expiring', () => {
    const milestone = quest({ category: 'milestone', status: 'completed', progress: 1, target: 1, windowEnd: '9999-12-31', xp: 60, title: 'The First Step' });
    expect(pickReminder(base({ quests: [milestone] }), words)).toMatchObject({ kind: 'claim_waiting', title: '60 XP waiting for you' });
  });

  it('tells the athlete in the morning about a workout their coach planned for today, before anything else', () => {
    const coachToday = { id: 'w1', name: 'Track intervals', coach: 'Rita', count: 1 };
    const r = pickReminder(base({ hour: 9, today: '2026-11-23', coachToday, lastWeek: { xp: 100, sessions: 3, newWeekly: 1 } }), words);
    expect(r).toMatchObject({ kind: 'coach_workout', title: 'Today from your coach', body: 'Rita planned Track intervals for today.', data: { screen: 'coach-workout', id: 'w1' } });
    expect(pickReminder(base({ hour: 9, coachToday: { ...coachToday, count: 2 } }), words)?.body).toBe('Rita planned 2 workouts for today, starting with Track intervals.');
    // One morning reminder a day, and none in the evening for it.
    expect(pickReminder(base({ hour: 9, coachToday, sentToday: new Set(['weekly_recap']) }), words)).toBeNull();
    expect(pickReminder(base({ hour: 19, coachToday }), words)).toBeNull();
  });

  it('nudges a quiet athlete to log something in the evening, only when nothing else is due', () => {
    expect(pickReminder(base({ quietToday: true }), words)).toMatchObject({ kind: 'log_nudge', title: 'Nothing logged today', data: { screen: 'log' } });
    expect(pickReminder(base({ quietToday: true, quests: [quest({ status: 'completed', progress: 5 })] }), words)?.kind).toBe('claim_waiting');
    expect(pickReminder(base({ quietToday: false }), words)).toBeNull();
    expect(pickReminder(base({ quietToday: true, hour: 14 }), words)).toBeNull();
    expect(pickReminder(base({ quietToday: true, sentToday: new Set(['retest_due']) }), words)).toBeNull();
  });

  it('stays quiet outside the morning and evening windows', () => {
    const facts = base({ hour: 14, quests: [quest({ status: 'completed', progress: 5 })] });
    expect(pickReminder(facts, words)).toBeNull();
  });

  it('reminds about XP waiting to be claimed in the evening', () => {
    const r = pickReminder(base({ quests: [quest({ status: 'completed', progress: 5 }), quest({ id: 'q2', title: 'Ten Thousand', status: 'completed', xp: 60 })] }), words);
    expect(r?.kind).toBe('claim_waiting');
    expect(r?.title).toBe('100 XP waiting for you');
    expect(r?.body).toBe('2 finished goals ready to claim.');
  });

  it('warns first when a finished quest is about to leave the grace period', () => {
    // windowEnd + 7 = 2026-11-25 = tomorrow: last chance.
    const r = pickReminder(base({ quests: [quest({ status: 'completed', windowEnd: '2026-11-18' }), quest({ id: 'q2', progress: 4 })], puzzle: { current: 9, doneToday: false } }), words);
    expect(r?.kind).toBe('claim_expiring');
    expect(r?.body).toContain('Morning Miles');
  });

  it('nudges a goal that is at least half done and ends tonight', () => {
    const r = pickReminder(base({ quests: [quest({ progress: 3.5 })] }), words);
    expect(r?.kind).toBe('almost_there');
    expect(r?.body).toBe('70% of "Morning Miles" done, 1.5 to go. It ends tonight, +40 XP.');
    expect(r?.data).toMatchObject({ screen: 'quests', questId: 'q1' });
  });

  it('ignores goals under half done, and weekly goals with days to spare', () => {
    const facts = base({ quests: [quest({ progress: 2 }), quest({ id: 'w', category: 'weekly', progress: 4, windowEnd: '2026-11-29' })] });
    expect(pickReminder(facts, words)).toBeNull();
  });

  it('protects a puzzle streak of three or more, unless today is done', () => {
    expect(pickReminder(base({ puzzle: { current: 6, doneToday: false } }), words)?.title).toBe('Day 7 is waiting');
    expect(pickReminder(base({ puzzle: { current: 6, doneToday: true } }), words)).toBeNull();
    expect(pickReminder(base({ puzzle: { current: 2, doneToday: false } }), words)).toBeNull();
  });

  it('sends one evening reminder per day', () => {
    const facts = base({ quests: [quest({ status: 'completed' })], sentToday: new Set(['almost_there']) });
    expect(pickReminder(facts, words)).toBeNull();
  });

  it('sends the recap on Monday mornings only, and it does not use up the evening', () => {
    const lastWeek = { xp: 640, sessions: 5, newWeekly: 4 };
    const monday = pickReminder(base({ today: '2026-11-23', hour: 8, lastWeek }), words);
    expect(monday?.kind).toBe('weekly_recap');
    expect(monday?.body).toBe('Last week: 640 XP across 5 sessions. 4 new weekly goals are ready.');
    expect(pickReminder(base({ today: '2026-11-24', hour: 8, lastWeek }), words)).toBeNull();
    const evening = pickReminder(base({ today: '2026-11-23', hour: 19, lastWeek, quests: [quest({ status: 'completed' })], sentToday: new Set(['weekly_recap']) }), words);
    expect(evening?.kind).toBe('claim_waiting');
  });

  it('never mentions a missed day in the recap', () => {
    const r = pickReminder(base({ today: '2026-11-23', hour: 9, lastWeek: { xp: 0, sessions: 0, newWeekly: 3 } }), words);
    expect(r?.body).toBe('Fresh start. 3 new weekly goals are ready.');
  });
});

describe('localHour', () => {
  it('applies the offset and wraps around midnight', () => {
    const now = new Date('2026-11-24T23:30:00Z');
    expect(localHour(now, 0)).toBe(23);
    expect(localHour(now, 60)).toBe(0);
    expect(localHour(now, -300)).toBe(18);
  });
});

describe('overtaken', () => {
  const s = (a: number, b: number) => ({ a: { id: 'A', score: a }, b: { id: 'B', score: b } });
  it('tells the athlete who fell behind', () => {
    expect(overtaken('A', s(3, 5))).toEqual({ leader: 'B', notify: 'A' });
    expect(overtaken(null, s(2, 0))).toEqual({ leader: 'A', notify: 'B' });
  });
  it('stays quiet when the lead holds or the score is level', () => {
    expect(overtaken('A', s(5, 3))).toEqual({ leader: 'A', notify: null });
    expect(overtaken('A', s(4, 4))).toEqual({ leader: null, notify: null });
  });
});

describe('monthly report reminder', () => {
  const words = { one: 'goal', many: 'goals' };
  const facts = (over: Partial<ReminderFacts>): ReminderFacts => ({ today: '2026-12-01', hour: 9, quests: [], claimGraceDays: 7, puzzle: { current: 0, doneToday: false }, sentToday: new Set(), ...over });
  it('sends the month in review on the 1st, ahead of the Monday recap', () => {
    const r = pickReminder(facts({ lastPeriod: { period: '2026-11', sessions: 12, activeDays: 10 }, lastWeek: { xp: 100, sessions: 2, newWeekly: 4 } }), words);
    expect(r?.kind).toBe('monthly_report');
    expect(r?.body).toBe('12 sessions on 10 days. See your highlights and share them.');
    expect(r?.data).toEqual({ screen: 'report', period: '2026-11' });
  });
  it('reviews the year on 1 January, and stays quiet after an empty month', () => {
    expect(pickReminder(facts({ today: '2027-01-01', lastPeriod: { period: '2026', sessions: 150, activeDays: 120 } }), words)?.title).toBe('Your 2026 in review');
    expect(pickReminder(facts({ lastPeriod: { period: '2026-11', sessions: 0, activeDays: 0 } }), words)).toBeNull();
  });
});

describe('weekly recap guild line', () => {
  const words = { one: 'goal', many: 'goals' };
  const facts = (guild?: { name: string; trained: number; members: number; streakKept: boolean }) => ({
    today: '2026-11-23', hour: 9, quests: [], claimGraceDays: 2, puzzle: { current: 0, doneToday: false }, sentToday: new Set<string>(),
    lastWeek: { xp: 300, sessions: 3, newWeekly: 2, guild },
  });

  it('says what the guild did together, never who did not', () => {
    const kept = pickReminder(facts({ name: 'Ridge Lanterns', trained: 7, members: 9, streakKept: true }), words);
    expect(kept?.body).toContain('Ridge Lanterns: 7 of 9 trained, streak kept.');
    const quiet = pickReminder(facts({ name: 'Ridge Lanterns', trained: 0, members: 9, streakKept: false }), words);
    expect(quiet?.body).not.toContain('Ridge Lanterns');
    expect(pickReminder(facts(), words)?.body).not.toContain('trained');
  });
});

describe('retest reminder (R7)', () => {
  const retest = { typeKey: 'max_pushups', name: 'Max push-ups', days: 23, xp: 40 };

  it('suggests a due retest in the evening, with the XP it would pay', () => {
    const r = pickReminder(base({ retest }), words);
    expect(r).toMatchObject({
      kind: 'retest_due',
      title: 'Max push-ups test ready',
      body: "It's been 3 weeks. Retest to see if you've moved and earn +40 XP.",
      data: { screen: 'test', typeKey: 'max_pushups' },
    });
    expect(pickReminder(base({ retest: { ...retest, days: 9, xp: 0 } }), words)?.body).toBe("It's been 9 days. Retest to see if you've moved.");
    expect(pickReminder(base({ hour: 9, retest }), words)).toBeNull();
  });

  it('comes last in the evening', () => {
    const r = pickReminder(base({ retest, quests: [quest({ status: 'completed', progress: 5 })] }), words);
    expect(r?.kind).toBe('claim_waiting');
    expect(pickReminder(base({ retest, sentToday: new Set(['claim_waiting']) }), words)).toBeNull();
  });

  it('goes out at most once a week', () => {
    expect(pickReminder(base({ retest, retestLastSent: '2026-11-18' }), words)).toBeNull();
    expect(pickReminder(base({ retest, retestLastSent: '2026-11-17' }), words)?.kind).toBe('retest_due');
  });
});
