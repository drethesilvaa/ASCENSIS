import { describe, expect, it } from 'vitest';
import { challengeTargetRange } from '../src/quests/challenge-limits.js';

describe('challengeTargetRange', () => {
  it('scales ceilings to the challenge length, not to a month', () => {
    expect(challengeTargetRange({ kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 1 }, 7)).toEqual({ min: 5, max: 80 });
    expect(challengeTargetRange({ kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 1 }, 14)).toEqual({ min: 10, max: 160 });
    expect(challengeTargetRange({ kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 1 }, 28)!.max).toBe(300);
    expect(challengeTargetRange({ kind: 'distance_km', filter: { typeKeys: ['cycling'] }, target: 1 }, 7)).toEqual({ min: 20, max: 320 });
  });

  it('never asks for more days than the challenge has, and leaves rest days', () => {
    expect(challengeTargetRange({ kind: 'habit_days', habit: 'hydration_goal', target: 1 }, 14)!.max).toBe(14);
    expect(challengeTargetRange({ kind: 'rest_days', target: 1 }, 7)!.max).toBe(7);
    expect(challengeTargetRange({ kind: 'active_days', target: 1 }, 7)!.max).toBe(6);
    expect(challengeTargetRange({ kind: 'active_days', target: 1 }, 14)!.max).toBe(12);
  });

  it('refuses trivial targets that would complete on creation', () => {
    expect(challengeTargetRange({ kind: 'active_days', target: 1 }, 7)!.min).toBe(2);
    expect(challengeTargetRange({ kind: 'activity_count', target: 1 }, 21)!.min).toBe(6);
    expect(challengeTargetRange({ kind: 'habit_days', habit: 'sleep_in_band', target: 1 }, 7)!.min).toBe(3);
  });
});
