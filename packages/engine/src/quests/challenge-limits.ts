import { QUEST_SAFETY, type QuestObjective } from './evaluate.js';

/**
 * The healthy range for an athlete-created challenge target, scaled to its
 * length. The app offers it and the server enforces it, so a 14-day
 * challenge gets two weeks' worth (not a month's), a target never asks for
 * more days than the challenge has, and a target is never so small that a
 * challenge completes the moment it is created.
 */
export interface ChallengeTargetRange {
  min: number;
  max: number;
}

export function challengeTargetRange(objective: QuestObjective, days: number): ChallengeTargetRange | null {
  const S = QUEST_SAFETY;
  const weeks = Math.max(1, days) / 7;
  const range = (min: number, max: number): ChallengeTargetRange => ({ min: Math.min(Math.ceil(min * weeks), max), max });
  switch (objective.kind) {
    case 'activity_count':
      return range(2, Math.floor(S.maxWeeklySessions * weeks));
    case 'active_days':
      // Always leaves a rest day each week.
      return range(2, Math.min(days - Math.ceil(weeks), Math.floor(S.maxWeeklyActiveDays * weeks)));
    case 'activity_minutes':
      return range(60, Math.min(S.maxMonthlyMinutes, Math.floor(S.maxWeeklyMinutes * weeks)));
    case 'distance_km': {
      const keys = objective.filter?.typeKeys;
      const cycling = !!keys?.length && keys.every((t) => t === 'cycling');
      const max = Math.min(S.maxMonthlyRunKm, Math.floor(S.maxWeeklyRunKm * weeks));
      return cycling ? range(20, max * 4) : range(5, max);
    }
    case 'rest_days':
      return range(1, days);
    case 'habit_days':
      return range(3, days);
    default:
      return null;
  }
}
