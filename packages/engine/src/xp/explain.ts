/**
 * Plain-language XP explanations (A5). The ledger already stores a reason for
 * every award; this covers the cases where nothing was awarded at all, so a
 * result never shows "0 XP" without saying why.
 */
import { getActivityType } from '../config/activities.js';
import { XP_RULES } from '../config/xp.js';

export interface XpExplanation {
  amount: number;
  reason: string;
}

/**
 * A session this short earns next to nothing: XP is paid per minute played, so a
 * few seconds rounds to nothing. Null when the session is long enough or the
 * sport pays no XP by the minute.
 */
export function shortSessionNote(typeKey: string, durationSec: number): string | null {
  const type = getActivityType(typeKey);
  if (!type || type.xpPerMinute <= 0 || !(durationSec >= 0) || durationSec >= type.limits.minDurationSec) return null;
  return 'XP is paid for the minutes you play, so a very short session earns little or nothing.';
}

export interface XpExplainInput {
  typeKey: string;
  status: 'accepted' | 'flagged' | 'rejected' | 'duplicate';
  /** The ledger entry for this activity, if any. */
  entry?: { amount: number; reason: string } | null;
}

export function explainActivityXp({ typeKey, status, entry }: XpExplainInput): XpExplanation {
  if (status === 'flagged') return { amount: 0, reason: 'Held for review. XP is paid if the entry is accepted.' };
  if (status === 'duplicate') return { amount: 0, reason: 'A duplicate of an activity already logged. It was counted once.' };
  if (status === 'rejected') return { amount: 0, reason: 'Not recorded, so no XP.' };
  if (entry) return { amount: entry.amount, reason: entry.reason };
  const type = getActivityType(typeKey);
  if (!type) return { amount: 0, reason: 'No XP for this entry.' };
  switch (type.key) {
    case 'nutrition':
      return { amount: 0, reason: 'Only the first meal log of the day earns XP. The rest still count for your nutrition streak.' };
    case 'hydration':
      return { amount: 0, reason: 'Water earns XP once, when the day’s total reaches your target.' };
    case 'sleep':
      return { amount: 0, reason: 'Only the longest night logged for a day earns XP.' };
    case 'recovery':
      return { amount: 0, reason: 'Only the first recovery session of the day earns XP.' };
    case 'steps': {
      const [first] = XP_RULES.lifestyle.steps;
      return { amount: 0, reason: `Steps earn XP from ${first!.steps.toLocaleString('en-US')} a day (${first!.xp} XP), more at ${XP_RULES.lifestyle.steps.slice(1).map((t) => `${t.steps.toLocaleString('en-US')}`).join(' and ')}. Only the day\u2019s highest count counts.` };
    }
    case 'habit':
      return { amount: 0, reason: `Up to ${XP_RULES.lifestyle.maxHabitsPerDay} habits a day earn XP.` };
    default:
      return type.xpPerMinute > 0 ? { amount: 0, reason: 'No XP for this entry today.' } : { amount: 0, reason: `${type.name} is recorded for your history and attributes; it earns no XP by itself.` };
  }
}

export interface XpDayMeter {
  activity: { earned: number; cap: number };
  lifestyle: { earned: number; cap: number };
  /** Training sessions logged today; the third and later earn nothing. */
  trainingSessions: number;
  /** What the next training session would be paid at (1, 0.5, 0). */
  nextSessionMultiplier: number;
}

export function xpDayMeter(input: { activityXp: number; lifestyleXp: number; trainingSessions: number }): XpDayMeter {
  const m = XP_RULES.sessionMultipliers;
  return {
    activity: { earned: input.activityXp, cap: XP_RULES.dailyActivityCap },
    lifestyle: { earned: input.lifestyleXp, cap: XP_RULES.lifestyle.dailyCap },
    trainingSessions: input.trainingSessions,
    nextSessionMultiplier: m[Math.min(input.trainingSessions, m.length - 1)]!,
  };
}
