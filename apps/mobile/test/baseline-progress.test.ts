import { describe, expect, it } from 'vitest';
import {
  canResume, cardHidden, currentStep, daysSince, dismissCard, isComplete, laterStep, recordStep, reopenOpenSteps, skipStep, startProgress, totals,
} from '../src/lib/baselineProgress';
import { baselineHref } from '../src/lib/testLinks';

const BATTERY = ['single_leg_balance', 'deep_squat_hold', 'broad_jump'];
const now = '2026-12-02T09:00:00.000Z';

describe('baseline progress', () => {
  it('starts at the first test and resumes at the first open one', () => {
    let p = startProgress(BATTERY, now);
    expect(currentStep(p)).toBe(0);
    expect(canResume(p)).toBe(true);
    p = recordStep(p, 'single_leg_balance', { score: 50, xp: 40 });
    expect(currentStep(p)).toBe(1);
    p = skipStep(p, 'deep_squat_hold');
    expect(currentStep(p)).toBe(2);
  });

  it('is complete once every step is done, skipped or left for later', () => {
    let p = startProgress(BATTERY, now);
    p = recordStep(p, 'single_leg_balance', { score: 50, xp: 40 });
    p = skipStep(p, 'deep_squat_hold');
    p = laterStep(p, 'broad_jump');
    expect(isComplete(p)).toBe(true);
    expect(canResume(p)).toBe(false);
    expect(totals(p)).toEqual({ done: 1, xp: 40 });
  });

  it('brings skipped and later steps back, keeping results', () => {
    let p = startProgress(BATTERY, now);
    p = recordStep(p, 'single_leg_balance', { score: 50, xp: 40 });
    p = skipStep(p, 'deep_squat_hold');
    p = laterStep(p, 'broad_jump');
    p = reopenOpenSteps({ ...p, finishedAt: now });
    expect(currentStep(p)).toBe(1);
    expect(canResume(p)).toBe(true);
    expect(totals(p).done).toBe(1);
  });

  it('a result clears an earlier skip of the same test', () => {
    let p = skipStep(startProgress(BATTERY, now), 'single_leg_balance');
    p = recordStep(p, 'single_leg_balance', { score: 60, xp: 0 });
    expect(p.skipped).toEqual([]);
  });

  it('never offers to resume a finished or missing baseline', () => {
    expect(canResume(null)).toBe(false);
    expect(canResume({ ...startProgress(BATTERY, now), finishedAt: now })).toBe(false);
  });
});

describe('Home card dismissal', () => {
  const day = new Date('2026-12-02T09:00:00Z');
  it('hides for three days after Not now', () => {
    const d = dismissCard(null, day);
    expect(cardHidden(d, new Date('2026-12-04T09:00:00Z'))).toBe(true);
    expect(cardHidden(d, new Date('2026-12-05T10:00:00Z'))).toBe(false);
  });

  it('hides for good after the second Not now', () => {
    const d = dismissCard(dismissCard(null, day), day);
    expect(cardHidden(d, new Date('2027-06-01T00:00:00Z'))).toBe(true);
  });

  it('counts whole days', () => {
    expect(daysSince('2026-12-01T10:00:00Z', day)).toBe(0);
    expect(daysSince('2026-11-20T09:00:00Z', day)).toBe(12);
    expect(daysSince(null, day)).toBeNull();
  });
});

describe('baseline link', () => {
  it('carries the surface', () => {
    expect(baselineHref('home_card')).toEqual({ pathname: '/assessments/baseline', params: { from: 'home_card' } });
  });
});
