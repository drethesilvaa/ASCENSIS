import { fillTemplate, toLang, translate } from '@ascensis/engine';
import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { isReality } from '@/edition';
import { catalogs, realityCatalogs, type Locale, type TranslationKey } from '@/locales';
import { reloadApp } from '@/theme/scheme';
import { dateLocale, getLocale, onLocaleChange, setLocale } from './state';

/**
 * The app's language. English is the default; a phone set to Portuguese gets
 * European Portuguese until the athlete picks a language in Settings. The
 * choice is read synchronously at startup (like the theme), so every screen,
 * including text built when a module loads, is drawn in one language.
 */
export type LanguagePreference = 'system' | Locale;
export const supportedLocales: Locale[] = ['en', 'pt'];

const KEY = 'ascensis.language';
const web = Platform.OS === 'web';

function readPreference(): LanguagePreference {
  try {
    const value = web ? globalThis.localStorage?.getItem(KEY) : SecureStore.getItem(KEY);
    return value === 'en' || value === 'pt' ? value : 'system';
  } catch {
    return 'system';
  }
}

function deviceLanguage(): Locale {
  try {
    return toLang(getLocales()[0]?.languageTag);
  } catch {
    return 'en';
  }
}

export const deviceLocale: Locale = deviceLanguage();
export const languagePreference: LanguagePreference = readPreference();
setLocale(languagePreference === 'system' ? deviceLocale : languagePreference);
export { dateLocale, getLocale, setLocale };

/** Save the choice and restart the app in that language. */
export async function setLanguagePreference(preference: LanguagePreference): Promise<void> {
  if (web) globalThis.localStorage?.setItem(KEY, preference);
  else await SecureStore.setItemAsync(KEY, preference);
  const next = preference === 'system' ? deviceLocale : preference;
  if (next !== getLocale()) await reloadApp();
}

/** Keyed catalogue text (`a.<screen>.<name>`). */
export function t(key: TranslationKey, vars?: Record<string, string | number>): string {
  // Reality wording wins over the shared text: this locale's, then English Reality before the shared English.
  const reality = isReality ? realityCatalogs[getLocale()]?.[key] ?? (getLocale() in realityCatalogs ? undefined : realityCatalogs.en?.[key]) : undefined;
  const template: string = reality ?? (catalogs[getLocale()] as Partial<Record<TranslationKey, string>>)[key] ?? (isReality ? realityCatalogs.en?.[key] : undefined) ?? catalogs.en[key] ?? key;
  return fillTemplate(template, vars);
}

/**
 * English text in the app's language, from the shared dictionary
 * (packages/engine/src/i18n/pt.ts). `<T>`, `Button` and the other UI
 * primitives call this on their text already; use it directly for text that
 * reaches the screen another way (alerts, share sheets, native widgets).
 */
export function tr(text: string, vars?: Record<string, string | number>): string {
  return fillTemplate(translate(getLocale(), text), vars);
}

/** `tr` for optional text. */
export const trMaybe = <S extends string | undefined | null>(text: S): S => (typeof text === 'string' ? (tr(text) as S) : text);

export function useT() {
  const [, redraw] = useState(0);
  useEffect(() => {
    const off = onLocaleChange(() => redraw((value) => value + 1));
    return () => { off(); };
  }, []);
  return { t, tr, locale: getLocale(), setLocale };
}

// Alerts are the one piece of text that never passes through a UI primitive: translate them here once.
if (getLocale() !== 'en') {
  const alert = Alert.alert.bind(Alert);
  Alert.alert = (title, message, buttons, options) =>
    alert(trMaybe(title), trMaybe(message), buttons?.map((b) => ({ ...b, text: trMaybe(b.text) })), options);
}

type Child = string | number | boolean | null | undefined | object;
const isPlain = (c: Child): c is string | number | boolean | null | undefined => c == null || typeof c !== 'object';

/**
 * Text children in the app's language. Plain children ("Level ", 4) are joined
 * first so runtime text matches its dictionary template ("Level {0}");
 * children mixing in elements are translated piece by piece.
 */
export function localizeChildren<C>(children: C): C {
  if (getLocale() === 'en') return children;
  if (typeof children === 'string') return tr(children) as C;
  if (!Array.isArray(children)) return children;
  const list = children as Child[];
  if (list.every(isPlain)) {
    const joined = list.filter((c) => c != null && typeof c !== 'boolean').join('');
    return (joined ? tr(joined) : children) as C;
  }
  return list.map((c) => (typeof c === 'string' ? tr(c) : c)) as C;
}
