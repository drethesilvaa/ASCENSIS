import { describe, expect, it } from 'vitest';
import { PT } from '../src/i18n/pt.js';
import { SPORT_FAMILIES, SPORT_STICKERS, STICKERS, VIBE_IDS, getSticker, isVibeId, ownedStickerIds, stickerBook, stickerProgress, suggestVibe, vibeOutcome } from '../src/index.js';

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

describe('sport stickers (phase 2)', () => {
  it('5 days of a sport unlock its base sticker, never fewer', () => {
    expect(ownedStickerIds({})).toEqual([]);
    expect(ownedStickerIds({ sportDays: { running: 4 } })).toEqual([]);
    expect(ownedStickerIds({ sportDays: { running: 5 } })).toEqual(['sport_running']);
  });

  it('either racket sport earns the racket sticker', () => {
    expect(ownedStickerIds({ sportDays: { padel: 5 } })).toEqual(['sport_racket']);
  });

  it('para swimming earns the swimming sticker', () => {
    expect(ownedStickerIds({ sportDays: { para_swimming: 5 } })).toEqual(['sport_swimming']);
  });

  it('every sport family has a sticker', () => {
    const covered = new Set(SPORT_STICKERS.flatMap((d) => d.families));
    expect(SPORT_FAMILIES.filter((f) => !covered.has(f.key))).toEqual([]);
  });

  it('variants follow the practice ladder, by days or by the trophy', () => {
    expect(ownedStickerIds({ sportDays: { bjj: 50 } })).toEqual(['sport_bjj', 'sport_bjj_blue', 'sport_bjj_purple']);
    // A trophy alone is enough (several rules can grant one sticker).
    expect(ownedStickerIds({ sportDays: { bjj: 5 }, trophies: ['practice_bjj_4'] })).toContain('sport_bjj_black');
  });

  it('reports progress for locked stickers', () => {
    const blue = SPORT_STICKERS.find((d) => d.id === 'sport_bjj_blue')!;
    expect(stickerProgress(blue, { sportDays: { bjj: 4 } })).toEqual({ current: 4, target: 10 });
  });

  it('the book lists every sport family once', () => {
    const book = stickerBook();
    const fams = book.flatMap((s) => [...s.stickers.flatMap((d) => d.families), ...s.waiting.map((w) => w.family)]);
    expect(new Set(fams).size).toBe(SPORT_FAMILIES.length);
  });
});
