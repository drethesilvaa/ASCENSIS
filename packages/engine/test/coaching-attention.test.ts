import { describe, expect, it } from 'vitest';
import { coachingAttention } from '../src/coaching/attention.js';

describe('coaching attention', () => {
  it('flags stale consented sessions and missed workouts', () => {
    expect(coachingAttention({ today: '2026-12-03', status: 'active', lastActivityOn: '2026-11-25', openDueWorkouts: 2, hasSessionConsent: true })).toEqual(['no_activity_7d', 'missed_workouts']);
  });

  it('does not expose session inactivity without consent', () => {
    expect(coachingAttention({ today: '2026-12-03', status: 'active', lastActivityOn: '2026-11-01', openDueWorkouts: 0, hasSessionConsent: false })).toEqual([]);
  });

  it('does not flag paused or ended athletes', () => {
    expect(coachingAttention({ today: '2026-12-03', status: 'paused', openDueWorkouts: 4, hasSessionConsent: true, paymentOverdue: true })).toEqual([]);
  });

  it('flags wellbeing and missing check-in signals', () => {
    expect(coachingAttention({ today: '2026-12-03', status: 'active', openDueWorkouts: 0, hasSessionConsent: false, checkInDue: true, hasCheckInThisWeek: false, lastCheckIn: { energy: 2, soreness: 1, stress: 4 } })).toEqual(['no_check_in', 'low_wellbeing']);
  });
});
