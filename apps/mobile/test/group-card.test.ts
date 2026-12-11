import { describe, expect, it } from 'vitest';
import { IMPERIAL_UNITS } from '@ascensis/engine';
import { dateRange, groupRows, legClock, unlockedTrophies, type GroupSession } from '../src/components/share/group';

const at = (iso: string, typeKey: string, durationSec: number | null, extra: Partial<GroupSession> = {}): GroupSession => ({ typeKey, startedAt: iso, durationSec, ...extra });

describe('legClock', () => {
  it('reads minutes and seconds, and hours past the hour', () => {
    expect(legClock(300)).toBe('5:00');
    expect(legClock(65)).toBe('1:05');
    expect(legClock(3900)).toBe('1:05:00');
    expect(legClock(299.6)).toBe('5:00');
  });
});

describe('a brick card', () => {
  const swim = at('2026-12-11T08:00:00Z', 'swimming', 300, { distanceKm: 0.75 });
  const bike = at('2026-12-11T08:06:00Z', 'cycling', 360, { distanceKm: 20, caloriesKcal: 200 });
  const run = at('2026-12-11T08:13:00Z', 'running', 360, { caloriesKcal: 90 });

  it('lists the legs in the order they were done, whatever order they arrive in', () => {
    const rows = groupRows([run, swim, bike], { week: false, locale: 'en-GB' });
    expect(rows.legs.map((l) => l.typeKey)).toEqual(['swimming', 'cycling', 'running']);
    expect(rows.legs.map((l) => l.time)).toEqual(['5:00', '6:00', '6:00']);
  });
  it('totals the legs only, as the brick form does (no transitions)', () => {
    const rows = groupRows([swim, bike, run], { week: false, locale: 'en-GB' });
    expect(rows.total).toBe(1020);
    expect(rows.kcal).toBe(290);
  });
  it('gives each leg its distance where it has one, in the athlete’s units', () => {
    const metric = groupRows([swim, bike, run], { week: false, locale: 'en-GB' }).legs;
    expect(metric[1]!.distance).toMatch(/20.*km/);
    expect(metric[2]!.distance).toBeNull();
    expect(groupRows([bike], { week: false, units: IMPERIAL_UNITS, locale: 'en-GB' }).legs[0]!.distance).toMatch(/mi/);
  });
  it('has no weekday column', () => {
    expect(groupRows([swim], { week: false, locale: 'en-GB' }).legs[0]!.day).toBeUndefined();
  });
});

describe('a week card', () => {
  const week = [
    at('2026-12-10T18:00:00Z', 'running', 1800),
    at('2026-12-08T07:00:00Z', 'strength_training', 3600),
    at('2026-12-09T12:00:00Z', 'nutrition', 0),
    at('2026-12-09T23:00:00Z', 'sleep', null),
  ];
  it('leaves out what has no time, and orders the rest by day', () => {
    const rows = groupRows(week, { week: true, locale: 'en-GB' });
    expect(rows.legs.map((l) => l.typeKey)).toEqual(['strength_training', 'running']);
    expect(rows.total).toBe(5400);
  });
  it('labels each row with its weekday', () => {
    expect(groupRows(week, { week: true, locale: 'en-GB' }).legs.map((l) => l.day)).toEqual(['Tue', 'Thu']);
  });
  it('has nothing to list when nothing was timed', () => {
    expect(groupRows([week[2]!, week[3]!], { week: true, locale: 'en-GB' }).legs).toEqual([]);
  });
});

describe('dateRange', () => {
  it('names one day once', () => {
    expect(dateRange('2026-12-10T08:00:00', '2026-12-10T18:00:00', 'en-GB')).toBe('10 Dec');
  });
  it('shares the month within a month', () => {
    expect(dateRange('2026-12-04T08:00:00', '2026-12-10T08:00:00', 'en-GB')).toBe('4–10 Dec');
  });
  it('names both months across a month', () => {
    expect(dateRange('2026-11-28T08:00:00', '2026-12-04T08:00:00', 'en-GB')).toBe('28 Nov – 4 Dec');
  });
  it('names both years across a year', () => {
    expect(dateRange('2026-12-30T08:00:00', '2027-01-02T08:00:00', 'en-GB')).toBe('30 Dec 2026 – 2 Jan 2027');
  });
  it('reads in Portuguese', () => {
    expect(dateRange('2026-12-04T08:00:00', '2026-12-10T08:00:00', 'pt-PT')).toBe('4–10 dez.');
  });
});

describe('unlockedTrophies', () => {
  it('keeps the unlocks of a batch, with their category for the medal art', () => {
    const events = [
      { type: 'level_up', payload: { level: 3 } },
      { type: 'achievement_unlocked', payload: { key: 'first_brick', title: 'Brick layer', description: 'd', icon: 'bolt', category: 'endurance', xp: 50 } },
      { type: 'achievement_unlocked', payload: { title: 'no key' } },
      null,
    ];
    expect(unlockedTrophies(events)).toEqual([{ key: 'first_brick', title: 'Brick layer', description: 'd', category: 'endurance', icon: 'bolt' }]);
  });
  it('still works with an API that sends no category yet', () => {
    expect(unlockedTrophies([{ type: 'achievement_unlocked', payload: { key: 'k', title: 't' } }])[0]!.category).toBe('');
  });
});
