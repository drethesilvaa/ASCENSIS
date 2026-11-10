import { Platform, type TextStyle } from 'react-native';

/**
 * Ascensis design tokens.
 *
 * Direction: ink-dark surfaces, parchment text, one metal accent (Lume gold)
 * and one light accent (Lume cyan). Colour is used to mean something —
 * rank, race, confidence, state — never as decoration, and gradients are
 * limited to a single atmospheric glow behind screen headers.
 */
export const colors = {
  bg: '#0B0D14',
  bgDeep: '#07080D',
  surface: '#121622',
  surfaceRaised: '#1A1F2E',
  surfaceSunken: '#0E111A',
  line: '#262C3D',
  lineStrong: '#3A4259',

  text: '#ECE8DD',
  textMuted: '#A3A9B8',
  textFaint: '#6B7285',
  textInverse: '#12100A',

  gold: '#D9B76A',
  goldDeep: '#9C7F3F',
  goldSoft: 'rgba(217,183,106,0.14)',
  lume: '#8FD3E3',
  lumeSoft: 'rgba(143,211,227,0.14)',

  success: '#7FCF9A',
  successSoft: 'rgba(127,207,154,0.14)',
  warning: '#E3B45A',
  warningSoft: 'rgba(227,180,90,0.14)',
  danger: '#E07A7A',
  dangerSoft: 'rgba(224,122,122,0.14)',

  overlay: 'rgba(5,6,10,0.95)',
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { sm: 6, md: 10, lg: 16, pill: 999 } as const;

export const fonts = {
  display: 'Cinzel_600SemiBold',
  displayBold: 'Cinzel_700Bold',
  lore: 'CormorantGaramond_500Medium_Italic',
  loreRegular: 'CormorantGaramond_500Medium',
  body: Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui' }) as string,
} as const;

export const type = {
  display: { fontFamily: fonts.displayBold, fontSize: 30, lineHeight: 38, letterSpacing: 0.6, color: colors.text },
  title: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, letterSpacing: 0.4, color: colors.text },
  heading: { fontFamily: fonts.display, fontSize: 16, lineHeight: 22, letterSpacing: 0.5, color: colors.text },
  label: { fontFamily: fonts.body, fontSize: 11, lineHeight: 14, letterSpacing: 1.4, fontWeight: '600', textTransform: 'uppercase', color: colors.textFaint },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  bodyStrong: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, fontWeight: '600', color: colors.text },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  tiny: { fontFamily: fonts.body, fontSize: 11, lineHeight: 15, color: colors.textFaint },
  lore: { fontFamily: fonts.lore, fontSize: 18, lineHeight: 26, color: colors.textMuted },
  number: { fontFamily: fonts.displayBold, fontSize: 34, lineHeight: 40, letterSpacing: 0.5, color: colors.text, fontVariant: ['tabular-nums'] },
  numberSmall: { fontFamily: fonts.display, fontSize: 18, lineHeight: 24, color: colors.text, fontVariant: ['tabular-nums'] },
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
