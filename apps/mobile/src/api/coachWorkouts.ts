import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import { useApiMutation } from './hooks';
import type { PlayerCard } from './types';

/** Workouts a coach sends to the athletes they coach. See docs/plan/coach-workouts.md. */

export type WorkoutKind = 'strength' | 'run' | 'ride' | 'swim' | 'hybrid' | 'bjj';
/** Kinds built from steps (distance or time, with a target). */
export type EnduranceKind = 'run' | 'ride' | 'swim';
export type RunEffort = 'easy' | 'steady' | 'tempo' | 'threshold' | 'interval' | 'sprint';
export type HybridFormat = 'for_time' | 'amrap' | 'emom' | 'rounds';

export interface StrengthPayload { exercises: { exerciseKey: string; sets: { reps: number; weightKg?: number; holdSec?: number }[] }[] }
export interface RunStep { kind: 'warmup' | 'run' | 'recovery' | 'cooldown'; distanceM?: number; durationSec?: number; paceSecPerKm?: number; paceSecPer100m?: number; powerW?: number; effort?: RunEffort }
export interface RunRepeat { kind: 'repeat'; times: number; steps: RunStep[] }
export interface RunPayload { steps: (RunStep | RunRepeat)[] }
export interface HybridBlock { kind: 'run' | 'station'; name?: string; exerciseKey?: string; reps?: number; weightKg?: number; distanceM?: number; durationSec?: number; calories?: number }
export interface HybridPayload { format: HybridFormat; rounds?: number; timeCapSec?: number; blocks: HybridBlock[] }
export interface BjjPayload { focus: string; techniques?: string[]; gi?: 'gi' | 'nogi' | 'any'; drillMin?: number; rounds?: number; roundSec?: number }

interface Common { name: string; note?: string | null; dueOn?: string | null; restSec?: number | null }
export type WorkoutInput =
  | (Common & { kind: 'strength'; payload: StrengthPayload })
  | (Common & { kind: 'run'; payload: RunPayload })
  | (Common & { kind: 'ride'; payload: RunPayload })
  | (Common & { kind: 'swim'; payload: RunPayload })
  | (Common & { kind: 'hybrid'; payload: HybridPayload })
  | (Common & { kind: 'bjj'; payload: BjjPayload });

export type CoachWorkout = WorkoutInput & {
  id: string;
  coachId: string;
  athleteId: string;
  typeKey: string;
  status: 'assigned' | 'done' | 'skipped';
  activityId: string | null;
  editedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  planId?: string | null;
  week?: number | null;
  day?: number | null;
  organisationId?: string | null;
  organisation?: { name: string } | null;
  plan?: { id: string; name: string } | null;
  coach?: PlayerCard | null;
  athlete?: PlayerCard | null;
};

export interface PlanItem { week: number; day: number; workout: WorkoutInput }
export interface PlanInput { name: string; note?: string | null; weeks: number; items: PlanItem[] }
export interface CoachPlan {
  id: string;
  coachId: string;
  athleteId: string;
  organisationId: string | null;
  organisation: { name: string } | null;
  name: string;
  note: string | null;
  weeks: number;
  startsOn: string;
  endsOn?: string;
  createdAt: string;
  counts: { total: number; done: number; skipped: number };
  coach?: PlayerCard | null;
  athlete?: PlayerCard | null;
  workouts?: CoachWorkout[];
}
export type LibraryItem = { id: string; name: string; updatedAt: string } & ({ kind: 'workout'; data: WorkoutInput } | { kind: 'plan'; data: PlanInput });
export interface WeekCount { weekStart: string; assigned: number; done: number; skipped: number }
export interface CoachStats { weeks: number; assigned: number; done: number; rate: number | null; athletes: { athleteId: string; athlete: PlayerCard | null; weeks: WeekCount[]; assigned: number; done: number; rate: number | null }[] }
interface Recipients { athleteIds?: string[]; organisationId?: string | null }

export interface WorkoutResult {
  workout: CoachWorkout;
  activity: {
    id: string;
    typeKey: string;
    startedAt: string;
    localDate: string;
    durationSec: number;
    metrics: Record<string, unknown> | null;
    notes: string | null;
    sets: { exerciseKey: string; reps: number; weightKg: number; holdSec: number | null; rpe: number | null; distanceM?: number | null; calories?: number | null; isWarmup: boolean }[];
  } | null;
}

const get = <T>(key: readonly unknown[], path: string, query?: Record<string, string | undefined>, enabled = true) =>
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useQuery<T, Error>({ queryKey: key, queryFn: () => api<T>(path, { query }), enabled });

// ── Athlete ──
export const useMyCoachWorkouts = () => get<{ open: CoachWorkout[]; past: CoachWorkout[] }>(['coach-workouts', 'mine'], '/me/coach-workouts');
export const useMyCoachWorkout = (id: string | undefined) => get<CoachWorkout>(['coach-workouts', 'mine', id], `/me/coach-workouts/${id}`, undefined, !!id);
export const useSkipWorkout = () => useApiMutation<string>((id) => ({ path: `/me/coach-workouts/${id}/skip`, method: 'POST' }));
export const useReopenWorkout = () => useApiMutation<string>((id) => ({ path: `/me/coach-workouts/${id}/reopen`, method: 'POST' }));

// ── Coach ──
export const useSentWorkouts = (enabled = true) => get<CoachWorkout[]>(['coach-workouts', 'sent'], '/coach/workouts', undefined, enabled);
export const useWorkoutResult = (id: string | undefined) => get<WorkoutResult>(['coach-workouts', 'result', id], `/coach/workouts/${id}/result`, undefined, !!id);
export const useSendWorkout = () =>
  useApiMutation<{ workout: WorkoutInput } & Recipients, { sent: number; workouts: CoachWorkout[] }>((body) => ({ path: '/coach/workouts', method: 'POST', body }));
export const useSendPlan = () =>
  useApiMutation<{ plan: PlanInput; startsOn: string } & Recipients, { sent: number; plans: CoachPlan[] }>((body) => ({ path: '/coach/plans', method: 'POST', body }));
export const useSentPlans = (enabled = true) => get<CoachPlan[]>(['coach-plans', 'sent'], '/coach/plans', undefined, enabled);
export const useSentPlan = (id: string | undefined) => get<CoachPlan>(['coach-plans', 'sent', id], `/coach/plans/${id}`, undefined, !!id);
export const useDeletePlan = () => useApiMutation<string>((id) => ({ path: `/coach/plans/${id}`, method: 'DELETE' }));
export const useLibrary = (enabled = true) => get<LibraryItem[]>(['coach-library'], '/coach/library', undefined, enabled);
export const useSaveToLibrary = () =>
  useApiMutation<{ kind: 'workout'; name: string; data: WorkoutInput } | { kind: 'plan'; name: string; data: PlanInput }, LibraryItem>((body) => ({ path: '/coach/library', method: 'POST', body }));
export const useRemoveFromLibrary = () => useApiMutation<string>((id) => ({ path: `/coach/library/${id}`, method: 'DELETE' }));
export const useCoachStats = (weeks = 4) => get<CoachStats>(['coach-stats', weeks], '/coach/stats', { weeks: String(weeks) });
export const useMyCoachPlans = () => get<CoachPlan[]>(['coach-plans', 'mine'], '/me/coach-plans');
export const useMyCoachPlan = (id: string | undefined) => get<CoachPlan>(['coach-plans', 'mine', id], `/me/coach-plans/${id}`, undefined, !!id);
export const useEditWorkout = () =>
  useApiMutation<{ id: string; workout: WorkoutInput }, CoachWorkout>(({ id, workout }) => ({ path: `/coach/workouts/${id}`, method: 'PATCH', body: workout }));
export const useDeleteWorkout = () => useApiMutation<string>((id) => ({ path: `/coach/workouts/${id}`, method: 'DELETE' }));

/** The activity type a workout is logged as. */
export const LOG_TYPE: Record<WorkoutKind, string> = { strength: 'strength_training', run: 'running', ride: 'cycling', swim: 'swimming', hybrid: 'wod', bjj: 'bjj' };

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
/** YYYY-MM-DD plus n days. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** The local Monday of this week, plus `weeks`. */
export function mondayOf(weeks = 0): string {
  const d = new Date();
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return addDays(local, -((d.getDay() + 6) % 7) + weeks * 7);
}
