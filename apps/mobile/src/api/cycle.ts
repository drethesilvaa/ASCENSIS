/**
 * Cycle tracking client (docs/plan/cycle-tracking.md).
 *
 * Privacy rules for this file and everything that uses it:
 * - Query keys start with `cycle`, which is never added to the offline cache's
 *   persisted set (services/offlineCache.ts): nothing here is written to disk.
 * - Dates travel in the request body, never in a URL or query string: proxies and CDNs log URLs.
 * - Writes go straight to the API, never through the offline outbox (which is
 *   stored on the device), and are never tracked in analytics (see trackWrite).
 * - Cycle queries are removed from memory on sign-out and when the feature is
 *   turned off (`forgetCycleQueries`).
 */
import type { CycleCheckIn, CycleContext, CycleEstimate, CycleFlow, CycleInsight, CycleMood, CyclePeriod, CycleSymptom } from '@ascensis/engine';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { api } from './client';
import { deleteSecret } from './storage';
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

/** A timed entry inside a day (the hourly agenda). `time` is wall-clock "HH:MM". */
export interface CycleEntry {
  id: string;
  time: string;
  flow?: CycleFlow | null;
  mood: CycleMood | null;
  symptoms: CycleSymptom[];
  note: string | null;
}

export interface CycleDay {
  date: string;
  flow: CycleFlow | null;
  symptoms: CycleSymptom[];
  note: string | null;
  checkIn: CycleCheckIn | null;
  /** Absent from an older API. */
  mood?: CycleMood | null;
  /** Timed entries of the day; absent from an older API. */
  entries?: CycleEntry[];
}

export interface CycleSummary {
  today: string;
  /** The athlete's local time "HH:MM" (absent from an older API). */
  time?: string;
  context: CycleContext;
  currentPeriod: CyclePeriod | null;
  estimate: CycleEstimate | null;
  /** Days past the estimated window with no period logged yet; null when not late. */
  overdueDays?: number | null;
  /** How many periods are logged (absent from an older API). */
  periodsLogged?: number;
  /** Periods still to log before an estimate appears; null when the context turns the estimate off (absent from an older API). */
  periodsToEstimate?: number | null;
  cycleLengths: number[];
  insight: CycleInsight | null;
  gapNote: { audience: 'adult' | 'under18'; since: string } | null;
  checkIn: { ask: false } | { ask: true; choice: CycleCheckIn | null };
  consentNotice: boolean;
}

/** Every cycle query key starts with this. Never persisted (offlineCache.ts). */
export const CYCLE_KEY = 'cycle';

/**
 * Days on which she closed the check-in card with its X. Memory only, on purpose: which days had
 * symptoms is health data and is never written to the device. It comes back tomorrow, after a restart,
 * and as soon as anything is logged or answered.
 */
const hiddenCheckIns = new Set<string>();
const hiddenListeners = new Set<() => void>();
const emitHidden = () => hiddenListeners.forEach((l) => l());
export function hideCheckInFor(date: string): void {
  hiddenCheckIns.add(date);
  emitHidden();
}
function showCheckIns(): void {
  if (hiddenCheckIns.size === 0) return;
  hiddenCheckIns.clear();
  emitHidden();
}
export const useCheckInHidden = (date: string): boolean =>
  useSyncExternalStore(
    (cb) => {
      hiddenListeners.add(cb);
      return () => void hiddenListeners.delete(cb);
    },
    () => hiddenCheckIns.has(date),
    () => false,
  );

/** Device key for when the "add earlier periods" card was closed (a date only). */
export const EARLIER_KEY = 'ascensis.cycle-earlier-dismissed';

/** Drop every cycle query from memory, and the one device key (sign-out, turning the feature off). */
export function forgetCycleQueries(): void {
  showCheckIns();
  void deleteSecret(EARLIER_KEY).catch(() => undefined);
  queryClient.removeQueries({ queryKey: [CYCLE_KEY] });
}

export const useCycleSettings = (enabled = true) =>
  useQuery<CycleSettings, Error>({ queryKey: [CYCLE_KEY, 'settings'], queryFn: () => api<CycleSettings>('/cycle/settings'), enabled });

/** Only asked for while the feature is on; the routes answer 403 otherwise. */
export const useCycleSummary = (enabled: boolean) =>
  useQuery<CycleSummary, Error>({ queryKey: [CYCLE_KEY, 'summary'], queryFn: () => api<CycleSummary>('/cycle/summary'), enabled, retry: false });

export const useCycleDays = (from: string, to: string, enabled: boolean) =>
  useQuery<{ days: CycleDay[] }, Error>({ queryKey: [CYCLE_KEY, 'days', from, to], queryFn: () => api('/cycle/days/search', { method: 'POST', body: { from, to } }), enabled, retry: false });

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
      // Logging or answering brings a closed check-in card back.
      showCheckIns();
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
  useCycleMutation<{ date: string; flow: CycleFlow | null; symptoms: CycleSymptom[]; note: string | null; mood: CycleMood | null }, { date: string; day: CycleDay | null }>((body) => ({ path: '/cycle/day', method: 'PUT', body }));

/** "My period was from X to Y": one write for the range (end optional). */
export const useLogCyclePeriod = () =>
  useCycleMutation<{ start: string; end?: string; flow?: 'light' | 'medium' | 'heavy' }, { days: CycleDay[] }>((body) => ({ path: '/cycle/period', method: 'PUT', body }));

export const useSaveCycleEntry = () =>
  useCycleMutation<{ id?: string; date: string; time: string; flow: CycleFlow | null; mood: CycleMood | null; symptoms: CycleSymptom[]; note: string | null }, { date: string; day: CycleDay | null }>((body) => ({ path: '/cycle/entry', method: 'PUT', body }));

export const useDeleteCycleEntry = () => useCycleMutation<string, { date: string; day: CycleDay | null }>((id) => ({ path: '/cycle/entry/delete', method: 'POST', body: { id } }));

export const useDeleteCycleDay = () => useCycleMutation<string, { date: string; day: null }>((date) => ({ path: '/cycle/day/delete', method: 'POST', body: { date } }));

export const useCycleCheckIn = () => useCycleMutation<CycleCheckIn, CycleSummary>((choice) => ({ path: '/cycle/check-in', method: 'PUT', body: { choice } }));

export const useDismissCycleGap = () => useCycleMutation<void, CycleSummary>(() => ({ path: '/cycle/gap-dismiss', method: 'POST' }));

export const useWipeCycle = () => useCycleMutation<void, CycleSettings>(() => ({ path: '/cycle', method: 'DELETE' }));
