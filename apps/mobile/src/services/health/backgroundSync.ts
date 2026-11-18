import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { loadTokens } from '@/api/client';
import { autoSyncHealth } from './autoSync';

/**
 * Syncs health data while the app is closed.
 *
 * Android runs this through WorkManager, iOS through BGTaskScheduler. Both
 * treat the interval as a minimum: the system picks the moment (iOS usually
 * overnight while charging). Each sync reads from the last one, so nothing is
 * lost if a run is skipped. Opening the app also syncs (see autoSync.ts).
 */
const TASK = 'ascensis-health-sync';
/** Ask for a run every 12 hours, so at least one sync a day gets through. */
const INTERVAL_MINUTES = 12 * 60;

// Must be defined at module scope: a background launch runs this file before any screen mounts.
if (Platform.OS !== 'web') {
  TaskManager.defineTask(TASK, async () => {
    try {
      // A background launch starts without a session in memory.
      if (!(await loadTokens())) return BackgroundTask.BackgroundTaskResult.Success;
      await autoSyncHealth();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** Schedule the daily background sync. Safe to call on every launch. */
export async function scheduleBackgroundHealthSync(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(TASK)) return;
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: INTERVAL_MINUTES });
  } catch {
    // Background scheduling is best-effort; syncing on open still works.
  }
}

/** Stop the background sync, e.g. when the athlete disconnects health data. */
export async function cancelBackgroundHealthSync(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (await TaskManager.isTaskRegisteredAsync(TASK)) await BackgroundTask.unregisterTaskAsync(TASK);
  } catch {
    // Nothing scheduled.
  }
}
