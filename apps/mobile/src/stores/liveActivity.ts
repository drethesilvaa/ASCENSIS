import { File, Paths } from 'expo-file-system';
import type { StrengthSet } from '@ascensis/engine';
import { Platform } from 'react-native';
import { create } from 'zustand';

/**
 * The live session. Changing screens must never interrupt it, and neither may
 * the system killing the app: every change is written to disk and read back on
 * the next launch, so a session started before a crash can be resumed or finished.
 *
 * Time is kept as wall-clock instants so nothing depends on a timer running in
 * the background: active time = now − startedAt − total paused time.
 */
export interface LiveSession {
  startedAt: number | null;
  typeKey: string;
  sets: StrengthSet[];
  /** Set while paused. */
  pausedAt: number | null;
  /** Paused time already completed, in milliseconds. */
  pausedMs: number;
}

const KEY = 'ascensis.live-session';
const file = () => new File(Paths.document, 'ascensis-live-session.json');
const EMPTY: LiveSession = { startedAt: null, typeKey: 'strength_training', sets: [], pausedAt: null, pausedMs: 0 };

async function read(): Promise<LiveSession | null> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(KEY);
      return raw ? (JSON.parse(raw) as LiveSession) : null;
    }
    const f = file();
    return f.exists ? (JSON.parse(await f.text()) as LiveSession) : null;
  } catch {
    return null;
  }
}

async function write(session: LiveSession): Promise<void> {
  try {
    const json = JSON.stringify(session);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(KEY, json);
      return;
    }
    const f = file();
    if (!f.exists) f.create();
    await f.write(json);
  } catch {
    // Losing the copy on disk only matters if the app is also killed; the session itself continues.
  }
}

/** Active (unpaused) seconds of a session at `now`. */
export function activeSeconds(s: Pick<LiveSession, 'startedAt' | 'pausedAt' | 'pausedMs'>, now = Date.now()): number {
  if (!s.startedAt) return 0;
  const pausedNow = s.pausedAt ? now - s.pausedAt : 0;
  return Math.max(0, Math.floor((now - s.startedAt - s.pausedMs - pausedNow) / 1000));
}

/** A session older than this when the app reopens is offered for finishing, not silently resumed. */
export const STALE_SESSION_MS = 6 * 3600_000;

interface LiveActivityState extends LiveSession {
  /** True once the copy on disk has been read. */
  hydrated: boolean;
  chooseType: (typeKey: string) => void;
  begin: () => void;
  pause: () => void;
  resume: () => void;
  setSets: (sets: StrengthSet[]) => void;
  clear: () => void;
}

const snapshot = (s: LiveSession): LiveSession => ({ startedAt: s.startedAt, typeKey: s.typeKey, sets: s.sets, pausedAt: s.pausedAt, pausedMs: s.pausedMs });

export const useLiveActivity = create<LiveActivityState>((set, get) => {
  const change = (patch: Partial<LiveSession>) => {
    set(patch);
    void write(snapshot(get()));
  };
  return {
    ...EMPTY,
    hydrated: false,
    chooseType: (typeKey) => change({ typeKey }),
    begin: () => change({ startedAt: Date.now(), sets: [], pausedAt: null, pausedMs: 0 }),
    pause: () => {
      if (get().startedAt && !get().pausedAt) change({ pausedAt: Date.now() });
    },
    resume: () => {
      const { pausedAt, pausedMs } = get();
      if (pausedAt) change({ pausedAt: null, pausedMs: pausedMs + (Date.now() - pausedAt) });
    },
    setSets: (sets) => change({ sets }),
    clear: () => change({ startedAt: null, sets: [], pausedAt: null, pausedMs: 0 }),
  };
});

// Restore a session that survived an app kill.
void read().then((saved) => {
  const current = useLiveActivity.getState();
  // A session begun in this launch before the read finished wins over the copy on disk.
  if (saved && current.startedAt === null) useLiveActivity.setState({ ...EMPTY, ...saved, hydrated: true });
  else useLiveActivity.setState({ hydrated: true });
});
