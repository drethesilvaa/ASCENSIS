import { AppState, Platform } from 'react-native';
import { api } from '@/api/client';
import { queryClient } from '@/api/query';
import type { SavedRoute } from '@/api/routes';
import type { Activity, HealthStatus, Me } from '@/api/types';
import { tr } from '@/lib/i18n';
import { healthProvider } from '@/services/health/provider';
import { syncHealth } from '@/services/health/sync';
import { endLiveActivity, startLiveActivity } from '@/services/liveActivity';
import { useLiveActivity } from '@/stores/liveActivity';
import { ACTIVITY_TYPES } from '@ascensis/engine';
import { recentSportKeys } from '@/lib/recentSports';
import { isWatchSport, watch, type WatchEnded, type WatchMetrics } from '../../modules/ascensis-watch';

/**
 * Keeps the live session in step with a workout recorded on Apple Watch or Wear OS.
 *
 * The watch owns the workout; this only mirrors it (time, heart rate, distance)
 * so the athlete can follow and control it from the phone, whichever device
 * started it. When it ends the watch saves it to Health, and it is imported from
 * there like any other Health workout, so it is never logged twice.
 */
export function startWatchBridge(): () => void {
  if (!watch.inBuild) return () => undefined;
  const store = useLiveActivity.getState;

  const adopt = (metrics: WatchMetrics) => {
    const before = store();
    const adopting = before.startedAt !== metrics.startedAt;
    before.applyWatchMetrics(metrics);
    // A workout started on the watch also gets the lock-screen live activity on the phone.
    if (adopting && store().device === 'watch') {
      const name = ACTIVITY_TYPES.find((t) => t.key === metrics.typeKey)?.name ?? 'Workout';
      // The live screen's own push effect sets metricLabel (sets/rounds/distance) once it mounts.
      void startLiveActivity({ activityName: tr(name), startedAt: Date.now() - metrics.elapsedSec * 1000 });
    }
  };

  // Wear OS heart-rate zones need the athlete's age; Apple Watch reads it from Health.
  if (Platform.OS === 'android') void api<Me>('/me').then((me) => watch.setMaxHeartRate(me.profile?.birthYear)).catch(() => undefined);

  // Catch up with a session that was mirrored before JavaScript was listening (cold launch).
  const current = watch.current();
  if (current?.event === 'metrics' && current.startedAt && current.typeKey) adopt(current as WatchMetrics);

  const unsubscribe = watch.subscribe((event) => {
    switch (event.event) {
      case 'metrics':
        adopt(event);
        break;
      case 'state':
        if (event.state === 'paused' || event.state === 'running') store().setWatchPaused(event.state === 'paused');
        if (event.state === 'stopping') store().setWatchEnding(true);
        break;
      case 'ended':
        endLiveActivity();
        store().watchEnded(event);
        void importWatchWorkout(event);
        break;
      case 'error':
        store().setWatchEnding(false);
        break;
    }
  });
  const stopRoutes = syncRoutesToWatch();
  const stopRecent = syncRecentSportsToWatch();
  return () => {
    unsubscribe();
    stopRoutes();
    stopRecent();
  };
}

/** Routes the watch can guide along: the ones with a GPS shape it can follow. */
const toWatchRoutes = (items: SavedRoute[]) =>
  items.map((r) => ({ id: r.id, name: r.name, typeKey: r.typeKey, polyline: r.polyline, distanceM: r.distanceM, elevationGainM: r.elevationGainM, bestSec: r.bestSec, attempts: r.attempts }));

/**
 * Keeps the watch's copy of the saved routes current: sent once at start and
 * again whenever the routes list changes (saved, renamed, deleted, new best).
 */
function syncRoutesToWatch(): () => void {
  const fetchAndSend = () => {
    if (!watch.availability().installed) return;
    void queryClient.fetchQuery<{ items: SavedRoute[] }>({ queryKey: ['routes'], queryFn: () => api('/routes'), staleTime: 60_000 })
      .then((data) => watch.syncRoutes(toWatchRoutes(data.items)))
      .catch(() => undefined);
  };
  fetchAndSend();
  // A watch app installed (or a watch paired) after launch gets the routes as soon as it appears.
  const stopAvailability = watch.subscribe((event) => { if (event.event === 'availability' && event.installed) fetchAndSend(); });
  const stopCache = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    const key = event.query.queryKey;
    const items = (event.query.state.data as { items?: SavedRoute[] } | undefined)?.items;
    if (key.length === 1 && key[0] === 'routes' && items && watch.availability().installed) watch.syncRoutes(toWatchRoutes(items));
  });
  return () => {
    stopAvailability();
    stopCache();
  };
}

/** The log's newest sports that the watch can record, newest first. */
const toWatchRecent = (items: readonly Activity[]) => recentSportKeys(items, (key) => isWatchSport(key), 8);

/**
 * Orders the watch's sport ring by what the athlete practised lately: sent at
 * start and whenever the log is refetched (a session saved, imported or deleted).
 */
function syncRecentSportsToWatch(): () => void {
  let last = '';
  const send = (items: readonly Activity[]) => {
    const keys = toWatchRecent(items);
    const signature = keys.join(',');
    if (!keys.length || signature === last || !watch.availability().installed) return;
    last = signature;
    watch.syncRecentSports(keys);
  };
  const fetchAndSend = () => {
    if (!watch.availability().installed) return;
    void queryClient.fetchQuery<{ items: Activity[] }>({ queryKey: ['activities', {}], queryFn: () => api('/activities', { query: { limit: 60 } }), staleTime: 60_000 })
      .then((data) => send(data.items))
      .catch(() => undefined);
  };
  fetchAndSend();
  const stopAvailability = watch.subscribe((event) => { if (event.event === 'availability' && event.installed) { last = ''; fetchAndSend(); } });
  const stopCache = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    const key = event.query.queryKey;
    const items = (event.query.state.data as { items?: Activity[] } | undefined)?.items;
    // The unfiltered log only: a list filtered by sport would say every recent session was that sport.
    if (key[0] === 'activities' && key.length === 2 && JSON.stringify(key[1]) === '{}' && items) send(items);
  });
  return () => {
    stopAvailability();
    stopCache();
  };
}

/** Health on the phone receives the watch's workout a few seconds to a minute after it is saved. */
const IMPORT_TRIES_MS = [4_000, 15_000, 45_000, 120_000];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function importWatchWorkout(result: WatchEnded): Promise<void> {
  const setStatus = (watchImport: ReturnType<typeof useLiveActivity.getState>['watchImport']) => useLiveActivity.setState({ watchImport });
  if (!result.saved || !result.workoutId) return setStatus('failed');
  setStatus('waiting');
  try {
    const status = await api<HealthStatus>('/integrations/health');
    const connection = status.connections.find((c) => c.provider === healthProvider.key);
    if (connection?.status !== 'connected') return setStatus('not_connected');
    for (const delay of IMPORT_TRIES_MS) {
      await wait(delay);
      // In the background the next foreground sync picks it up instead.
      if (AppState.currentState !== 'active') continue;
      // Only sync once Health on the phone actually has this workout.
      const { workouts } = await healthProvider.read(new Date(result.startedAt - 60_000));
      if (!workouts.some((w) => w.externalId.toLowerCase() === result.workoutId!.toLowerCase())) continue;
      await syncHealth(connection.lastSyncAt, false, new Date(result.startedAt));
      return setStatus('imported');
    }
    setStatus('not_found');
  } catch {
    setStatus('failed');
  }
}
