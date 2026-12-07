import { describe, expect, it } from 'vitest';
import { conditionMet, DEFAULT_ACHIEVEMENTS, noLongerEarned, recruiterTier } from '../src/index.js';

describe('recruiting trophies', () => {
  it('sets the badge tier from the highest trophy earned', () => {
    expect(recruiterTier([])).toBe(0);
    expect(recruiterTier(['first_recruit'])).toBe(1);
    expect(recruiterTier(['first_recruit', 'three_recruits'])).toBe(2);
    expect(recruiterTier(['ten_recruits', 'first_recruit', 'three_recruits'])).toBe(3);
    expect(recruiterTier(['games_25', 'banner'])).toBe(0);
  });

  it('counts invited friends, gives no XP, and keeps a trophy once earned', () => {
    const defs = DEFAULT_ACHIEVEMENTS.filter((d) => d.condition.kind === 'friends_invited');
    expect(defs.map((d) => d.key)).toEqual(['first_recruit', 'three_recruits', 'ten_recruits']);
    expect(defs.every((d) => d.xp === 0)).toBe(true);
    const facts = { friendsInvited: 3 } as Parameters<typeof conditionMet>[1];
    expect(defs.map((d) => conditionMet(d.condition, facts))).toEqual([true, true, false]);
    // A friend later leaving takes the count down, not the trophy.
    expect(noLongerEarned(defs, { friendsInvited: 0 } as typeof facts, new Set(defs.map((d) => d.key)))).toEqual([]);
  });
});
