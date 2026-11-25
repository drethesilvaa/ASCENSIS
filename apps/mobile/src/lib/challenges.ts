import type { QuestObjective } from '@ascensis/engine';
import type { IconName } from '@/components/ui/Icon';
import { copy } from '@/edition';

/** How each challenge scope is labelled. Unknown scopes from a newer server fall back to a plain flag. */
const SCOPES: Record<string, { label: string; icon: IconName; title: string }> = {
  individual: { label: 'Personal', icon: 'helm', title: 'Personal challenge' },
  friends: { label: 'Friends', icon: 'users', title: 'Friends challenge' },
  guild: { label: 'Guild', icon: 'banner', title: 'Guild challenge' },
  organisation: { label: 'Organisation', icon: 'crest', title: 'Organisation challenge' },
  community: { label: copy.realmScope, icon: 'mountain', title: 'Community challenge' },
};
export const scopeInfo = (scope: string) => SCOPES[scope] ?? { label: 'Challenge', icon: 'flag' as IconName, title: 'Challenge' };

/** Today as a local YYYY-MM-DD date. */
export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Whole days from one local date to another (0 when equal). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export type ChallengeState = 'running' | 'upcoming' | 'ended';

export function challengeState(startsOn: string, endsOn: string, today = localToday()): ChallengeState {
  return endsOn < today ? 'ended' : startsOn > today ? 'upcoming' : 'running';
}

/** "Ends today", "5 days left", "Starts tomorrow", "Ended". */
export function timingLabel(state: ChallengeState, startsOn: string, endsOn: string, today = localToday()): string {
  if (state === 'ended') return 'Ended';
  if (state === 'upcoming') {
    const n = daysBetween(today, startsOn);
    return n <= 1 ? 'Starts tomorrow' : `Starts in ${n} days`;
  }
  const left = daysBetween(today, endsOn) + 1;
  return left <= 1 ? 'Ends today' : `${left} days left`;
}

/** The unit an objective is counted in, in the plural. */
export function objectiveUnit(objective: QuestObjective): string {
  switch (objective.kind) {
    case 'distance_km': return 'km';
    case 'activity_minutes': return 'minutes';
    case 'activity_count':
    case 'assessment_completed': return 'sessions';
    case 'habit_days': return objective.habit === 'sleep_in_band' ? 'nights' : 'days';
    case 'sleep_regularity': return 'nights';
    case 'personal_record': return 'records';
    default: return 'days';
  }
}

const SINGULAR: Record<string, string> = { sessions: 'session', days: 'day', nights: 'night', minutes: 'minute', records: 'record' };
const round1 = (n: number) => Math.round(n * 10) / 10;

/** "1 session", "3 sessions", "12.5 km". */
export function amount(n: number, unit: string): string {
  const v = round1(n);
  return `${v} ${v === 1 ? SINGULAR[unit] ?? unit : unit}`;
}

/** "7.5 of 15 km". */
export function progressLabel(progress: number, target: number, unit: string): string {
  return `${round1(progress)} of ${amount(target, unit)}`;
}

/**
 * Where the athlete stands against an even pace: on track or behind, and what
 * is left to do. Null once complete or outside the challenge window.
 */
export function challengePace(c: { startsOn: string; endsOn: string; target: number; objective: QuestObjective }, progress: number, today = localToday()): { onTrack: boolean; status: string; detail: string } | null {
  if (c.target <= 0 || progress >= c.target || today < c.startsOn || today > c.endsOn) return null;
  const total = daysBetween(c.startsOn, c.endsOn) + 1;
  const daysBefore = daysBetween(c.startsOn, today);
  const daysLeft = total - daysBefore;
  // What an even pace would have reached by the start of today.
  const expected = (c.target * daysBefore) / total;
  const onTrack = progress >= expected;
  const unit = objectiveUnit(c.objective);
  const remaining = c.target - progress;
  const perDay = unit === 'km' || unit === 'minutes';
  const detail = daysLeft <= 1
    ? `${amount(remaining, unit)} to go today`
    : perDay
      ? `${amount(remaining, unit)} to go · about ${amount(remaining / daysLeft, unit)} a day`
      : `${amount(remaining, unit)} to go in ${daysLeft} days`;
  return { onTrack, status: onTrack ? 'On track' : 'Behind pace', detail };
}
