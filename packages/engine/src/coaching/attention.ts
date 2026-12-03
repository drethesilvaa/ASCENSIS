export type CoachingAttention = 'no_activity_7d' | 'missed_workouts' | 'no_check_in' | 'low_wellbeing' | 'payment_overdue';

export interface CoachingAttentionInput {
  today: string;
  status: string;
  lastActivityOn?: string | null;
  openDueWorkouts: number;
  hasCheckInThisWeek?: boolean;
  lastCheckIn?: { energy: number; soreness: number; stress: number } | null;
  hasSessionConsent: boolean;
  checkInDue?: boolean;
  paymentOverdue?: boolean;
}

const dayNumber = (date: string): number => Date.parse(`${date}T12:00:00Z`);

/** Pure, conservative flags for the coach's daily attention queue. */
export function coachingAttention(input: CoachingAttentionInput): CoachingAttention[] {
  if (input.status !== 'active') return [];
  const flags: CoachingAttention[] = [];
  if (input.hasSessionConsent && input.lastActivityOn && dayNumber(input.today) - dayNumber(input.lastActivityOn) >= 7 * 86_400_000) flags.push('no_activity_7d');
  if (input.openDueWorkouts >= 2) flags.push('missed_workouts');
  if (input.checkInDue && !input.hasCheckInThisWeek) flags.push('no_check_in');
  const checkIn = input.lastCheckIn;
  if (checkIn && (checkIn.energy <= 2 || checkIn.soreness >= 4 || checkIn.stress >= 4)) flags.push('low_wellbeing');
  if (input.paymentOverdue) flags.push('payment_overdue');
  return flags;
}
