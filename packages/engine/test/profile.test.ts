import { describe, expect, it } from 'vitest';
import { checkProfileBasics } from '../src/config/profile.js';

describe('profile basics', () => {
  it('accepts empty and ordinary values', () => {
    expect(checkProfileBasics({}, 2026)).toEqual([]);
    expect(checkProfileBasics({ birthYear: 1990, heightCm: 175, bodyweightKg: 72.5 }, 2026)).toEqual([]);
  });

  it('matches the API limits, including the minimum age', () => {
    expect(checkProfileBasics({ birthYear: 2013 }, 2026)).toEqual([]);
    expect(checkProfileBasics({ birthYear: 2014 }, 2026)[0]?.message).toMatch(/at least 13/);
    expect(checkProfileBasics({ birthYear: 94 }, 2026)[0]?.message).toMatch(/four-digit/);
    expect(checkProfileBasics({ heightCm: 5.9 }, 2026)[0]?.field).toBe('heightCm');
    expect(checkProfileBasics({ bodyweightKg: 400 }, 2026)[0]?.field).toBe('bodyweightKg');
  });
});
