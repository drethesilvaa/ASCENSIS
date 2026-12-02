import { describe, expect, it } from 'vitest';
import type { Quest, QuestBoard } from '../src/api/types';
import { describeObjective, objectiveAction } from '../src/lib/objectives';
import { claimableQuests } from '../src/lib/quests';

const quest = (id: string, status: Quest['status']): Quest => ({
  id, key: id, category: 'daily', title: id, description: '', lore: null, reward: { xp: 10 }, status,
  progress: 0, target: 1, windowStart: '2026-11-22', windowEnd: '2026-11-22', disciplineKey: null,
});
const board = (extra: Partial<QuestBoard> = {}): QuestBoard => ({ today: '2026-11-22', daily: [], weekly: [], monthly: [], milestones: [], events: [], collective: [], ...extra });

describe('objectiveAction', () => {
  it('opens the Log form for a single activity type', () => {
    expect(objectiveAction({ kind: 'activity_minutes', filter: { typeKeys: ['walking'] }, target: 30 })).toEqual({ label: 'Start', href: '/log/walking' });
    expect(objectiveAction({ kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 10 })?.href).toBe('/log/running');
  });

  it('falls back to the type picker for broad filters, and maps habits to their forms', () => {
    expect(objectiveAction({ kind: 'activity_count', filter: { trainingOnly: true }, target: 1 })).toEqual({ label: 'Log', href: '/log' });
    expect(objectiveAction({ kind: 'habit_days', habit: 'hydration_goal', target: 1 })?.href).toBe('/log/hydration');
    expect(objectiveAction({ kind: 'sleep_regularity', maxBedtimeStdMin: 60, minNights: 5 })?.href).toBe('/log/sleep');
    expect(objectiveAction({ kind: 'assessment_completed', target: 1 })?.href).toBe('/assessments?from=quest');
  });

  it('sends the test quest to the baseline, then to the most overdue test', () => {
    const test = { kind: 'assessment_completed', target: 1 } as const;
    expect(objectiveAction(test, 'baseline')?.href).toBe('/assessments/baseline?from=quest');
    expect(objectiveAction(test, 'plank_hold')?.href).toBe('/assessments/plank_hold?from=quest');
    expect(objectiveAction(test, null)?.href).toBe('/assessments?from=quest');
  });

  it('offers nothing to start for rest days or bonus quests', () => {
    expect(objectiveAction({ kind: 'rest_days', target: 2 })).toBeNull();
    expect(objectiveAction({ kind: 'daily_set', target: 1 })).toBeNull();
    expect(objectiveAction({ kind: 'daily_days', target: 5 })).toBeNull();
    expect(objectiveAction(undefined)).toBeNull();
  });
});

describe('describeObjective', () => {
  it('explains the minimum duration for training session objectives', () => {
    expect(describeObjective({ kind: 'activity_count', filter: { trainingOnly: true, minDurationMin: 20 }, target: 6 }))
      .toBe('6 training sessions · 20 min minimum each');
  });
});

describe('claimableQuests', () => {
  it('includes finished bonus and friend quests, not open or claimed ones', () => {
    const b = board({
      daily: [quest('a', 'completed'), quest('b', 'active')],
      bonus: { set: quest('set', 'completed'), stamps: { ...quest('stamps', 'claimed'), days: [] } },
      friendQuest: { quest: quest('friend', 'completed'), partner: {} as never, mine: 3, theirs: 3 },
    });
    expect(claimableQuests(b).map((q) => q.id)).toEqual(['a', 'set', 'friend']);
  });

  it('works against an API without the new fields', () => {
    expect(claimableQuests(board({ weekly: [quest('w', 'completed')] })).map((q) => q.id)).toEqual(['w']);
  });
});
