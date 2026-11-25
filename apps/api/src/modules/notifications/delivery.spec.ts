import { describe, expect, it } from 'vitest';
import { allowance, awake, byPriority, nextWake } from './delivery.js';

const at = (iso: string) => new Date(iso);

describe('quiet hours', () => {
  it('is awake from 08:00 to 21:59 local time', () => {
    expect(awake(at('2026-11-25T07:59:00Z'), 0)).toBe(false);
    expect(awake(at('2026-11-25T08:00:00Z'), 0)).toBe(true);
    expect(awake(at('2026-11-25T21:59:00Z'), 0)).toBe(true);
    expect(awake(at('2026-11-25T22:00:00Z'), 0)).toBe(false);
  });

  it('uses the athlete offset', () => {
    // 23:30 UTC is 08:30 in Tokyo (+9h) and 18:30 in New York (−5h).
    expect(awake(at('2026-11-25T23:30:00Z'), 540)).toBe(true);
    expect(awake(at('2026-11-25T23:30:00Z'), -300)).toBe(true);
    expect(awake(at('2026-11-25T23:30:00Z'), 0)).toBe(false);
  });

  it('holds a night push until the next local morning', () => {
    expect(nextWake(at('2026-11-25T23:10:00Z'), 0).toISOString()).toBe('2026-11-26T08:00:00.000Z');
    expect(nextWake(at('2026-11-26T03:00:00Z'), 0).toISOString()).toBe('2026-11-26T08:00:00.000Z');
    // Lisbon in summer (+1h): 08:00 local is 07:00 UTC.
    expect(nextWake(at('2026-07-01T01:00:00Z'), 60).toISOString()).toBe('2026-07-01T07:00:00.000Z');
  });
});

describe('daily cap', () => {
  it('keeps the last slot for someone waiting on you', () => {
    expect(allowance('guild', 4, 3)).toBe(0);
    expect(allowance('achievement', 4, 3)).toBe(0);
    expect(allowance('social', 4, 3)).toBe(1);
    expect(allowance('rivalry', 4, 4)).toBe(0);
  });

  it('sends invitations before routine news in one batch', () => {
    const order = byPriority([{ category: 'quest' as const }, { category: 'social' as const }, { category: 'organisation' as const }, { category: 'achievement' as const }]);
    expect(order.map((p) => p.category)).toEqual(['organisation', 'social', 'achievement', 'quest']);
  });
});
