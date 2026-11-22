import { describe, expect, it } from 'vitest';
import { bodyMap, byMonth, calendarDays, periodRange, previousPeriod, sharedStreak, totals, weeklyProgress } from './stats.js';

// 2026-11-25 is a Wednesday; its week starts Monday 2026-11-23.
const today = '2026-11-25';
const run = (localDate: string, minutes: number, disciplineKey: string | null = 'running') => ({ localDate, durationSec: minutes * 60, disciplineKey });

describe('weeklyProgress', () => {
  it('buckets by Monday-based week, oldest first, with the top three disciplines', () => {
    const { weeks, top } = weeklyProgress(
      [run('2026-11-23', 30), run('2026-11-25', 45, 'cycling'), run('2026-11-16', 20), run('2026-11-22', 10, 'swimming'), run('2026-11-24', 5, 'yoga'), run('2026-11-26', 99)],
      [{ localDate: '2026-11-24', amount: 80 }, { localDate: '2026-08-01', amount: 999 }],
      today, 3,
    );
    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-09', '2026-11-16', '2026-11-23']);
    expect(weeks[2]).toEqual({ weekStart: '2026-11-23', minutes: 80, sessions: 3, xp: 80, byDiscipline: { running: 30, cycling: 45, yoga: 5 } });
    expect(weeks[1]!.minutes).toBe(30);
    // Future-dated rows and rows older than the window are ignored.
    expect(top.map((t) => t.key)).toEqual(['running', 'cycling', 'swimming']);
  });
});

describe('calendarDays', () => {
  it('sums each active day within the range', () => {
    expect(calendarDays([run('2026-11-20', 30), run('2026-11-20', 15), run('2026-10-01', 60)], '2026-11-01', today)).toEqual([{ date: '2026-11-20', minutes: 45, sessions: 2 }]);
  });
});

describe('bodyMap', () => {
  it('counts working sets per region and spreads full-body lifts', () => {
    const sets = [
      { exerciseKey: 'back_squat', isWarmup: false },
      { exerciseKey: 'back_squat', isWarmup: true },
      { exerciseKey: 'muscle_up', isWarmup: false },
      { exerciseKey: 'not_an_exercise', isWarmup: false },
    ];
    expect(bodyMap(sets)).toEqual({ legs: 1, push: 0, pull: 1, core: 0 });
  });
});

describe('periods', () => {
  it('parses months and years and steps back across a year boundary', () => {
    expect(periodRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28', kind: 'month' });
    expect(periodRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31', kind: 'month' });
    expect(periodRange('2026')).toEqual({ from: '2026-01-01', to: '2026-12-31', kind: 'year' });
    expect(periodRange('2026-13')).toBeNull();
    expect(previousPeriod('2026-01')).toBe('2025-12');
    expect(previousPeriod('2026')).toBe('2025');
  });

  it('totals a period and splits a year by month', () => {
    const rows = [run('2026-03-02', 30), run('2026-03-02', 90, 'cycling'), run('2026-11-01', 20)];
    expect(totals(rows)).toMatchObject({ sessions: 3, minutes: 140, activeDays: 2, longestMinutes: 90, topDiscipline: { key: 'cycling', minutes: 90 } });
    const months = byMonth(rows, '2026');
    expect(months).toHaveLength(12);
    expect(months[2]).toEqual({ month: '2026-03', sessions: 2, minutes: 120 });
  });
});

describe('sharedStreak', () => {
  it('counts consecutive days both athletes did the daily puzzle', () => {
    const mine = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'];
    expect(sharedStreak(mine, ['2026-11-23', '2026-11-24', '2026-11-25'], today)).toBe(3);
    // Still alive when neither has played yet today.
    expect(sharedStreak(mine, ['2026-11-23', '2026-11-24'], today)).toBe(2);
    expect(sharedStreak(mine, ['2026-11-20'], today)).toBe(0);
  });
});
