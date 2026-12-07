import { describe, expect, it } from 'vitest';
import { fillFromDuplicate } from '../src/activities/duplicates.js';

describe('fillFromDuplicate: a second recording of the same session', () => {
  // A run recorded on the phone (GPS only) and the same run from a Garmin.
  const phone = { distanceKm: 5.0 };
  const garmin = { distanceKm: 5.08, avgHeartRate: 152, maxHeartRate: 178, elevationGainM: 64, splitsSecPerKm: [330, 335, 340, 332, 338] };

  it('adds what the kept session lacks and leaves what it has', () => {
    const { metrics, filled } = fillFromDuplicate(phone, garmin, 28 * 60);
    expect(metrics).toEqual({ distanceKm: 5.0, avgHeartRate: 152, maxHeartRate: 178, elevationGainM: 64, splitsSecPerKm: [330, 335, 340, 332, 338] });
    expect(filled).toEqual(['avgHeartRate', 'maxHeartRate', 'elevationGainM', 'splitsSecPerKm']);
  });

  it('adds nothing when the kept session already has it all', () => {
    const { metrics, filled } = fillFromDuplicate(garmin, { avgHeartRate: 150, elevationGainM: 60 }, 28 * 60);
    expect(filled).toEqual([]);
    expect(metrics).toEqual(garmin);
  });

  it('treats zero, null and empty splits as missing', () => {
    const { filled } = fillFromDuplicate({ distanceKm: 0, avgHeartRate: null, splitsSecPerKm: [] }, garmin, 28 * 60);
    expect(filled).toEqual(['distanceKm', 'avgHeartRate', 'maxHeartRate', 'elevationGainM', 'splitsSecPerKm']);
  });

  it('skips splits that are implausible or longer than the kept session', () => {
    expect(fillFromDuplicate(phone, { splitsSecPerKm: [60, 330] }, 28 * 60).filled).toEqual([]);
    expect(fillFromDuplicate(phone, { splitsSecPerKm: [330, 335, 340, 332, 338] }, 20 * 60).filled).toEqual([]);
  });

  it('takes the calories only the other recording measured', () => {
    expect(fillFromDuplicate(phone, { caloriesKcal: 410 }, 28 * 60).metrics.caloriesKcal).toBe(410);
    expect(fillFromDuplicate({ caloriesKcal: 380 }, { caloriesKcal: 410 }, 28 * 60).filled).toEqual([]);
  });

  it('does not touch the metrics it was given', () => {
    const kept = { distanceKm: 5.0 };
    fillFromDuplicate(kept, garmin, 28 * 60);
    expect(kept).toEqual({ distanceKm: 5.0 });
  });
});
