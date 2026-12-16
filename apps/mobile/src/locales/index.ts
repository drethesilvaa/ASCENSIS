import { aEn, aPt, aRealityEn, aRealityPt } from './track-a';
import { cycleEn, cyclePt } from './cycle';
import { proEn, proPt } from './pro';

/** English is the default; European Portuguese (pt-PT) is the other supported language. */
export type Locale = 'en' | 'pt';
const auth = {
  en: { 'auth.createAccount': 'Create your account', 'auth.verifyEmail': 'Check your email to verify your account.', 'auth.forgotPassword': 'Forgot password?', 'auth.resetSent': 'If an account exists, we sent reset instructions.' },
  pt: { 'auth.createAccount': 'Criar a tua conta', 'auth.verifyEmail': 'Verifica o teu email para confirmar a conta.', 'auth.forgotPassword': 'Esqueceste-te da palavra-passe?', 'auth.resetSent': 'Se existir uma conta, enviámos instruções de recuperação.' },
} as const;

/** Every locale has the complete key set. */
export const catalogs = {
  en: { ...aEn, ...auth.en, ...cycleEn, ...proEn },
  pt: { ...aPt, ...auth.pt, ...cyclePt, ...proPt },
} as const;
export type TranslationKey = keyof typeof catalogs.en;

/** Reality edition wording, checked before the catalogs above. Locales without their own fall back to the English Reality text. */
export const realityCatalogs: Partial<Record<Locale, Partial<Record<TranslationKey, string>>>> = { en: aRealityEn, pt: aRealityPt };

