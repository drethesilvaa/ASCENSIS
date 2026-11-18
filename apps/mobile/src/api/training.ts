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
  resolved: UnitPrefs;
}

export const useTrainingPreferences = () =>
  useQuery<TrainingPreferences, Error>({ queryKey: ['training-preferences'], queryFn: () => api<TrainingPreferences>('/progression/preferences') });

export const useUpdateTrainingPreferences = () =>
  useApiMutation<Partial<Omit<TrainingPreferences, 'resolved'>>, TrainingPreferences>((body) => ({ path: '/progression/preferences', method: 'PATCH', body }));
