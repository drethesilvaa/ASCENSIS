import { describe, expect, it } from 'vitest';
import { catalogs, type Locale } from '../src/locales';

describe('locale coverage', () => {
  it('keeps every supported locale key-complete', () => {
    const keys = Object.keys(catalogs.en);
    for (const locale of ['pt'] as Locale[]) expect(Object.keys(catalogs[locale])).toEqual(keys);
  });
});
