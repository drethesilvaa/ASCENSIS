import { getActivityType } from '../config/activities.js';
import { hydrationTargetMl, sleepBand, sleepDurationScore } from '../lifestyle/compute.js';
import type { ActivityCategory, ActivityRecord, AthleteProfile, ValidationIssue } from '../types.js';
import { addDays, circularStdMinutes, isoWeekKey, monthKey, round, toMs, weekStart } from '../util/math.js';

// ───────────────────────── Definitions ─────────────────────────

export type QuestCategory = 'daily' | 'weekly' | 'monthly' | 'milestone' | 'event' | 'guild' | 'community';

export interface ActivityFilter {
  categories?: ActivityCategory[];
  typeKeys?: string[];
  disciplineKeys?: string[];
  /** Only sessions at least this long count. */
  minDurationMin?: number;
  /** Only training sessions (excludes walks, mobility, lifestyle logs). */
  trainingOnly?: boolean;
  /** Only deliberate recovery work. */
  recoveryOnly?: boolean;
}

export type QuestObjective =
  | { kind: 'activity_count'; filter?: ActivityFilter; target: number }
  | { kind: 'activity_minutes'; filter?: ActivityFilter; target: number }
  | { kind: 'distance_km'; filter?: ActivityFilter; target: number }
  | { kind: 'active_days'; filter?: ActivityFilter; target: number }
  | { kind: 'rest_days'; target: number }
  | { kind: 'habit_days'; habit: 'sleep_in_band' | 'hydration_goal' | 'nutrition_logged'; target: number }
  | { kind: 'sleep_regularity'; maxBedtimeStdMin: number; minNights: number }
  | { kind: 'assessment_completed'; typeKeys?: string[]; target: number }
  | { kind: 'personal_record'; recordKeyPrefix?: string; target: number }
  /** Days in the window with at least `steps` steps (A8). */
  | { kind: 'step_days'; steps: number; target: number };

export interface QuestReward {
  xp: number;
  /** Optional title or achievement key granted on completion. */
  achievementKey?: string;
}

export interface QuestDefinition {
  key: string;
  category: QuestCategory;
  title: string;
  description: string;
  /** In-world framing shown with the quest. */
  lore?: string;
  objective: QuestObjective;
  reward: QuestReward;
  minLevel?: number;
  /** Offered only to athletes enrolled in this discipline. */
  disciplineKey?: string;
  /** Offered only while a rediscovery window is open for the discipline. */
  rediscoveryOnly?: boolean;
  /** Fixed window for events / community challenges (YYYY-MM-DD, inclusive). */
  startsOn?: string;
  endsOn?: string;
}

// ───────────────────────── Windows ─────────────────────────

export interface QuestWindow {
  periodKey: string;
  start: string;
  end: string;
}

/** The period a quest instance covers, for the athlete's local `today`. */
export function questWindow(def: Pick<QuestDefinition, 'category' | 'startsOn' | 'endsOn' | 'key'>, today: string): QuestWindow {
  if (def.startsOn && def.endsOn) return { periodKey: `${def.startsOn}_${def.endsOn}`, start: def.startsOn, end: def.endsOn };
  switch (def.category) {
    case 'daily':
      return { periodKey: today, start: today, end: today };
    case 'weekly':
    case 'guild': {
      const start = weekStart(today);
      return { periodKey: isoWeekKey(today), start, end: addDays(start, 6) };
    }
    case 'monthly':
    case 'community':
    case 'event': {
      const key = monthKey(today);
      const [y, m] = key.split('-').map(Number) as [number, number];
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return { periodKey: key, start: `${key}-01`, end: `${key}-${String(lastDay).padStart(2, '0')}` };
    }
    case 'milestone':
      return { periodKey: 'lifetime', start: '1970-01-01', end: '9999-12-31' };
  }
}

// ───────────────────────── Evaluation ─────────────────────────

export interface QuestContext {
  /** Activities to evaluate. The evaluator filters to the window itself. */
  activities: readonly ActivityRecord[];
  /** Assessments recorded by the athlete (explicit ones, not derived). */
  assessments: readonly { typeKey: string; localDate: string }[];
  /** Personal records set. */
  records: readonly { key: string; localDate: string }[];
  profile: AthleteProfile;
}

export interface QuestProgress {
  progress: number;
  target: number;
  completed: boolean;
}

function matches(a: ActivityRecord, filter: ActivityFilter | undefined): boolean {
  const type = getActivityType(a.typeKey);
  if (!type) return false;
  if (!filter) return true;
  if (filter.categories && !filter.categories.includes(type.category)) return false;
  if (filter.typeKeys && !filter.typeKeys.includes(a.typeKey)) return false;
  if (filter.disciplineKeys && !(type.disciplineKey && filter.disciplineKeys.includes(type.disciplineKey))) return false;
  if (filter.trainingOnly && !type.isTraining) return false;
  if (filter.recoveryOnly && !type.isRecovery) return false;
  if (filter.minDurationMin && a.durationSec / 60 < filter.minDurationMin) return false;
  return true;
}

/** Minutes credited to quests are capped per session so volume cannot be dumped into one entry. */
const QUEST_SESSION_MINUTE_CAP = 120;

/**
 * Evaluate a quest objective over a window.
 *
 * Pure and idempotent: progress is always recomputed from the activities
 * that currently exist, so deleting an activity lowers progress again.
 * Only `accepted` activities count.
 */
export function evaluateObjective(objective: QuestObjective, window: Pick<QuestWindow, 'start' | 'end'>, ctx: QuestContext): QuestProgress {
  const inWindow = (date: string) => date >= window.start && date <= window.end;
  const acts = ctx.activities.filter((a) => a.validationStatus === 'accepted' && inWindow(a.localDate));
  let progress = 0;
  let target: number;

  switch (objective.kind) {
    case 'activity_count':
      target = objective.target;
      progress = acts.filter((a) => matches(a, objective.filter)).length;
      break;
    case 'activity_minutes':
      target = objective.target;
      progress = acts.filter((a) => matches(a, objective.filter)).reduce((s, a) => s + Math.min(a.durationSec / 60, QUEST_SESSION_MINUTE_CAP), 0);
      break;
    case 'step_days': {
      target = objective.target;
      const best = new Map<string, number>();
      for (const a of acts) if ((a.metrics.steps ?? 0) > 0) best.set(a.localDate, Math.max(best.get(a.localDate) ?? 0, a.metrics.steps ?? 0));
      progress = [...best.values()].filter((s) => s >= objective.steps).length;
      break;
    }
    case 'distance_km':
      target = objective.target;
      progress = acts.filter((a) => matches(a, objective.filter)).reduce((s, a) => s + (a.metrics.distanceKm ?? 0), 0);
      break;
    case 'active_days':
      target = objective.target;
      progress = new Set(acts.filter((a) => matches(a, objective.filter ?? { trainingOnly: true })).map((a) => a.localDate)).size;
      break;
    case 'rest_days': {
      // A rest day is a day in the window, already past or today, with no training session.
      target = objective.target;
      const trainingDates = new Set(acts.filter((a) => getActivityType(a.typeKey)?.isTraining).map((a) => a.localDate));
      const lastTraining = [...trainingDates].sort().pop();
      if (lastTraining) {
        for (let d = window.start; d <= window.end && d <= lastTraining; d = addDays(d, 1)) {
          if (!trainingDates.has(d)) progress++;
        }
      }
      break;
    }
    case 'habit_days': {
      target = objective.target;
      if (objective.habit === 'sleep_in_band') {
        progress = new Set(acts.filter((a) => a.typeKey === 'sleep' && sleepDurationScore(a.durationSec / 3600, sleepBand(ctx.profile)) === 1).map((a) => a.localDate)).size;
      } else if (objective.habit === 'nutrition_logged') {
        progress = new Set(acts.filter((a) => a.typeKey === 'nutrition').map((a) => a.localDate)).size;
      } else {
        const goal = hydrationTargetMl(ctx.profile);
        const byDay = new Map<string, number>();
        for (const a of acts) if (a.metrics.waterMl) byDay.set(a.localDate, (byDay.get(a.localDate) ?? 0) + a.metrics.waterMl);
        progress = [...byDay.values()].filter((ml) => ml >= goal).length;
      }
      break;
    }
    case 'sleep_regularity': {
      // Progress counts nights; the quest completes only if the spread is also tight enough.
      target = objective.minNights;
      const nights = acts.filter((a) => a.typeKey === 'sleep');
      progress = new Set(nights.map((a) => a.localDate)).size;
      if (progress >= target) {
        const minutes = nights.map((n) => {
          const d = new Date(toMs(n.startedAt));
          return d.getUTCHours() * 60 + d.getUTCMinutes();
        });
        if (circularStdMinutes(minutes) > objective.maxBedtimeStdMin) progress = target - 1;
      }
      break;
    }
    case 'assessment_completed':
      target = objective.target;
      progress = ctx.assessments.filter((a) => inWindow(a.localDate) && (!objective.typeKeys || objective.typeKeys.includes(a.typeKey))).length;
      break;
    case 'personal_record':
      target = objective.target;
      progress = ctx.records.filter((r) => inWindow(r.localDate) && (!objective.recordKeyPrefix || r.key.startsWith(objective.recordKeyPrefix))).length;
      break;
  }

  progress = round(Math.min(progress, target), 2);
  return { progress, target, completed: progress >= target };
}

// ───────────────────────── Safety ─────────────────────────

export const QUEST_SAFETY = {
  maxDailySessions: 2,
  maxWeeklySessions: 6,
  maxWeeklyActiveDays: 6,
  maxDailyMinutes: 120,
  maxWeeklyMinutes: 600,
  maxMonthlyMinutes: 2400,
  maxDailyRunKm: 25,
  maxWeeklyRunKm: 80,
  maxMonthlyRunKm: 300,
  maxXp: { daily: 60, weekly: 200, monthly: 500, milestone: 400, event: 500, guild: 300, community: 500 } satisfies Record<QuestCategory, number>,
} as const;

/**
 * Guardrails every quest definition must pass before it is published.
 *
 * A quest may never require a volume that would be unhealthy for a
 * recreational athlete, a training week without a rest day, or anything
 * that rewards eating or sleeping *less*. The objective vocabulary has no
 * way to express the latter two; this function bounds the former.
 */
export function questSafetyIssues(def: QuestDefinition): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const err = (code: string, message: string) => issues.push({ code, severity: 'error', message });
  const o = def.objective;
  const S = QUEST_SAFETY;
  const span = def.category === 'daily' ? 'daily' : def.category === 'weekly' || def.category === 'guild' ? 'weekly' : 'monthly';
  const personal = def.category !== 'guild' && def.category !== 'community';

  if (!(o as { target?: number }).target && o.kind !== 'sleep_regularity') err('missing_target', 'A quest needs a positive target.');
  if (def.reward.xp < 0 || def.reward.xp > S.maxXp[def.category]) {
    err('reward_out_of_range', `A ${def.category} quest may award at most ${S.maxXp[def.category]} XP.`);
  }

  if (personal && def.category !== 'milestone') {
    if (o.kind === 'activity_count') {
      const max = span === 'daily' ? S.maxDailySessions : span === 'weekly' ? S.maxWeeklySessions : S.maxWeeklySessions * 4;
      if (o.target > max) err('too_many_sessions', `No more than ${max} sessions may be asked for in a ${span} quest.`);
    }
    if (o.kind === 'active_days') {
      const max = span === 'daily' ? 1 : span === 'weekly' ? S.maxWeeklyActiveDays : S.maxWeeklyActiveDays * 4;
      if (o.target > max) err('no_rest_days', `A ${span} quest must leave room for rest days (at most ${max} active days).`);
    }
    if (o.kind === 'activity_minutes') {
      const max = span === 'daily' ? S.maxDailyMinutes : span === 'weekly' ? S.maxWeeklyMinutes : S.maxMonthlyMinutes;
      if (o.target > max) err('too_many_minutes', `No more than ${max} minutes may be asked for in a ${span} quest.`);
    }
    if (o.kind === 'distance_km') {
      const max = span === 'daily' ? S.maxDailyRunKm : span === 'weekly' ? S.maxWeeklyRunKm : S.maxMonthlyRunKm;
      const cycling = o.filter?.typeKeys?.every((t) => t === 'cycling');
      if (o.target > (cycling ? max * 4 : max)) err('too_much_distance', `That distance is too much to ask for in a ${span} quest.`);
    }
  }
  if (o.kind === 'habit_days' || o.kind === 'rest_days') {
    const days = span === 'daily' ? 1 : span === 'weekly' ? 7 : 31;
    if (o.target > days) err('more_days_than_window', 'The target is larger than the number of days in the window.');
  }
  return issues;
}
