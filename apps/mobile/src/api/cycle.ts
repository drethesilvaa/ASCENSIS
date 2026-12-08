/**
 * Cycle tracking client (docs/plan/cycle-tracking.md).
 *
 * Privacy rules for this file and everything that uses it:
 * - Query keys start with `cycle`, which is never added to the offline cache's
 *   persisted set (services/offlineCache.ts): nothing here is written to disk.
 * - Writes go straight to the API, never through the offline outbox (which is
 *   stored on the device), and are never tracked in analytics (see trackWrite).
 * - Cycle queries are removed from memory on sign-out and when the feature is
 *   turned off (`forgetCycleQueries`).
 */
import type { CycleCheckIn, CycleContext, CycleEstimate, CycleFlow, CycleInsight, CyclePeriod, CycleSymptom } from '@ascensis/engine';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import { queryClient } from './query';

export type ConsentStatus = 'none' | 'current' | 'notice' | 'outdated';

export interface CycleSettings {
  enabled: boolean;
  context: CycleContext;
  remindersOn: boolean;
  consentAt: string | null;
  consentVersion: string | null;
  consent: { status: ConsentStatus; currentVersion: string };
}

export interface CycleDay {
  date: string;
  flow: CycleFlow | null;
  symptoms: CycleSymptom[];
  note: string | null;
  checkIn: CycleCheckIn | null;
}

export interface CycleSummary {
  today: string;
  context: CycleContext;
  currentPeriod: CyclePeriod | null;
  estimate: CycleEstimate | null;
  cycleLengths: number[];
  insight: CycleInsight | null;
  gapNote: { audience: 'adult' | 'under18'; since: string } | null;
  checkIn: { ask: false } | { ask: true; choice: CycleCheckIn | null };
  consentNotice: boolean;
}

/** Every cycle query key starts with this. Never persisted (offlineCache.ts). */
export const CYCLE_KEY = 'cycle';

/** Drop every cycle query from memory (sign-out, turning the feature off). */
export function forgetCycleQueries(): void {
  queryClient.removeQueries({ queryKey: [CYCLE_KEY] });
}

export const useCycleSettings = (enabled = true) =>
  useQuery<CycleSettings, Error>({ queryKey: [CYCLE_KEY, 'settings'], queryFn: () => api<CycleSettings>('/cycle/settings'), enabled });

/** Only asked for while the feature is on; the routes answer 403 otherwise. */
export const useCycleSummary = (enabled: boolean) =>
  useQuery<CycleSummary, Error>({ queryKey: [CYCLE_KEY, 'summary'], queryFn: () => api<CycleSummary>('/cycle/summary'), enabled, retry: false });

export const useCycleDays = (from: string, to: string, enabled: boolean) =>
  useQuery<{ days: CycleDay[] }, Error>({ queryKey: [CYCLE_KEY, 'days', from, to], queryFn: () => api('/cycle/days', { query: { from, to } }), enabled, retry: false });

/**
 * A cycle write. Not `useApiMutation`: that one reports writes to analytics and
 * shows progression celebrations; cycle writes do neither. After a write the
 * cycle queries and the screens that rest protection can move (quests, overview) refresh.
 */
function useCycleMutation<TInput, TOutput>(build: (input: TInput) => { path: string; method: 'PUT' | 'POST' | 'DELETE'; body?: unknown }) {
  const client = useQueryClient();
  return useMutation<TOutput, Error, TInput>({
    mutationFn: (input) => {
      const { path, ...options } = build(input);
      return api<TOutput>(path, options);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [CYCLE_KEY] });
      void client.invalidateQueries({ queryKey: ['quests'] });
      void client.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export interface SettingsChange {
  enabled?: boolean;
  consent?: true;
  consentVersion?: string;
  keepData?: boolean;
  context?: CycleContext;
  remindersOn?: boolean;
}

export const useUpdateCycleSettings = () => useCycleMutation<SettingsChange, CycleSettings>((body) => ({ path: '/cycle/settings', method: 'PUT', body }));

export const useSaveCycleDay = () =>
  useCycleMutation<{ date: string; flow: CycleFlow | null; symptoms: CycleSymptom[]; note: string | null }, { date: string; day: CycleDay | null }>(({ date, ...body }) => ({ path: `/cycle/days/${date}`, method: 'PUT', body }));

export const useDeleteCycleDay = () => useCycleMutation<string, { date: string; day: null }>((date) => ({ path: `/cycle/days/${date}`, method: 'DELETE' }));

export const useCycleCheckIn = () => useCycleMutation<CycleCheckIn, CycleSummary>((choice) => ({ path: '/cycle/check-in', method: 'PUT', body: { choice } }));

export const useDismissCycleGap = () => useCycleMutation<void, CycleSummary>(() => ({ path: '/cycle/gap-dismiss', method: 'POST' }));

export const useWipeCycle = () => useCycleMutation<void, CycleSettings>(() => ({ path: '/cycle', method: 'DELETE' }));
