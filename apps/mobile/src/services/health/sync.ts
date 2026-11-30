import { api } from '@/api/client';
import { queryClient } from '@/api/query';
import { healthProvider } from './provider';

export interface SyncSummary {
  received: number;
  imported: number;
  duplicates: number;
  flagged: number;
  rejected: number;
  alreadyImported: number;
  samplesImported: number;
  /** Days whose step total grew since the last sync. */
  updated: number;
  /** Sessions already on file that a second recording (a Garmin's, Strava's) filled in with heart rate, climb, splits or a route. */
  enriched: number;
}

const FIRST_SYNC_DAYS = 30;
/** Re-read a little before the last sync so late-arriving records are not missed. The server deduplicates. */
const OVERLAP_DAYS = 3;
const BATCH = 300;

/**
 * Read the device's health store and send what it holds to the server.
 * The server validates every record exactly as it would a manual entry,
 * skips anything already imported, and when a record is another copy of a session
 * already on file (the phone's run and a Garmin's), adds what it measured to that session.
 */
export async function syncHealth(lastSyncAt: string | null, fullHistory = false, from?: Date): Promise<SyncSummary> {
  if (!healthProvider.key) throw new Error('Health data is not available on this device.');
  // `from`: re-read from a given day, e.g. so an older session picks up a route allowed since.
  const since = from
    ? new Date(from.getTime() - 86_400_000)
    : !fullHistory && lastSyncAt
      ? new Date(new Date(lastSyncAt).getTime() - OVERLAP_DAYS * 86_400_000)
      : new Date(Date.now() - FIRST_SYNC_DAYS * 86_400_000);
  const { workouts, samples } = await healthProvider.read(since);

  const total: SyncSummary = { received: 0, imported: 0, duplicates: 0, flagged: 0, rejected: 0, alreadyImported: 0, samplesImported: 0, updated: 0, enriched: 0 };
  const batches = Math.max(1, Math.ceil(Math.max(workouts.length, samples.length) / BATCH));
  for (let i = 0; i < batches; i++) {
    const { summary } = await api<{ summary: SyncSummary }>('/integrations/health/sync', {
      method: 'POST',
      body: { provider: healthProvider.key, workouts: workouts.slice(i * BATCH, (i + 1) * BATCH), samples: samples.slice(i * BATCH, (i + 1) * BATCH) },
    });
    for (const key of Object.keys(total) as (keyof SyncSummary)[]) total[key] += summary[key] ?? 0;
  }
  await queryClient.invalidateQueries();
  return total;
}
