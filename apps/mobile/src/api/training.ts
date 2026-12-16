/**
 * Track A client: training preferences and other core-loop endpoints.
 * Kept out of `types.ts` / `hooks.ts` so both tracks can edit the client in parallel.
 */
import { useQuery, type UseMutationResult } from '@tanstack/react-query';
import type { BjjSession, UnitPrefs } from '@ascensis/engine';
import { useState } from 'react';
import { useOutbox, type OutboxKind } from '@/stores/outbox';
import { api, ApiError } from './client';
import { useApiMutation } from './hooks';

export interface TrainingPreferences {
  units: 'metric' | 'imperial';
  weightUnit: 'kg' | 'lb' | null;
  distanceUnit: 'km' | 'mi' | null;
  swimUnit: 'm' | 'yd' | null;
  hideBodyweightViews: boolean;
  sleepTargetHours: number | null;
  /** Personal daily water target in ml; null follows bodyweight. */
  hydrationTargetMl: number | null;
  /** Effective target in ml; null when it would come from a hidden bodyweight. */
  hydrationTargetResolvedMl: number | null;
  ageGrading: boolean;
  birthYear: number | null;
  adaptiveAthlete: boolean;
  notApplicableAttributes: string[];
  resolved: UnitPrefs;
}

export const useTrainingPreferences = () =>
  useQuery<TrainingPreferences, Error>({ queryKey: ['training-preferences'], queryFn: () => api<TrainingPreferences>('/progression/preferences') });

export const useUpdateTrainingPreferences = () =>
  useApiMutation<Partial<Omit<TrainingPreferences, 'resolved' | 'hydrationTargetResolvedMl'>>, TrainingPreferences>((body) => ({ path: '/progression/preferences', method: 'PATCH', body }));

/** Effective daily water target in ml, or null while loading or when it would come from a hidden bodyweight. */
export const useWaterTargetMl = (): number | null => useTrainingPreferences().data?.hydrationTargetResolvedMl ?? null;

export interface WellbeingSignal {
  key: 'rest_day' | 'many_sessions_today' | 'fuel';
  title: string;
  body: string;
  showResource: boolean;
}

export interface WellbeingState {
  signals: WellbeingSignal[];
  resource: { label: string; url: string };
  hideBodyweightViews: boolean;
  dismissedUntil: string | null;
}

export const useWellbeing = () => useQuery<WellbeingState, Error>({ queryKey: ['wellbeing'], queryFn: () => api<WellbeingState>('/progression/wellbeing') });
export const useDismissWellbeing = () => useApiMutation<void, WellbeingState>(() => ({ path: '/progression/wellbeing/dismiss', method: 'POST' }));

/** True when the athlete chose to hide bodyweight numbers and bodyweight-relative views. */
export function useHideBodyweight(): boolean {
  return useWellbeing().data?.hideBodyweightViews ?? false;
}

/** A5: XP explanation and daily meter, returned with every activity write and on the overview. */
export interface XpExplanation {
  amount: number;
  reason: string;
}
export interface XpDayMeter {
  activity: { earned: number; cap: number };
  lifestyle: { earned: number; cap: number };
  trainingSessions: number;
  nextSessionMultiplier: number;
}
export interface XpReport {
  xpExplanation?: XpExplanation;
  xpDay?: XpDayMeter;
}

/** A6: most recent session of a type (with sets), for "repeat last session". */
export const useLastActivity = (typeKey: string | undefined) =>
  useQuery<{ activity: ActivityDetailLite | null }, Error>({
    queryKey: ['activity-last', typeKey],
    queryFn: () => api<{ activity: ActivityDetailLite | null }>('/activities/last', { query: { typeKey } }),
    enabled: !!typeKey,
  });

export interface ActivityDetailLite {
  id: string;
  typeKey: string;
  startedAt: string;
  durationSec: number;
  localDate: string;
  metrics: Record<string, unknown> & { distanceKm?: number | null; rpe?: number | null; bjj?: BjjSession | null };
  indoor?: boolean;
  assisted?: boolean;
  sets: { exerciseKey: string; reps: number; weightKg: number; holdSec: number | null; distanceM?: number | null; calories?: number | null; style?: string | null; tempo?: string | null; percent1rm?: number | null; heightCm?: number | null; complex?: string | null; isWarmup: boolean; fromWod?: boolean }[];
}

export interface BatchItem {
  typeKey: string;
  startedAt: string;
  durationSec: number;
  utcOffsetMinutes?: number;
  metrics: Record<string, unknown>;
  notes?: string | null;
  indoor?: boolean;
  assisted?: boolean;
}

export interface BatchResponse {
  activities: { id: string; typeKey: string; localDate: string; status: string }[];
  sessionGroupId: string | null;
  progress: { xp: { gained: number }; events: unknown[] };
  xpDay: XpDayMeter;
}

/** A6: "log the week" or a brick session in one request. */
export const useLogBatch = () => useApiMutation<{ items: BatchItem[]; brick?: boolean }, BatchResponse>((body) => ({ path: '/activities/batch', method: 'POST', body }));

/** A8: bodyweight history. */
export interface BodyweightEntry {
  id: string;
  kg: number;
  measuredAt: string;
  localDate: string;
  source: string;
}
export const useBodyweight = () =>
  useQuery<{ current: number | null; hidden: boolean; entries: BodyweightEntry[] }, Error>({ queryKey: ['bodyweight'], queryFn: () => api('/progression/bodyweight') });
export const useAddBodyweight = () => useApiMutation<{ kg: number; measuredAt?: string }, { rescored: number }>((body) => ({ path: '/progression/bodyweight', method: 'POST', body }));
export const useRemoveBodyweight = () => useApiMutation<string, { rescored: number }>((id) => ({ path: `/progression/bodyweight/${id}`, method: 'DELETE' }));

/** A9: age-graded equivalent shown beside a raw score (never instead of it). */
export interface AgeGraded {
  age: number;
  factor: number;
  gradedValue: number;
  gradedScore: number;
  bracket: { key: string; label: string };
  version: string;
}

/** A10: pause / modified mode. */
export type PauseReason = 'injury' | 'illness' | 'pregnancy' | 'postpartum' | 'other';
export interface PauseStatus {
  paused: boolean;
  pausedAt: string | null;
  pauseReason: PauseReason | null;
  pauseUntil: string | null;
}
export const usePause = () => useQuery<PauseStatus, Error>({ queryKey: ['pause'], queryFn: () => api('/progression/pause') });
export const useStartPause = () => useApiMutation<{ reason: PauseReason; until?: string }, PauseStatus>((body) => ({ path: '/progression/pause', method: 'POST', body }));
export const useEndPause = () => useApiMutation<void, PauseStatus>(() => ({ path: '/progression/pause', method: 'DELETE' }));

/** A12: workout templates and last-session numbers. */
export interface TemplateSet {
  reps: number;
  weightKg?: number;
  holdSec?: number;
  distanceM?: number;
  calories?: number;
}
export interface WorkoutTemplate {
  id: string;
  name: string;
  typeKey: string;
  payload: { exercises: { exerciseKey: string; sets: TemplateSet[] }[] };
  restSec: number | null;
  lastUsedAt: string | null;
}
export const useTemplates = (enabled = true) =>
  useQuery<{ items: WorkoutTemplate[] }, Error>({ queryKey: ['templates'], queryFn: () => api('/activities/templates'), enabled });
export const useCreateTemplate = () =>
  useApiMutation<Omit<WorkoutTemplate, 'id' | 'lastUsedAt'>, WorkoutTemplate>((body) => ({ path: '/activities/templates', method: 'POST', body }));
export const useUseTemplate = () => useApiMutation<string, WorkoutTemplate>((id) => ({ path: `/activities/templates/${id}`, method: 'PATCH', body: { used: true } }));
export const useDeleteTemplate = () => useApiMutation<string, void>((id) => ({ path: `/activities/templates/${id}`, method: 'DELETE' }));
export const fetchLastSets = (keys: string[]) =>
  api<{ exercises: Record<string, { startedAt: string; sets: { reps: number; weightKg: number; holdSec: number | null; distanceM?: number | null; calories?: number | null }[] }> }>('/activities/exercises/last', { query: { keys: keys.join(',') } });

/** A13: a write that is kept in the outbox when the device is offline. */
export interface QueuedOp {
  kind: OutboxKind;
  method: 'POST' | 'PATCH' | 'DELETE';
  path: string;
  label: string;
  body?: Record<string, unknown>;
}

/**
 * Wrap a mutation so a network failure queues it instead of failing. `queued`
 * holds the input that was queued; `error` excludes network errors.
 */
export function useQueuedMutation<TOut, TIn>(m: UseMutationResult<TOut, Error, TIn>, toOp: (input: TIn) => QueuedOp) {
  const enqueue = useOutbox((s) => s.enqueue);
  const [queued, setQueued] = useState<TIn | null>(null);
  const offline = m.error instanceof ApiError && m.error.isNetwork;
  return {
    isPending: m.isPending,
    variables: m.variables,
    error: offline ? null : m.error,
    queued,
    mutate: (input: TIn, opts?: { onSuccess?: () => void; onQueued?: () => void }) => {
      setQueued(null);
      m.mutate(input, {
        onSuccess: () => opts?.onSuccess?.(),
        onError: (error) => {
          if (error instanceof ApiError && error.isNetwork) {
            void enqueue(toOp(input)).then(() => {
              setQueued(input);
              opts?.onQueued?.();
            });
          }
        },
      });
    },
  };
}
