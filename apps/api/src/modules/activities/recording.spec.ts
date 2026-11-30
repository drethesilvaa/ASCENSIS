import { describe, expect, it } from 'vitest';
import { changesRecording } from './recording.js';

const recorded = { startedAt: '2026-11-30T18:37:00.000Z', durationSec: 307, metrics: { distanceKm: 1.41, splitsSecPerKm: [191] } };

describe('changesRecording', () => {
  it('keeps a session recorded when only effort, notes or sets change', () => {
    expect(changesRecording(recorded, { ...recorded, metrics: { ...recorded.metrics, rpe: 7 } })).toBe(false);
  });

  it('treats a new time, start or GPS distance as a hand edit', () => {
    expect(changesRecording(recorded, { ...recorded, durationSec: 300 })).toBe(true);
    expect(changesRecording(recorded, { ...recorded, startedAt: '2026-11-30T18:30:00.000Z' })).toBe(true);
    expect(changesRecording(recorded, { ...recorded, metrics: { ...recorded.metrics, distanceKm: 1.5 } })).toBe(true);
  });

  it('reads the same instant in another format as unchanged', () => {
    expect(changesRecording(recorded, { ...recorded, startedAt: '2026-11-30T18:37:00Z' })).toBe(false);
  });
});
