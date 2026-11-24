import { intlLocale, type Lang } from '@ascensis/engine';

/**
 * The app's current language, with no React Native imports, so plain modules
 * (and their Node tests) can read it. `@/lib/i18n` sets it at startup.
 */
let current: Lang = 'en';
const listeners = new Set<() => void>();

export const getLocale = (): Lang => current;
/** BCP 47 tag for dates and numbers in the app's language. */
export const dateLocale = (): string => intlLocale(current);
export function setLocale(locale: Lang): void {
  current = locale;
  listeners.forEach((listener) => listener());
}
export function onLocaleChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
