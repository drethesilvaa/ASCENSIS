import { ACTIVITY_LIMITS, getActivityType } from '../config/activities.js';
import type { ActivityInput, ActivityRecord } from '../types.js';
import { toMs } from '../util/math.js';

export interface DuplicateMatch {
  existingId: string;
  reason: 'same_start' | 'overlap';
  /** Share of the shorter activity covered by the overlap, 0–1. */
  overlapShare: number;
}

/** Types that describe the same real-world session when they overlap in time. */
function sameFamily(a: string, b: string): boolean {
  if (a === b) return true;
  const ta = getActivityType(a);
  const tb = getActivityType(b);
  if (!ta || !tb) return false;
  // A wearable often labels a session with a neighbouring type
  // (e.g. "functional strength" vs a manual "strength training").
  return !!ta.disciplineKey && ta.disciplineKey === tb.disciplineKey && ta.category === tb.category && ta.isTraining && tb.isTraining;
}

/**
 * Find an existing activity that represents the same real-world session as
 * `candidate`, regardless of source. Used both when importing (so a workout
 * already logged by hand is not counted twice) and when logging by hand.
 *
 * Point-in-time logs (nutrition, hydration, habits) are never deduplicated:
 * two glasses of water are two glasses of water.
 */
export function findDuplicate(candidate: ActivityInput, existing: readonly ActivityRecord[]): DuplicateMatch | null {
  const type = getActivityType(candidate.typeKey);
  if (!type || ['nutrition', 'hydration', 'habit'].includes(candidate.typeKey)) return null;

  const cStart = toMs(candidate.startedAt);
  const cEnd = cStart + candidate.durationSec * 1000;
  let best: DuplicateMatch | null = null;

  for (const other of existing) {
    if (other.validationStatus === 'rejected' || other.validationStatus === 'duplicate') continue;
    if (!sameFamily(candidate.typeKey, other.typeKey)) continue;

    const oStart = toMs(other.startedAt);
    const oEnd = oStart + other.durationSec * 1000;

    const startDelta = Math.abs(cStart - oStart) / 1000;
    const overlap = Math.max(0, Math.min(cEnd, oEnd) - Math.max(cStart, oStart));
    const shorter = Math.min(cEnd - cStart, oEnd - oStart);
    const share = shorter > 0 ? overlap / shorter : 0;

    let match: DuplicateMatch | null = null;
    if (share >= ACTIVITY_LIMITS.duplicateOverlapShare) {
      match = { existingId: other.id, reason: 'overlap', overlapShare: share };
    } else if (startDelta <= ACTIVITY_LIMITS.duplicateStartToleranceSec && candidate.typeKey === other.typeKey) {
      match = { existingId: other.id, reason: 'same_start', overlapShare: share };
    }
    if (match && (!best || match.overlapShare > best.overlapShare)) best = match;
  }
  return best;
}
