/**
 * Track A client: training preferences and other core-loop endpoints.
 * Kept out of `types.ts` / `hooks.ts` so both tracks can edit the client in parallel.
 */
import { useQuery } from '@tanstack/react-query';
import type { UnitPrefs } from '@ascensis/engine';
import { api } from './client';
import { useApiMutation } from './hooks';

export interface TrainingPreferences {
  units: 'metric' | 'imperial';
  weightUnit: 'kg' | 'lb' | null;
  distanceUnit: 'km' | 'mi' | null;
  swimUnit: 'm' | 'yd' | null;
  hideBodyweightViews: boolean;
  resolved: UnitPrefs;
}

export const useTrainingPreferences = () =>
  useQuery<TrainingPreferences, Error>({ queryKey: ['training-preferences'], queryFn: () => api<TrainingPreferences>('/progression/preferences') });

export const useUpdateTrainingPreferences = () =>
  useApiMutation<Partial<Omit<TrainingPreferences, 'resolved'>>, TrainingPreferences>((body) => ({ path: '/progression/preferences', method: 'PATCH', body }));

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
