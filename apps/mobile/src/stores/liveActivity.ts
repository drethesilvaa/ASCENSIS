import { File, Paths } from 'expo-file-system';
import { haversineM, splitsFromSamples, routeFromSamples, type StrengthSet } from '@ascensis/engine';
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
  /** GPS samples collected by a live outdoor run. Kept locally until the log is saved. */
  routeSamples: TimedRouteSample[];
  /** A finished run waiting for the log form to be submitted. */
  pendingRun: PendingRun | null;
}

export interface TimedRouteSample {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  altitude?: number | null;
  time: number;
}

export interface PendingRun {
  route: string | null;
  distanceKm: number | null;
  splitsSecPerKm: number[] | null;
  elevationGainM: number | null;
}

const KEY = 'ascensis.live-session';
const file = () => new File(Paths.document, 'ascensis-live-session.json');
const EMPTY: LiveSession = { startedAt: null, typeKey: 'strength_training', sets: [], pausedAt: null, pausedMs: 0, routeSamples: [], pendingRun: null };
const samplesBeforeHydration: TimedRouteSample[] = [];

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
  addRouteSample: (sample: TimedRouteSample) => void;
  finishRun: () => PendingRun | null;
  clearPendingRun: () => void;
  clear: () => void;
}

const snapshot = (s: LiveSession): LiveSession => ({ startedAt: s.startedAt, typeKey: s.typeKey, sets: s.sets, pausedAt: s.pausedAt, pausedMs: s.pausedMs, routeSamples: s.routeSamples, pendingRun: s.pendingRun });

export const useLiveActivity = create<LiveActivityState>((set, get) => {
  const change = (patch: Partial<LiveSession>) => {
    set(patch);
    void write(snapshot(get()));
  };
  return {
    ...EMPTY,
    hydrated: false,
    chooseType: (typeKey) => change({ typeKey }),
    begin: () => change({ startedAt: Date.now(), sets: [], pausedAt: null, pausedMs: 0, routeSamples: [], pendingRun: null }),
    pause: () => {
      if (get().startedAt && !get().pausedAt) change({ pausedAt: Date.now() });
    },
    resume: () => {
      const { pausedAt, pausedMs } = get();
      if (pausedAt) change({ pausedAt: null, pausedMs: pausedMs + (Date.now() - pausedAt) });
    },
    setSets: (sets) => change({ sets }),
    addRouteSample: (sample) => {
      const current = get();
      if (!current.hydrated) {
        samplesBeforeHydration.push(sample);
        return;
      }
      if (!current.startedAt || current.pausedAt || current.typeKey !== 'running') return;
      const previous = current.routeSamples.at(-1);
      // Ignore duplicate callbacks and obviously invalid coordinates. The engine performs the
      // stricter accuracy filtering when the route is encoded for upload.
      if (!Number.isFinite(sample.latitude) || !Number.isFinite(sample.longitude) || (previous && sample.time <= previous.time)) return;
      const samples = [...current.routeSamples, sample].slice(-12_000);
      change({ routeSamples: samples });
    },
    finishRun: () => {
      const { routeSamples } = get();
      const route = routeFromSamples(routeSamples);
      const distanceKm = routeSamples.length > 1 ? routeSamples.slice(1).reduce((total, point, i) => total + haversineM(routeSamples[i]!, point), 0) / 1000 : null;
      const splitsSecPerKm = splitsFromSamples(routeSamples, distanceKm, activeSeconds(get()));
      const elevation = routeSamples.reduce((total, point, i) => {
        const previous = routeSamples[i - 1];
        if (i === 0 || point.altitude == null || previous?.altitude == null || (point.accuracy ?? 0) > 25 || (previous.accuracy ?? 0) > 25) return total;
        const gain = point.altitude - previous.altitude;
        return total + (gain > 1 ? gain : 0);
      }, 0);
      const pendingRun = { route, distanceKm: distanceKm && distanceKm > 0 ? Math.round(distanceKm * 1000) / 1000 : null, splitsSecPerKm, elevationGainM: elevation > 0 ? Math.round(elevation) : null };
      change({ startedAt: null, sets: [], pausedAt: null, pausedMs: 0, routeSamples: [], pendingRun });
      return pendingRun;
    },
    clearPendingRun: () => change({ pendingRun: null }),
    clear: () => change({ startedAt: null, sets: [], pausedAt: null, pausedMs: 0, routeSamples: [], pendingRun: null }),
  };
});

// Restore a session that survived an app kill.
void read().then((saved) => {
  const current = useLiveActivity.getState();
  // A session begun in this launch before the read finished wins over the copy on disk.
  if (saved && current.startedAt === null) useLiveActivity.setState({ ...EMPTY, ...saved, routeSamples: saved.routeSamples ?? [], pendingRun: saved.pendingRun ?? null, hydrated: true });
  else useLiveActivity.setState({ hydrated: true });
  const buffered = samplesBeforeHydration.splice(0);
  for (const sample of buffered) useLiveActivity.getState().addRouteSample(sample);
});
