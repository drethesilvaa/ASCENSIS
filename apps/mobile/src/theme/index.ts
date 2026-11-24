import { type TextStyle } from 'react-native';
import { scheme } from './scheme';

/**
 * Ascensis design tokens: "minimal premium", drawn from the logo.
 *
 * Night navy, lavender and dusk-violet mountains, and the gold of the ring
 * and trail. Gold is the primary accent, violet (`lume`) the second. Surfaces are
 * separated by tone, not by borders; type does the work of hierarchy.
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

  text: '#1B1A24',
  textMuted: '#5E586C',
  textFaint: '#857E92',
  textInverse: '#FCFBFD',

  gold: '#A67A2E',
  goldDeep: '#7E5A1C',
  goldSoft: 'rgba(166,122,46,0.14)',
  lume: '#746081',
  lumeSoft: 'rgba(116,96,129,0.14)',

  success: '#3F7D5F',
  successSoft: 'rgba(63,125,95,0.14)',
  warning: '#A5652A',
  warningSoft: 'rgba(165,101,42,0.14)',
  danger: '#B0504A',
  dangerSoft: 'rgba(176,80,74,0.14)',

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

  text: '#EEEAF2',
  textMuted: '#B1A9BD',
  textFaint: '#857D93',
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
