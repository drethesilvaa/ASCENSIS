import { describe, expect, it } from 'vitest';
import { DEFAULT_QUESTS } from '../src/content/quests.js';
import { freezeEvidence, isGentleQuest, isPaused, pausedMsBetween } from '../src/pause/pause.js';
import { computeProgression } from '../src/progression.js';
import type { ProgressionInput } from '../src/types.js';
import { daysAgo, evidence, MALE_80, NOW, TODAY } from './helpers.js';

const base = (over: Partial<ProgressionInput> = {}): ProgressionInput => ({
  now: NOW, today: TODAY, profile: MALE_80, disciplines: [], activities: [], evidence: [], milestones: [], totalXp: 0, ...over,
});

describe('pause mode (A10)', () => {
  it('isPaused follows the H4 rule', () => {
    expect(isPaused({ pausedAt: null }, NOW)).toBe(false);
    expect(isPaused({ pausedAt: daysAgo(10) }, NOW)).toBe(true);
    expect(isPaused({ pausedAt: daysAgo(10), pauseUntil: daysAgo(1) }, NOW)).toBe(false);
    expect(isPaused({ pausedAt: daysAgo(10), pauseUntil: daysAgo(-5) }, NOW)).toBe(true);
  });

  it('counts only the paused overlap', () => {
    const p = [{ from: daysAgo(20), to: daysAgo(10) }];
    expect(pausedMsBetween(Date.parse(daysAgo(15)), Date.parse(NOW), p) / 86_400_000).toBeCloseTo(5);
    expect(pausedMsBetween(Date.parse(daysAgo(5)), Date.parse(NOW), p)).toBe(0);
  });

  it('freezes confidence ageing while paused, and reports real dates', () => {
    const ev = [evidence('run_5k', 22 * 60, { daysAgo: 200 })];
    const open = computeProgression(base({ evidence: ev }));
    const paused = computeProgression(base({ evidence: ev, pauses: [{ from: daysAgo(190), to: null }] }));
    const pick = (r: typeof open) => r.attributes.find((a) => a.key === 'endurance')!;
    expect(pick(paused).confidence).toBeGreaterThan(pick(open).confidence);
    expect(pick(paused).current).toBe(pick(open).current);
    expect(pick(paused).lastEvidenceAt).toBe(pick(open).lastEvidenceAt);
    expect(freezeEvidence(ev, NOW, []).realDate.size).toBe(0);
  });

  it('offers only gentle quests', () => {
    const gentle = DEFAULT_QUESTS.filter((q) => q.category !== 'milestone' && isGentleQuest(q)).map((q) => q.key);
    expect(gentle).toEqual(expect.arrayContaining(['daily_walk', 'daily_steps', 'weekly_sleep_rhythm']));
    expect(gentle).not.toContain('daily_move');
    expect(gentle).not.toContain('weekly_assessment');
  });
});
