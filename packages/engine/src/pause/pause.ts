/**
 * Pause / modified mode (A10, report F12 / D10; handoff H4).
 *
 * Injury, illness, pregnancy and postpartum are not "inactivity". While an
 * athlete is paused, time stops counting against their evidence: confidence
 * does not age, reassessment prompts do not appear, and only gentle quests are
 * offered. Scores themselves never decay in Ascensis; pausing freezes the
 * confidence ageing on top of them.
 */
import type { QuestDefinition, QuestObjective } from '../quests/evaluate.js';
import type { Evidence } from '../types.js';

export const PAUSE_REASONS = ['injury', 'illness', 'pregnancy', 'postpartum', 'other'] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

/** A period of pause. `to` is null while it is still running. */
export interface PauseInterval {
  from: string;
  to: string | null;
}

/** The pause state as stored on `User` (H4). */
export interface PauseState {
  pausedAt: Date | string | null;
  pauseUntil?: Date | string | null;
}

const ms = (v: Date | string) => (typeof v === 'string' ? Date.parse(v) : v.getTime());

/**
 * True when the athlete is paused at `now` (H4):
 * `pausedAt != null && (pauseUntil == null || pauseUntil > now)`.
 */
export function isPaused(state: PauseState | null | undefined, now: Date | string = new Date()): boolean {
  if (!state?.pausedAt) return false;
  if (ms(state.pausedAt) > ms(now)) return false;
  return !state.pauseUntil || ms(state.pauseUntil) > ms(now);
}

/** Milliseconds of pause that fall inside (fromMs, toMs]. */
export function pausedMsBetween(fromMs: number, toMs: number, pauses: readonly PauseInterval[]): number {
  let total = 0;
  for (const p of pauses) {
    const start = Math.max(fromMs, ms(p.from));
    const end = Math.min(toMs, p.to ? ms(p.to) : toMs);
    if (end > start) total += end - start;
  }
  return total;
}

/**
 * Evidence as the clock sees it with paused time removed: each result is
 * moved forward by the pause that came after it, so its age counts active
 * time only. Returns the shifted evidence and a map back to the real dates.
 */
export function freezeEvidence(evidence: readonly Evidence[], now: string, pauses: readonly PauseInterval[] | undefined): { evidence: Evidence[]; realDate: Map<string, string> } {
  const realDate = new Map<string, string>();
  if (!pauses?.length) return { evidence: [...evidence], realDate };
  const nowMs = Date.parse(now);
  const shifted = evidence.map((e) => {
    const at = Date.parse(e.measuredAt);
    const gap = pausedMsBetween(at, nowMs, pauses);
    if (gap <= 0) return e;
    const moved = new Date(Math.min(nowMs, at + gap)).toISOString();
    realDate.set(moved, e.measuredAt);
    return { ...e, measuredAt: moved };
  });
  return { evidence: shifted, realDate };
}

const GENTLE_TYPES = new Set(['walking', 'yoga', 'mobility', 'stretching', 'meditation', 'breathwork', 'pilates']);

function gentleObjective(o: QuestObjective): boolean {
  switch (o.kind) {
    case 'step_days':
    case 'habit_days':
    case 'sleep_regularity':
    case 'rest_days':
      return true;
    case 'activity_count':
    case 'activity_minutes':
      return Boolean(o.filter?.recoveryOnly || (o.filter?.typeKeys?.length && o.filter.typeKeys.every((k) => GENTLE_TYPES.has(k))));
    default:
      return false;
  }
}

/** A quest suitable while paused: recovery, walking, sleep, steps, rest. Never tests or records. */
export function isGentleQuest(def: Pick<QuestDefinition, 'objective' | 'category'>): boolean {
  return def.category === 'milestone' || gentleObjective(def.objective);
}
