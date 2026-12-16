import { describe, expect, it } from 'vitest';
import { sharingLevel, sharingPatch, switchedOff } from '../src/lib/sharing';

describe('what friends see', () => {
  it('reads back the level it writes', () => {
    for (const level of ['summary', 'full', 'maps'] as const) {
      expect(sharingLevel(sharingPatch(level) as unknown as Parameters<typeof sharingLevel>[0])).toBe(level);
    }
  });

  it('ticks no level when part of a full session is switched off', () => {
    const mix = { publicRecentActivities: true, publicSessionDetails: true, publicActivityPhotos: true, publicMatchResults: false };
    expect(sharingLevel(mix)).toBeNull();
    expect(switchedOff(mix)).toEqual(['matches']);
    expect(sharingLevel({ ...mix, publicSessionDetails: false })).toBe('summary');
  });

  it('shares maps only when asked to, and nothing when sessions are off', () => {
    expect(sharingPatch('full').publicActivityRoutes).toBe(false);
    expect(sharingLevel({ publicRecentActivities: false, publicSessionDetails: true })).toBeNull();
  });
});
