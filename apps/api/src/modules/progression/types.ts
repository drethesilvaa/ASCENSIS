import type { ActivityRecord, AthleteProfile, LevelInfo, ProgressionResult } from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';
import type { NewNotification } from '../notifications/notifications.service.js';

export interface RecalcTrigger {
  /** What caused the recalculation, e.g. "activity_created". Stored on the calculation run. */
  type: string;
  /** Id of the record that caused it. */
  ref?: string;
  /** Local dates whose activity XP must be recomputed. */
  dates?: string[];
}

export interface GameEvent {
  type: string;
  payload: Record<string, unknown>;
}

export interface RecalcOutcome {
  /** Null when the recalculation changed nothing, so no run was recorded. */
  runId: string | null;
  events: GameEvent[];
  xp: { before: number; after: number; gained: number };
  level: LevelInfo;
  power: { before: number; after: number };
  rank: { before: string; after: string };
  result: ProgressionResult;
}

/** Shared state passed to the sync steps of one recalculation. */
export interface SyncContext {
  tx: Tx;
  userId: string;
  now: Date;
  today: string;
  profile: AthleteProfile;
  activities: ActivityRecord[];
  events: GameEvent[];
  notifications: NewNotification[];
  /** The record that started the run: sport trophies its history already met are not credited to it. */
  triggerRef?: string;
  /** Trophy keys to grant without a celebration (already earned by history before the triggering session). */
  quietKeys?: Set<string>;
  /** Set on an engine upgrade: trophies earned retroactively are granted without a celebration or notification. */
  quiet?: boolean;
}
