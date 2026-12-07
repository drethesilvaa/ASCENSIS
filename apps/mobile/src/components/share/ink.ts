import { Platform } from 'react-native';
import { beltColour } from '@/components/game/Bjj';
import type { ShareCardData } from './data';

/** The card is always drawn on the logo's night ground, whatever the app theme. */
export const INK = { bg: '#0B0D14', text: '#EEEAF2', muted: '#B1A9BD', faint: '#857D93', gold: '#F2C97F', lume: '#B7A6C3', line: 'rgba(238,234,242,0.14)', panel: 'rgba(238,234,242,0.06)' };
export const OUTCOME_INK = { win: INK.gold, loss: '#E08A80', even: 'rgba(238,234,242,0.28)' } as const;
/** Layout unit: the card is designed 360 wide and scales to any width. */
export const BASE = 360;

/** Mix a colour toward white, so dark belt colours still read on the night ground. */
function lighten(hex: string, amount: number): string {
  const n = Number.parseInt(hex.replace('#', ''), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

/** The card's accent: the belt worn for BJJ (white reads as gold, black as its red bar), gold otherwise. */
export function accentFor(data: ShareCardData): string {
  const step = data.bjj?.belt?.stepKey;
  if (!step || step === 'white' || step.startsWith('grey') || step.startsWith('yellow')) return INK.gold;
  if (step === 'black') return '#E2675F';
  const base = beltColour(step);
  return base ? lighten(base, 0.38) : INK.gold;
}

/** A soft shadow, so white text on a clear background still reads on a bright photo. */
export const STICKER_SHADE = (u: number) => ({ textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 * u }, textShadowRadius: 10 * u });

type Box = Partial<Record<string, unknown>>;

/**
 * Sticker text with that shadow. A text layer cuts its shadow off at its own edges, which shows as a faint box
 * on a photo, so each line gets room around it that takes no space in the layout.
 */
export function shaded(u: number, style: object): object {
  const own = style as Box;
  const room = 14 * u;
  const out: Box = { ...STICKER_SHADE(u), ...own };
  for (const [side, axis] of [['Top', 'Vertical'], ['Bottom', 'Vertical'], ['Left', 'Horizontal'], ['Right', 'Horizontal']]) {
    const length = (kind: 'margin' | 'padding') => {
      const v = own[`${kind}${side}`] ?? own[`${kind}${axis}`] ?? own[kind];
      return typeof v === 'number' ? v : 0;
    };
    out[`padding${side}`] = length('padding') + room;
    out[`margin${side}`] = length('margin') - room;
  }
  if (typeof own.width === 'number') out.width = own.width + 2 * room;
  // The web caps one line of text at its parent's width, room included, which cut the end off numbers in
  // columns that hug their text. Native layout already allows for the negative margins.
  if (Platform.OS === 'web' && own.maxWidth === undefined) out.maxWidth = `calc(100% + ${2 * room}px)`;
  return out;
}
