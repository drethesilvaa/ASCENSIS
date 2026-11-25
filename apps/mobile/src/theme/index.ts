import { type TextStyle } from 'react-native';
import { scheme } from './scheme';

/**
 * Ascensis design tokens: "minimal premium", drawn from the logo.
 *
 * Night navy, lavender and dusk-violet mountains, and the gold of the ring
 * and trail. Gold is the primary accent, violet (`lume`) the second. Surfaces are
 * separated by tone, not by borders; type does the work of hierarchy.
 * Every text token meets WCAG AA (4.5:1) on every surface and on its own
 * soft tint, in both schemes; `readable()` holds data colours to the same bar.
 * Colour still means something: rank, race, confidence, state, and is
 * never decoration. The fantasy lives in the art and the words, not in
 * ornament.
 */
const light = {
  bg: '#F5F3F7',
  bgDeep: '#E9E5EE',
  surface: '#FCFBFD',
  surfaceRaised: '#F0EDF4',
  surfaceSunken: '#E6E2EC',
  line: '#DAD4E2',
  lineStrong: '#B5ADC2',
  /** Outline of inputs and other controls: 3:1 against every surface (WCAG 1.4.11). */
  field: '#857E92',

  text: '#1B1A24',
  textMuted: '#5E586C',
  textFaint: '#676271',
  textInverse: '#FCFBFD',

  gold: '#805E23',
  goldDeep: '#664815',
  goldSoft: 'rgba(128,94,35,0.14)',
  lume: '#715D7D',
  lumeSoft: 'rgba(113,93,125,0.14)',

  success: '#386F55',
  successSoft: 'rgba(56,111,85,0.14)',
  warning: '#8F5724',
  warningSoft: 'rgba(143,87,36,0.14)',
  danger: '#A14944',
  dangerSoft: 'rgba(161,73,68,0.14)',

  overlay: 'rgba(27,26,36,0.58)',
};

/** The logo's own ground: night-navy surfaces, lavender-white text, ring gold and peak lavender as accents. */
const dark: Record<keyof typeof light, string> = {
  bg: '#0B0D14',
  bgDeep: '#07090E',
  surface: '#15141D',
  surfaceRaised: '#1E1C28',
  surfaceSunken: '#090B10',
  line: '#2A2735',
  lineStrong: '#3E3A4C',
  field: '#857D93',

  text: '#EEEAF2',
  textMuted: '#B1A9BD',
  textFaint: '#8A8398',
  textInverse: '#0B0D14',

  gold: '#F2C97F',
  goldDeep: '#D4AA62',
  goldSoft: 'rgba(242,201,127,0.16)',
  lume: '#B7A6C3',
  lumeSoft: 'rgba(183,166,195,0.16)',

  success: '#7DB394',
  successSoft: 'rgba(125,179,148,0.18)',
  warning: '#E0A15E',
  warningSoft: 'rgba(224,161,94,0.18)',
  danger: '#E08A80',
  dangerSoft: 'rgba(224,138,128,0.18)',

  overlay: 'rgba(0,0,0,0.66)',
};

export const colors: Record<keyof typeof light, string> = scheme === 'dark' ? dark : light;
export const isDark = scheme === 'dark';

const channel = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
const luminance = (h: string) => {
  const [r, g, b] = [0, 1, 2].map((i) => { const v = channel(h, i) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
const THEME_VALUES = new Set(Object.values(colors).map((c) => c.toUpperCase()));
const readableCache = new Map<string, string>();

/**
 * A data colour (rank, class, race, league, medal) as close to itself as it can
 * stay while meeting WCAG contrast on this scheme's surfaces: 4.5:1 for text,
 * 3:1 for icons and other graphics. The identity palettes were drawn for the
 * night ground, so in light mode the pale ones are deepened toward the text
 * colour, keeping their hue. Theme tokens already pass and are returned as is,
 * and so are white, black and anything that is not a plain #RRGGBB, which are
 * set deliberately on a fill or a photo.
 */
export function readable(color: string, min = 4.5): string {
  if (!/^#[0-9a-f]{6}$/i.test(color) || THEME_VALUES.has(color.toUpperCase())) return color;
  const key = `${color}|${min}`;
  const hit = readableCache.get(key);
  if (hit) return hit;
  const lum = luminance(color);
  let out = color;
  if (lum > 0.01 && lum < 0.9) {
    const grounds = [colors.surface, colors.bg, colors.surfaceRaised];
    const toward = colors.text;
    for (let k = 0; k <= 1.0001; k += 0.02) {
      const c = '#' + [0, 1, 2].map((i) => Math.round(channel(color, i) + (channel(toward, i) - channel(color, i)) * k).toString(16).padStart(2, '0')).join('');
      out = c;
      if (grounds.every((g) => contrast(c, g) >= min)) break;
    }
  }
  readableCache.set(key, out);
  return out;
}
export { scheme, themePreference, setThemePreference, type ThemePreference } from './scheme';

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const;

export const fonts = {
  /** One modern UI family keeps the product contemporary and legible. */
  display: 'Inter_700Bold',
  displayBold: 'Inter_700Bold',
  wordmark: 'Inter_700Bold',
  lore: 'Inter_500Medium',
  loreRegular: 'Inter_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
  /** Poster numerals on share cards. */
  poster: 'Inter_900Black',
} as const;

export const type = {
  display: { fontFamily: fonts.display, fontSize: 36, lineHeight: 42, letterSpacing: -0.8, color: colors.text },
  wordmark: { fontFamily: fonts.wordmark, fontSize: 30, lineHeight: 38, letterSpacing: 2.5, color: colors.text },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.5, color: colors.text },
  heading: { fontFamily: fonts.bodySemiBold, fontSize: 16, lineHeight: 22, letterSpacing: -0.1, color: colors.text },
  label: { fontFamily: fonts.bodyMedium, fontSize: 11, lineHeight: 14, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textFaint },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  bodyStrong: { fontFamily: fonts.bodySemiBold, fontSize: 15, lineHeight: 22, color: colors.text },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  tiny: { fontFamily: fonts.body, fontSize: 11, lineHeight: 15, color: colors.textFaint },
  lore: { fontFamily: fonts.lore, fontSize: 16, lineHeight: 23, color: colors.textMuted },
  number: { fontFamily: fonts.body, fontSize: 44, lineHeight: 50, fontWeight: '200', letterSpacing: -1.5, color: colors.text, fontVariant: ['tabular-nums'] },
  numberSmall: { fontFamily: fonts.body, fontSize: 20, lineHeight: 26, fontWeight: '300', letterSpacing: -0.4, color: colors.text, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

export const confidenceColor: Record<string, string> = {
  none: colors.textFaint,
  provisional: colors.warning,
  developing: colors.lume,
  established: colors.success,
};

export const confidenceLabel: Record<string, string> = {
  none: 'Not assessed',
  provisional: 'Provisional',
  developing: 'Developing',
  established: 'Established',
};

export const freshnessLabel: Record<string, string> = {
  none: 'No evidence',
  fresh: 'Fresh',
  aging: 'Aging',
  stale: 'Stale, retest suggested',
  expired: 'Expired, retest suggested',
};

/** Minimum touch target, per platform guidelines. */
export const HIT = 44;
