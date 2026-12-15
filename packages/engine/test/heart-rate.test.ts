import { describe, expect, it } from 'vitest';
import { downsampleHeartRate, heartRateZoneOf, maxHeartRateForAge, timeInHeartRateZones } from '../src/activities/heartRate.js';

describe('heart-rate series', () => {
  it('uses 220 minus age, with a default', () => {
    expect(maxHeartRateForAge(30)).toBe(190);
    expect(maxHeartRateForAge(null)).toBe(190);
    expect(maxHeartRateForAge(200)).toBe(190);
  });
  it('puts a reading in a zone by share of max', () => {
    expect(heartRateZoneOf(80, 200)).toBe(0);
    expect(heartRateZoneOf(100, 200)).toBe(1);
    expect(heartRateZoneOf(165, 200)).toBe(4);
    expect(heartRateZoneOf(190, 200)).toBe(5);
    expect(heartRateZoneOf(0, 200)).toBe(0);
  });
  it('averages samples into few points and drops glitches and stray samples', () => {
    const start = 1_000_000;
    const raw = Array.from({ length: 3600 }, (_, i) => ({ timeMs: start + i * 1000, bpm: 120 + (i % 10) }));
    raw.push({ timeMs: start + 10_000, bpm: 0 }, { timeMs: start - 5000, bpm: 150 }, { timeMs: start + 99_999_000, bpm: 150 });
    const series = downsampleHeartRate(raw, start, 3600);
    expect(series.length).toBeLessThanOrEqual(180);
    expect(series.length).toBeGreaterThan(100);
    expect(series.every(([t, b]) => t >= 0 && t <= 3660 && b >= 119 && b <= 130)).toBe(true);
    expect(downsampleHeartRate([], start, 60)).toEqual([]);
    // A reading the validator would refuse is dropped here, not sent.
    expect(downsampleHeartRate([{ timeMs: start, bpm: 240 }, { timeMs: start + 1000, bpm: 235 }], start, 60)).toEqual([]);
  });
  it('adds up time in each zone and does not count a long gap', () => {
    const series = [[0, 100], [60, 150], [120, 185], [1000, 185]] as const;
    const z = timeInHeartRateZones(series, 200);
    expect(z[1]).toBe(60);
    expect(z[3]).toBe(60);
    expect(z[5]).toBe(60 + 60);
    expect(timeInHeartRateZones([], 200)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe('heart-rate series in activities', () => {
  it('fills a stored session that has none, and keeps one it has', async () => {
    const { fillFromDuplicate } = await import('../src/activities/duplicates.js');
    const series = [[0, 100], [60, 130], [120, 150]] as const;
    expect(fillFromDuplicate({}, { hrSeries: series }, 600).filled).toContain('hrSeries');
    expect(fillFromDuplicate({ hrSeries: [[0, 90], [30, 95], [60, 99]] }, { hrSeries: series }, 600).filled).not.toContain('hrSeries');
  });
});
