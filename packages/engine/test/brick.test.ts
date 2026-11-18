import { describe, expect, it } from 'vitest';
import { deriveFromActivity } from '../src/activities/derive.js';
import { validateActivity } from '../src/activities/validate.js';
import { computeDayXp } from '../src/xp/compute.js';
import { activity, daysAgo, MALE_80, NOW } from './helpers.js';

describe('brick sessions and indoor / assisted flags', () => {
  it('pays the legs of one brick session as a single session', () => {
    const legs = [6, 7, 8].map((h, i) => ({ ...activity(['swimming', 'cycling', 'running'][i]!, { hour: h, minutes: 40 }), sessionGroupId: 'brick-1' }));
    const xp = computeDayXp({ activities: legs, profile: MALE_80 });
    expect(xp.every((a) => (a.detail as { sessionMultiplier: number }).sessionMultiplier === 1)).toBe(true);
    // Without the grouping, the third leg would earn nothing.
    const loose = computeDayXp({ activities: legs.map((l) => ({ ...l, sessionGroupId: null })), profile: MALE_80 });
    expect(loose[2]!.amount).toBe(0);
    // A later separate session is the second of the day.
    const later = computeDayXp({ activities: [...legs, activity('strength_training', { hour: 18, minutes: 40 })], profile: MALE_80 });
    expect((later[3]!.detail as { sessionMultiplier: number }).sessionMultiplier).toBe(0.5);
  });

  it('never turns an assisted ride into evidence, and does not flag its speed', () => {
    const ebike = { typeKey: 'cycling', startedAt: daysAgo(0, 8), durationSec: 3600, source: 'manual' as const, metrics: { distanceKm: 38 }, assisted: true };
    expect(deriveFromActivity(ebike, MALE_80)).toEqual({ measurements: [], records: [] });
    const v = validateActivity(ebike, { now: NOW, profile: MALE_80 });
    expect(v.issues).toEqual([]);
  });

  it('makes no distance evidence from an indoor ride', () => {
    const trainer = { typeKey: 'cycling', startedAt: daysAgo(0, 8), durationSec: 3600, source: 'manual' as const, metrics: { distanceKm: 32 }, indoor: true };
    expect(deriveFromActivity(trainer, MALE_80).records.filter((r) => r.unit === 'km')).toEqual([]);
  });
});
