import { type TextStyle } from 'react-native';
import { scheme } from './scheme';

/**
 * Ascensis design tokens — "minimal premium".
 *
 * Warm off-whites, muted nature accents and editorial type. Surfaces are
 * separated by tone, not by borders; type does the work of hierarchy.
 * Colour still means something — rank, race, confidence, state — and is
 * never decoration. The fantasy lives in the art and the words, not in
 * ornament.
 */
const light = {
  bg: '#F4F0E9',
  bgDeep: '#E7E0D5',
  surface: '#FBF9F5',
  surfaceRaised: '#F0EBE3',
  surfaceSunken: '#E8E1D8',
  line: '#D8D0C5',
  lineStrong: '#B8AEA0',

  text: '#2B2A27',
  textMuted: '#6E6A63',
  textFaint: '#8A8379',
  textInverse: '#FBF9F5',

  gold: '#A87945',
  goldDeep: '#7D5B35',
  goldSoft: 'rgba(168,121,69,0.14)',
  lume: '#718B9B',
  lumeSoft: 'rgba(113,139,155,0.14)',

  success: '#4E8065',
  successSoft: 'rgba(78,128,101,0.14)',
  warning: '#A66F36',
  warningSoft: 'rgba(166,111,54,0.14)',
  danger: '#B25E54',
  dangerSoft: 'rgba(178,94,84,0.14)',

  overlay: 'rgba(43,42,39,0.58)',
};

/** The same palette inverted: warm charcoal surfaces, parchment text, and accents lifted so they keep their contrast. */
const dark: Record<keyof typeof light, string> = {
  bg: '#15130F',
  bgDeep: '#0E0D0A',
  surface: '#1E1B17',
  surfaceRaised: '#28241E',
  surfaceSunken: '#110F0C',
  line: '#353029',
  lineStrong: '#4D463B',

  text: '#EEE8DE',
  textMuted: '#B3AB9E',
  textFaint: '#8C8478',
  textInverse: '#15130F',

  gold: '#C99A62',
  goldDeep: '#DDB27C',
  goldSoft: 'rgba(201,154,98,0.18)',
  lume: '#93ADBD',
  lumeSoft: 'rgba(147,173,189,0.18)',

  success: '#73A88A',
  successSoft: 'rgba(115,168,138,0.18)',
  warning: '#CF9558',
  warningSoft: 'rgba(207,149,88,0.18)',
  danger: '#D9847A',
  dangerSoft: 'rgba(217,132,122,0.18)',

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
  stale: 'Stale — retest suggested',
  expired: 'Expired — retest suggested',
};

/** Minimum touch target, per platform guidelines. */
export const HIT = 44;
