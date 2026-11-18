import { describe, expect, it } from 'vitest';
import { catalogs, isRtlLocale, type Locale } from '../src/locales';

describe('locale coverage and direction', () => {
  it('keeps every supported locale key-complete', () => {
    const keys = Object.keys(catalogs.en);
    for (const locale of ['pt', 'es', 'fr', 'de', 'ar'] as Locale[]) expect(Object.keys(catalogs[locale])).toEqual(keys);
  });

  it('marks Arabic as the RTL locale', () => {
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('pt')).toBe(false);
  });
});
