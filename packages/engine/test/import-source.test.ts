import { describe, expect, it } from 'vitest';
import { deriveFromActivity } from '../src/activities/derive.js';
import { evidenceSourceForActivity, isBackdatedForXp, isPersonEntered } from '../src/activities/sources.js';
import { computeDayXp } from '../src/xp/compute.js';
import { activity, daysAgo, MALE_80 } from './helpers.js';

const xp = (a: ReturnType<typeof activity>) => computeDayXp({ activities: [a], profile: MALE_80 }).reduce((s, w) => s + w.amount, 0);

describe('import source (uploaded files are trusted like manual entries)', () => {
  it('is person-entered, unlike device sources', () => {
    expect(isPersonEntered('import')).toBe(true);
    expect(isPersonEntered('manual')).toBe(true);
    for (const s of ['wearable', 'apple_health', 'health_connect'] as const) expect(isPersonEntered(s)).toBe(false);
    expect(isBackdatedForXp('import', 30, 7)).toBe(true);
    expect(isBackdatedForXp('wearable', 30, 7)).toBe(false);
  });

  it('obeys the 7-day XP window: an imported session from a month ago earns nothing', () => {
    expect(xp(activity('running', { minutes: 40, source: 'import', loggedDaysLater: 30 }))).toBe(0);
    expect(xp(activity('running', { minutes: 40, source: 'import', loggedDaysLater: 2 }))).toBeGreaterThan(0);
    // Device data is unaffected.
    expect(xp(activity('running', { minutes: 40, source: 'wearable', loggedDaysLater: 30 }))).toBeGreaterThan(0);
  });

  it('counts as a workout record or logged activity, never as device evidence', () => {
    expect(evidenceSourceForActivity('import', true)).toBe('workout_record');
    expect(evidenceSourceForActivity('import', false)).toBe('manual_activity');
    expect(evidenceSourceForActivity('wearable', true)).toBe('wearable_import');
    const lift = { typeKey: 'strength_training', startedAt: daysAgo(3, 8), durationSec: 3600, source: 'import' as const, metrics: { sets: [{ exerciseKey: 'back_squat', reps: 5, weightKg: 120 }] } };
    const sources = new Set(deriveFromActivity(lift, MALE_80).measurements.map((m) => m.source));
    expect(sources.size).toBeGreaterThan(0);
    expect(sources.has('wearable_import')).toBe(false);
    const run = { typeKey: 'running', startedAt: daysAgo(3, 8), durationSec: 1500, source: 'import' as const, metrics: { distanceKm: 5 } };
    expect(deriveFromActivity(run, MALE_80).measurements.every((m) => m.source === 'manual_activity')).toBe(true);
  });
});
