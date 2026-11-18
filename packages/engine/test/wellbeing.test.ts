import { describe, expect, it } from 'vitest';
import { getActivityType } from '../src/config/activities.js';
import { wellbeingSignals } from '../src/wellbeing/signals.js';
import { activity, MALE_80, TODAY } from './helpers.js';

const cat = (k: string) => getActivityType(k)?.category;
const TEEN = { ...MALE_80, birthYear: 2010 };
const keys = (s: { key: string }[]) => s.map((x) => x.key);

describe('wellbeing signals', () => {
  it('stays quiet for an ordinary training week', () => {
    const week = [0, 1, 3, 5].map((d) => activity('running', { daysAgo: d, minutes: 50 }));
    expect(wellbeingSignals(week, MALE_80, TODAY, cat)).toEqual([]);
  });

  it('suggests a rest day after a long unbroken streak', () => {
    const streak = Array.from({ length: 10 }, (_, d) => activity('strength_training', { daysAgo: d, minutes: 40 }));
    expect(keys(wellbeingSignals(streak, MALE_80, TODAY, cat))).toEqual(['rest_day']);
    // A rest day today and yesterday breaks the streak.
    expect(wellbeingSignals(streak.slice(2), MALE_80, TODAY, cat)).toEqual([]);
  });

  it('suggests a rest day after very high weekly volume', () => {
    const heavy = Array.from({ length: 6 }, (_, d) => activity('cycling', { daysAgo: d, minutes: 160 }));
    expect(keys(wellbeingSignals(heavy, MALE_80, TODAY, cat))).toEqual(['rest_day']);
  });

  it('is stricter for athletes under 18', () => {
    const week = Array.from({ length: 7 }, (_, d) => activity('football', { daysAgo: d, minutes: 60 }));
    expect(wellbeingSignals(week, MALE_80, TODAY, cat)).toEqual([]);
    expect(keys(wellbeingSignals(week, TEEN, TODAY, cat))).toEqual(['rest_day']);
    const day = [8, 11, 15].map((h) => activity('running', { hour: h, minutes: 30 }));
    expect(keys(wellbeingSignals(day, TEEN, TODAY, cat))).toEqual(['many_sessions_today']);
    expect(wellbeingSignals(day, MALE_80, TODAY, cat)).toEqual([]);
  });

  it('checks in after four sessions in one day, with the resource link', () => {
    const day = [6, 9, 13, 18].map((h) => activity('running', { hour: h, minutes: 30 }));
    const s = wellbeingSignals(day, MALE_80, TODAY, cat);
    expect(keys(s)).toEqual(['many_sessions_today']);
    expect(s[0]!.showResource).toBe(true);
  });

  it('notices very light meals on training days, never on rest days', () => {
    const meal = (d: number) => activity('nutrition', { daysAgo: d, minutes: 0, metrics: { meals: [{ name: 'Lunch', items: [{ name: 'Apple' }] }] } });
    const trained = [0, 1, 2].flatMap((d) => [activity('running', { daysAgo: d, minutes: 40 }), meal(d)]);
    expect(keys(wellbeingSignals(trained, MALE_80, TODAY, cat))).toEqual(['fuel']);
    const restDays = [0, 1, 2].map(meal);
    expect(wellbeingSignals(restDays, MALE_80, TODAY, cat)).toEqual([]);
  });

  it('ignores rejected and duplicate entries', () => {
    const day = [6, 9, 13, 18].map((h) => activity('running', { hour: h, minutes: 30, status: 'duplicate' }));
    expect(wellbeingSignals(day, MALE_80, TODAY, cat)).toEqual([]);
  });
});
