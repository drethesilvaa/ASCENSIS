import { useEffect, useState } from 'react';
import { isReality } from '@/edition';
import { catalogs, isRtlLocale, realityCatalogs, type Locale, type TranslationKey } from '@/locales';

const listeners = new Set<() => void>();
let currentLocale: Locale = detectLocale();

function detectLocale(): Locale {
  const raw = typeof navigator !== 'undefined' ? navigator.language : undefined;
  const language = (raw ?? 'en').split('-')[0] as Locale;
  return language in catalogs ? language : 'en';
}

export function getLocale(): Locale { return currentLocale; }
export function isRTL(): boolean { return isRtlLocale(currentLocale); }
export function textDirection(): 'ltr' | 'rtl' { return isRTL() ? 'rtl' : 'ltr'; }
export function setLocale(locale: Locale): void { currentLocale = locale; listeners.forEach((listener) => listener()); }

export function t(key: TranslationKey, vars?: Record<string, string | number>): string {
  // Locales may be partial (Track A strings fall back to English until translated).
  // Reality wording wins over the shared text: this locale's, then English Reality before the shared English.
  const reality = isReality ? realityCatalogs[currentLocale]?.[key] ?? (currentLocale in realityCatalogs ? undefined : realityCatalogs.en?.[key]) : undefined;
  const template: string = reality ?? (catalogs[currentLocale] as Partial<Record<TranslationKey, string>>)[key] ?? (isReality ? realityCatalogs.en?.[key] : undefined) ?? catalogs.en[key] ?? key;
  return Object.entries(vars ?? {}).reduce((value, [name, replacement]) => value.replaceAll(`{${name}}`, String(replacement)), template);
}

export function useT() {
  const [, redraw] = useState(0);
  useEffect(() => {
    const listener = () => redraw((value) => value + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return { t, locale: currentLocale, setLocale };
}

export const supportedLocales: Locale[] = ['en', 'pt', 'es', 'fr', 'de', 'ar'];
