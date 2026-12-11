import { describe, expect, it } from 'vitest';
import { PT } from '../src/i18n/pt.js';
import { STICKERS, VIBE_IDS, getSticker, isVibeId, suggestVibe, vibeOutcome } from '../src/index.js';

describe('sticker catalogue', () => {
  it('holds the 14 free session vibes, each named in pt-PT', () => {
    expect(STICKERS).toHaveLength(14);
    for (const s of STICKERS) {
      expect(s.tier).toBe('free');
      expect(PT[s.name], s.name).toBeTruthy();
    }
    expect(getSticker('sore')?.name).toBe('Sore');
    expect(isVibeId('pr')).toBe(true);
    expect(isVibeId('bjj')).toBe(false);
    expect(new Set(VIBE_IDS).size).toBe(VIBE_IDS.length);
  });
});

describe('suggestVibe', () => {
  it('puts the biggest news first', () => {
    expect(suggestVibe({ typeKey: 'running', hasRecord: true, hasTrophy: true })).toBe('pr');
    expect(suggestVibe({ typeKey: 'running', hasTrophy: true })).toBe('proud');
    expect(suggestVibe({ typeKey: 'trophy', kind: 'trophy' })).toBe('proud');
    expect(suggestVibe({ typeKey: 'bjj', competition: { medal: true } })).toBe('proud');
    expect(suggestVibe({ typeKey: 'bjj', competition: { medal: false } })).toBe('determined');
  });
  it('reads effort, the hour and the sport', () => {
    expect(suggestVibe({ typeKey: 'running', durationSec: 2 * 3600 })).toBe('exhausted');
    expect(suggestVibe({ typeKey: 'running', durationSec: 1800, startHour: 6 })).toBe('coffee');
    expect(suggestVibe({ typeKey: 'running', startHour: 2 })).toBe('hyped');
    expect(suggestVibe({ typeKey: 'yoga' })).toBe('chill');
    expect(suggestVibe({ typeKey: 'strength_training' })).toBe('determined');
    expect(suggestVibe({ typeKey: 'football' })).toBe('hyped');
    expect(suggestVibe({ typeKey: 'unknown_type' })).toBe('hyped');
  });
  it('names the outcome against the suggestion', () => {
    expect(vibeOutcome('pr', 'pr')).toBe('kept');
    expect(vibeOutcome('pr', 'sore')).toBe('swapped');
    expect(vibeOutcome('pr', null)).toBe('removed');
  });
});
