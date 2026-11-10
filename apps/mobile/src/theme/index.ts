import { Platform, type TextStyle } from 'react-native';

/**
 * Ascensis design tokens — "minimal premium".
 *
 * Warm neutral blacks, ivory text and a single champagne accent. Surfaces are
 * separated by tone, not by borders; type does the work of hierarchy.
 * Colour still means something — rank, race, confidence, state — and is
 * never decoration. The fantasy lives in the art and the words, not in
 * ornament.
 */
export const colors = {
  bg: '#0C0C0E',
  bgDeep: '#08080A',
  surface: '#151518',
  surfaceRaised: '#1D1D21',
  surfaceSunken: '#111113',
  line: '#232327',
  lineStrong: '#34343A',

  text: '#F3F1EC',
  textMuted: '#A3A19B',
  textFaint: '#66655F',
  textInverse: '#0C0C0E',

  gold: '#CDB88A',
  goldDeep: '#8A7A57',
  goldSoft: 'rgba(205,184,138,0.12)',
  lume: '#A9C9CF',
  lumeSoft: 'rgba(169,201,207,0.12)',

  success: '#8EC5A2',
  successSoft: 'rgba(142,197,162,0.12)',
  warning: '#D8B36E',
  warningSoft: 'rgba(216,179,110,0.12)',
  danger: '#D98B82',
  dangerSoft: 'rgba(217,139,130,0.12)',

  overlay: 'rgba(8,8,10,0.96)',
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const;

export const fonts = {
  /** Editorial serif for titles. */
  display: 'CormorantGaramond_600SemiBold',
  displayBold: 'CormorantGaramond_700Bold',
  /** Engraved capitals, kept for the wordmark only. */
  wordmark: 'Cinzel_600SemiBold',
  lore: 'CormorantGaramond_500Medium_Italic',
  loreRegular: 'CormorantGaramond_500Medium',
  body: Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui' }) as string,
} as const;

export const type = {
  display: { fontFamily: fonts.display, fontSize: 36, lineHeight: 42, letterSpacing: -0.2, color: colors.text },
  wordmark: { fontFamily: fonts.wordmark, fontSize: 30, lineHeight: 38, letterSpacing: 8, color: colors.text },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.1, color: colors.text },
  heading: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: -0.1, color: colors.text },
  label: { fontFamily: fonts.body, fontSize: 11, lineHeight: 14, letterSpacing: 1.2, fontWeight: '500', textTransform: 'uppercase', color: colors.textFaint },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  bodyStrong: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, fontWeight: '600', color: colors.text },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  tiny: { fontFamily: fonts.body, fontSize: 11, lineHeight: 15, color: colors.textFaint },
  lore: { fontFamily: fonts.lore, fontSize: 18, lineHeight: 26, color: colors.textMuted },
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
