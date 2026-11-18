import { describe, expect, it } from 'vitest';
import { aEn, aPt } from '../src/locales/track-a';

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('Track A catalog (A15)', () => {
  it('translations only use known keys and the same placeholders', () => {
    for (const [key, value] of Object.entries(aPt)) {
      expect(aEn, key).toHaveProperty(key);
      expect(vars(value!), key).toEqual(vars(aEn[key as keyof typeof aEn]));
    }
  });

  it('Portuguese covers every key', () => {
    const missing = Object.keys(aEn).filter((k) => !(k in aPt));
    expect(missing).toEqual([]);
  });

  it('keys follow a.<screen>.<name>', () => {
    for (const key of Object.keys(aEn)) expect(key).toMatch(/^a\.[a-z]+\.[A-Za-z0-9._]+$/);
  });
});
