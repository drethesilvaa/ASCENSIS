import { describe, expect, it } from 'vitest';
import { validateActivity } from '../src/activities/validate.js';
import { speedCeilings } from '../src/config/pace.js';
import { daysAgo, MALE_80, NOW } from './helpers.js';

const ctx = { now: NOW, profile: MALE_80 };
const runOf = (km: number, minutes: number) => validateActivity({ typeKey: 'running', startedAt: daysAgo(1, 8), durationSec: Math.round(minutes * 60), source: 'manual', metrics: { distanceKm: km } }, ctx);
const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);

describe('distance-dependent speed ceilings (I18)', () => {
  it('does not flag a strong club 5 K', () => {
    expect(runOf(5, 14 + 59 / 60).status).toBe('accepted');
  });
  it('holds a near-world-class 10 K for review and calls it very fast', () => {
    const r = runOf(10, 28);
    expect(r.status).toBe('flagged');
    expect(r.issues[0]!.message).toMatch(/very fast/);
    expect(r.issues[0]!.message).not.toMatch(/elite/);
  });
  it('rejects a 100 km run in 4 hours as impossible', () => {
    expect(codes(runOf(100, 240))).toContain('speed_impossible');
  });
  it('still accepts an ordinary marathon', () => {
    expect(runOf(42.2, 4 * 60).status).toBe('accepted');
  });
  it('interpolates between curve points', () => {
    const c = speedCeilings('running', 7)!;
    expect(c.recordKmh).toBeLessThan(23.8);
    expect(c.recordKmh).toBeGreaterThan(22.9);
    expect(speedCeilings('cycling', 40)).toBeNull();
  });
});
