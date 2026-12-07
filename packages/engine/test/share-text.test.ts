import { describe, expect, it } from 'vitest';
import { translate } from '../src/index.js';

/**
 * Every line the app hands to the share sheet (apps/mobile/src/lib/share.ts)
 * as the athlete would see it. Each must have a pt-PT entry, or Portuguese
 * athletes send English to their friends.
 */
const LINES = [
  "Train with me on Ascensis. Search for Rui once you're in. https://example.com/r/friend",
  "I'm a Human on Ascensis.",
  'My outubro de 2026 on Ascensis:',
  'My outubro de 2026 so far on Ascensis:',
  '12 sessions · 5h 10m · 9 active days',
  'Most trained: Running (3h 10m)',
  '1 personal record',
  '3 personal records',
  'New rank: Silver',
  'Train with me: https://example.com/r/friend',
  'Join my guild Wolves [WLF] on Ascensis. Search for WLF under Social → Guilds. Invite code: ABC123.',
  'Join my guild Wolves [WLF] on Ascensis. Search for WLF under Social → Guilds.',
  '1 year at this belt, 120 mat hours since my last promotion.',
  '8 months at this belt, 120 mat hours since my last promotion.',
  'My path: White → Blue',
  'Tracked on Ascensis.',
  'Join Wolves on Ascensis: https://example.com/c/abc',
  'Join Wolves on Ascensis with the code ABC.',
  'Join me in Ascensis',
  'Invite code at sign-up: ABCD2345',
  'When you create your account, enter the invite code ABCD2345.',
  'You are invited to the guild Wolves [WLF] on Ascensis.',
  'Once you are in, search for WLF under Social → Guilds.',
  '1 friend has joined with your code.',
  '3 friends have joined with your code.',
  'Creator or invite code (optional)',
  'I finished ahead of Ana in a 7-day Distance rivalry on Ascensis: 10 km to 8 km.',
  'Ana and I finished level in a 7-day Distance rivalry on Ascensis.',
  'Ana edged me in a 7-day Distance rivalry on Ascensis. Rematch is on.',
];

describe('share sheet text', () => {
  it.each(LINES)('has a pt-PT entry: %s', (line) => {
    const pt = translate('pt', line);
    expect(pt).not.toBe(line);
    // A half-translated line ("O meu October 2026 on…") is worse than none: no English function words may be left.
    expect(pt).not.toMatch(/(?<![\p{L}])(on|at|the|my|since|with|and|in a)(?![\p{L}])/u);
  });
});
