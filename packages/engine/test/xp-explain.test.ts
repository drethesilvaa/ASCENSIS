import { describe, expect, it } from 'vitest';
import { explainActivityXp, shortSessionNote, xpDayMeter } from '../src/xp/explain.js';

describe('XP explanations', () => {
  it('passes the ledger reason through', () => {
    expect(explainActivityXp({ typeKey: 'running', status: 'accepted', entry: { amount: 0, reason: 'Running: beyond two sessions in a day: recorded, no XP' } }).reason).toMatch(/two sessions/);
  });
  it('explains every zero without a ledger entry', () => {
    expect(explainActivityXp({ typeKey: 'running', status: 'flagged' }).reason).toMatch(/review/);
    expect(explainActivityXp({ typeKey: 'nutrition', status: 'accepted' }).reason).toMatch(/first meal/);
    expect(explainActivityXp({ typeKey: 'hydration', status: 'accepted' }).reason).toMatch(/target/);
    expect(explainActivityXp({ typeKey: 'steps', status: 'accepted' }).reason.length).toBeGreaterThan(10);
  });
  it('says why a very short session earns nothing', () => {
    expect(shortSessionNote('football', 17)).toMatch(/very short/);
    expect(shortSessionNote('football', 45 * 60)).toBeNull();
    expect(shortSessionNote('nutrition', 5)).toBeNull();
  });
  it('meters the day', () => {
    expect(xpDayMeter({ activityXp: 120, lifestyleXp: 20, trainingSessions: 1 })).toMatchObject({ activity: { earned: 120, cap: 300 }, lifestyle: { cap: 60 }, nextSessionMultiplier: 0.5 });
    expect(xpDayMeter({ activityXp: 0, lifestyleXp: 0, trainingSessions: 5 }).nextSessionMultiplier).toBe(0);
  });
});
