import { AppState, Platform } from 'react-native';
import { api } from '@/api/client';
import type { HealthStatus, Me } from '@/api/types';
import { tr } from '@/lib/i18n';
import { healthProvider } from '@/services/health/provider';
import { syncHealth } from '@/services/health/sync';
import { endLiveActivity, startLiveActivity } from '@/services/liveActivity';
import { useLiveActivity } from '@/stores/liveActivity';
import { ACTIVITY_TYPES } from '@ascensis/engine';
import { watch, type WatchEnded, type WatchMetrics } from '../../modules/ascensis-watch';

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
      void startLiveActivity({ activityName: tr(name), startedAt: Date.now() - metrics.elapsedSec * 1000, setCount: 0 });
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
  return unsubscribe;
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
