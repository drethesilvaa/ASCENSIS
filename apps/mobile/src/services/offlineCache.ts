import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { ApiError } from '@/api/client';
import { queryClient } from '@/api/query';
import { useConnectivity } from '@/stores/connectivity';
import { withoutCycleData } from '@/lib/cyclePrivacy';

/**
 * Offline copy of the screens an athlete opens most (A13, report F24/I14):
 * dashboard, quests, history, records and settings data. Written to disk as
 * queries succeed and read back on launch, so the app opens to the last known
 * state with no connection. Stale on arrival: everything refetches as soon as
 * the server can be reached. Tied to the account and wiped on sign-out.
 */
// Never add `cycle` (or any cycle query key) here: cycle tracking is health data that must not be
// written to the device (docs/plan/cycle-tracking.md). It stays in memory and leaves on sign-out.
const PERSISTED = new Set(['me', 'overview', 'quests', 'activities', 'daily', 'records', 'power', 'achievements', 'assessment-catalog', 'milestones', 'training-preferences', 'wellbeing', 'pause', 'templates', 'bodyweight', 'attribute']);
const KEY = 'ascensis.offline-cache';
const file = () => new File(Paths.document, 'ascensis-offline-cache.json');
/** Older than this is not shown at all. */
const MAX_AGE_MS = 14 * 86_400_000;

interface Snapshot {
  userId: string;
  /** The signed-in session, so a launch with no connection can open on this account. */
  session?: unknown;
  savedAt: number;
  entries: { key: unknown[]; data: unknown; updatedAt: number }[];
}

async function read(): Promise<Snapshot | null> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : file().exists ? await file().text() : null;
    return raw ? (JSON.parse(raw) as Snapshot) : null;
  } catch {
    return null;
  }
}

async function write(snapshot: Snapshot | null): Promise<void> {
  try {
    const json = snapshot ? JSON.stringify(snapshot) : '';
    if (Platform.OS === 'web') {
      if (snapshot) globalThis.localStorage?.setItem(KEY, json);
      else globalThis.localStorage?.removeItem(KEY);
      return;
    }
    const f = file();
    if (!snapshot) {
      if (f.exists) f.delete();
      return;
    }
    if (!f.exists) f.create();
    await f.write(json);
  } catch {
    // A missing cache only costs an empty screen while offline.
  }
}

let currentUser: string | null = null;
let currentSession: unknown = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let unsubscribe: (() => void) | null = null;

function snapshot(): Snapshot | null {
  if (!currentUser) return null;
  const entries = queryClient
    .getQueryCache()
    .getAll()
    .filter((q) => PERSISTED.has(String(q.queryKey[0])) && q.state.status === 'success' && q.state.data !== undefined)
    .map((q) => ({ key: [...q.queryKey], data: withoutCycleData(q.queryKey[0], q.state.data), updatedAt: q.state.dataUpdatedAt }));
  return { userId: currentUser, session: currentSession, savedAt: Date.now(), entries };
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void write(snapshot()), 1500);
}

/** The session saved with the last copy, if it is recent enough to open the app on while offline. */
export async function cachedSession<T>(): Promise<T | null> {
  const saved = await read();
  return saved?.session && Date.now() - saved.savedAt < MAX_AGE_MS ? (saved.session as T) : null;
}

/** Restore the last copy for this account, then keep it up to date. Call once the user is known. */
export async function startOfflineCache(session: { id: string }): Promise<void> {
  const userId = session.id;
  currentUser = userId;
  currentSession = session;
  const saved = await read();
  if (saved && saved.userId === userId && Date.now() - saved.savedAt < MAX_AGE_MS) {
    for (const e of saved.entries) {
      // Never overwrite something fetched in this launch.
      if (queryClient.getQueryState(e.key)?.status === 'success') continue;
      // Marked old (updatedAt from the snapshot) so screens refetch when online.
      queryClient.setQueryData(e.key, e.data, { updatedAt: Math.min(e.updatedAt, Date.now() - 60_000) });
    }
  } else if (saved && saved.userId !== userId) {
    await write(null);
  }
  unsubscribe?.();
  unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && event.action.type === 'error') {
      if (event.action.error instanceof ApiError && event.action.error.isNetwork) useConnectivity.getState().setOffline(true);
      return;
    }
    if (event.type === 'updated' && event.action.type === 'success') useConnectivity.getState().setOffline(false);
    if (event.type === 'updated' || event.type === 'removed') schedule();
  });
}

/** Sign-out: forget the copy on disk. */
export async function stopOfflineCache(): Promise<void> {
  currentUser = null;
  unsubscribe?.();
  unsubscribe = null;
  if (timer) clearTimeout(timer);
  await write(null);
}
