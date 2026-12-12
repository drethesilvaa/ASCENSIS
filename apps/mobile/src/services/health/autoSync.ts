import { api } from '@/api/client';
import type { HealthStatus } from '@/api/types';
import { track } from '@/services/monitoring';
import { healthProvider } from './provider';
import { syncHealth } from './sync';

/**
 * Sync again on opening the app once the last sync is older than this, so a workout shows up soon after it is recorded.
 * Short on purpose: someone who just finished a watch workout opens the app to see it, often minutes after the last sync.
 * (Was 30 min, which hid fresh workouts.) The background task runs every 12 h, so this only adds foreground syncs.
 */
const SYNC_EVERY_MS = 2 * 60 * 1000;

let running: Promise<boolean> | null = null;

/** Ask for health access and mark the connection on the server. Resolves true when access was granted. */
export async function connectHealth(): Promise<boolean> {
  if (!healthProvider.key) return false;
  const availability = await healthProvider.availability();
  if (!availability.available) return false;
  const { granted, scopes } = await healthProvider.requestPermissions();
  if (!granted) return false;
  await api(`/integrations/health/${healthProvider.key}`, { method: 'PUT', body: { status: 'connected', scopes } });
  track('health_connected', { provider: healthProvider.key });
  await syncHealth(null);
  return true;
}

/**
 * After an update that reads a new data type (e.g. steps on Apple Health),
 * show the permission screen once for the new type, then re-read the last
 * 30 days so its history is imported too. Foreground only: never call this
 * from the background task.
 */
export async function askForNewHealthTypes(): Promise<void> {
  if (!healthProvider.key || !healthProvider.hasUnaskedTypes) return;
  try {
    if (!(await healthProvider.hasUnaskedTypes())) return;
    const { granted, scopes } = await healthProvider.requestPermissions();
    if (!granted) return;
    await api(`/integrations/health/${healthProvider.key}`, { method: 'PUT', body: { status: 'connected', scopes } });
    await syncHealth(null, true);
  } catch {
    // Best-effort: the athlete can still reconnect from settings.
  }
}

/**
 * Called on launch and whenever the app returns to the foreground. If health
 * data is connected and the last sync is stale, sync quietly. Each sync reads
 * from the last sync time, so days the app was not opened are still imported.
 * Resolves true when health data is connected.
 */
export function autoSyncHealth(): Promise<boolean> {
  if (!healthProvider.key) return Promise.resolve(false);
  running ??= (async () => {
    try {
      const status = await api<HealthStatus>('/integrations/health');
      const connection = status.connections.find((c) => c.provider === healthProvider.key);
      if (connection?.status !== 'connected') return false;
      const last = connection.lastSyncAt ? Date.parse(connection.lastSyncAt) : 0;
      if (Date.now() - last >= SYNC_EVERY_MS && (await healthProvider.availability()).available) {
        await syncHealth(connection.lastSyncAt).catch(() => undefined);
      }
      return true;
    } catch {
      // A background sync never interrupts the athlete; "Sync now" in settings shows errors.
      return false;
    } finally {
      running = null;
    }
  })();
  return running;
}
