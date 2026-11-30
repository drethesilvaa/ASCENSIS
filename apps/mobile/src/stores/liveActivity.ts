import { File, Paths } from 'expo-file-system';
import { elevationGainFromSamples, isUsableFix, routeFromSamples, splitsFromSamples, stepDistanceM, thinSamples, type StrengthSet } from '@ascensis/engine';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import type { WatchEnded, WatchMetrics } from '../../modules/ascensis-watch';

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
  /** Recording stretch between pauses; bumped on every resume so a pause is never bridged. */
  segment: number;
  /** Live GPS distance in metres, kept as samples arrive so it survives thinning. */
  distanceM: number;
  /** Last fix that counted toward the distance. */
  lastFix: TimedRouteSample | null;
  /** A finished GPS session (run, walk or ride) waiting for the log form to be submitted. */
  pendingRun: PendingRun | null;
  /**
   * Where the session is recorded. A `watch` session runs on Apple Watch: the phone
   * only mirrors it, and the watch saves it to Health when it ends.
   */
  device: 'phone' | 'watch';
  /** Saved route this session follows, if the athlete picked one. */
  savedRouteId?: string | null;
  /** Optional target set before the start: a distance or a duration. */
  target?: LiveTarget | null;
  /** Rounds counted live (WOD and other round-based sessions), carried to the log form. */
  rounds?: number;
}

/** A target picked on the start screen; the live screen shows the progress toward it. */
export type LiveTarget = { kind: 'distance'; km: number } | { kind: 'time'; minutes: number };

export interface TimedRouteSample {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  altitude?: number | null;
  time: number;
  segment?: number;
}

export interface PendingRun {
  /** startedAt of the live session it came from; the log form only uses a pending run for that session. */
  sessionStartedAt: number;
  route: string | null;
  distanceKm: number | null;
  splitsSecPerKm: number[] | null;
  elevationGainM: number | null;
  savedRouteId?: string | null;
}

const KEY = 'ascensis.live-session';
const file = () => new File(Paths.document, 'ascensis-live-session.json');
/** Sports whose distance and route the phone records itself with GPS (on a watch, the watch does). */
export const PHONE_GPS_TYPES: readonly string[] = ['running', 'walking', 'cycling', 'wheelchair_racing', 'handcycling'];
/** GPS sports read as speed (km/h, mph) rather than pace. */
export const SPEED_TYPES: readonly string[] = ['cycling', 'handcycling'];
export const tracksPhoneGps = (typeKey: string): boolean => PHONE_GPS_TYPES.includes(typeKey);

const EMPTY: LiveSession = { startedAt: null, typeKey: 'strength_training', sets: [], rounds: 0, pausedAt: null, pausedMs: 0, routeSamples: [], segment: 0, distanceM: 0, lastFix: null, pendingRun: null, device: 'phone' };
/** Track points kept in memory; past this the track is thinned (the distance is kept separately). */
const MAX_ROUTE_SAMPLES = 6_000;
/** GPS samples are written to disk at most this often; any other change is written at once. */
const SAMPLE_WRITE_INTERVAL_MS = 15_000;
const RESET_TRACK = { routeSamples: [], segment: 0, distanceM: 0, lastFix: null } satisfies Partial<LiveSession>;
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
  /** `savedRouteId`: a saved route the session follows. */
  begin: (savedRouteId?: string | null, target?: LiveTarget | null) => void;
  pause: () => void;
  resume: () => void;
  setSets: (sets: StrengthSet[]) => void;
  setRounds: (rounds: number) => void;
  addRouteSample: (sample: TimedRouteSample) => void;
  finishRun: () => PendingRun | null;
  clearPendingRun: () => void;
  clear: () => void;
  /** Latest live numbers from the watch (not persisted: the watch re-sends them). */
  watchMetrics: WatchMetrics | null;
  /** When the watch last sent anything (not persisted): a long silence means the link dropped. */
  watchSeenAt: number | null;
  /** The watch's live route (encoded polyline), kept between the metrics that carry it. */
  watchLiveRoute: string | null;
  /** Ending was asked for and the watch is saving the workout. */
  watchEnding: boolean;
  /** The last workout the watch finished, until the athlete dismisses it. */
  watchResult: WatchEnded | null;
  /** Bringing the finished watch workout into Ascensis through Apple Health. */
  watchImport: 'waiting' | 'imported' | 'not_connected' | 'not_found' | 'failed' | null;
  /** Begin a session that the watch records. */
  beginOnWatch: (typeKey: string, target?: LiveTarget | null) => void;
  /** Mirror the watch's clock and numbers; adopts a session started on the watch. */
  applyWatchMetrics: (metrics: WatchMetrics) => void;
  setWatchPaused: (paused: boolean) => void;
  setWatchEnding: (ending: boolean) => void;
  watchEnded: (result: WatchEnded) => void;
  dismissWatchResult: () => void;
}

const snapshot = (s: LiveSession): LiveSession => ({
  startedAt: s.startedAt, typeKey: s.typeKey, sets: s.sets, pausedAt: s.pausedAt, pausedMs: s.pausedMs,
  routeSamples: s.routeSamples, segment: s.segment, distanceM: s.distanceM, lastFix: s.lastFix, pendingRun: s.pendingRun, device: s.device, savedRouteId: s.savedRouteId ?? null, target: s.target ?? null, rounds: s.rounds ?? 0,
});
let sampleWriteTimer: ReturnType<typeof setTimeout> | null = null;

export const useLiveActivity = create<LiveActivityState>((set, get) => {
  const flush = () => {
    if (sampleWriteTimer) clearTimeout(sampleWriteTimer);
    sampleWriteTimer = null;
    void write(snapshot(get()));
  };
  const change = (patch: Partial<LiveSession>) => {
    set(patch);
    flush();
  };
  // A GPS fix arrives about every second; rewriting the whole track each time would be wasteful,
  // so samples are batched. Losing up to SAMPLE_WRITE_INTERVAL_MS of track on a hard kill is acceptable.
  const changeSamples = (patch: Partial<LiveSession>) => {
    set(patch);
    sampleWriteTimer ??= setTimeout(flush, SAMPLE_WRITE_INTERVAL_MS);
  };
  // Going to the background is when the OS may kill the app: write what is pending now.
  AppState.addEventListener('change', (state) => {
    if (state !== 'active' && sampleWriteTimer) flush();
  });
  return {
    ...EMPTY,
    hydrated: false,
    chooseType: (typeKey) => change({ typeKey }),
    begin: (savedRouteId = null, target = null) => change({ startedAt: Date.now(), sets: [], rounds: 0, pausedAt: null, pausedMs: 0, ...RESET_TRACK, pendingRun: null, device: 'phone', savedRouteId, target }),
    pause: () => {
      if (get().startedAt && !get().pausedAt) change({ pausedAt: Date.now() });
    },
    resume: () => {
      const { pausedAt, pausedMs } = get();
      if (pausedAt) change({ pausedAt: null, pausedMs: pausedMs + (Date.now() - pausedAt), segment: get().segment + 1 });
    },
    setSets: (sets) => change({ sets }),
    setRounds: (rounds) => change({ rounds: Math.max(0, Math.round(rounds)) }),
    addRouteSample: (sample) => {
      const current = get();
      if (!current.hydrated) {
        samplesBeforeHydration.push(sample);
        return;
      }
      if (!current.startedAt || current.pausedAt || !tracksPhoneGps(current.typeKey)) return;
      const previous = current.routeSamples.at(-1);
      // Ignore duplicate callbacks and obviously invalid coordinates. The engine performs the
      // stricter accuracy filtering when the route is encoded for upload.
      if (!Number.isFinite(sample.latitude) || !Number.isFinite(sample.longitude) || (previous && sample.time <= previous.time)) return;
      const fix = { ...sample, segment: current.segment };
      const usable = isUsableFix(fix);
      const appended = [...current.routeSamples, fix];
      changeSamples({
        routeSamples: appended.length > MAX_ROUTE_SAMPLES ? thinSamples(appended) : appended,
        distanceM: current.distanceM + (usable ? stepDistanceM(current.lastFix, fix) : 0),
        lastFix: usable ? fix : current.lastFix,
      });
    },
    finishRun: () => {
      const state = get();
      if (!state.startedAt) return null;
      const { routeSamples } = state;
      const km = state.distanceM / 1000;
      const distanceKm = km > 0 ? Math.round(km * 1000) / 1000 : null;
      const pendingRun: PendingRun = {
        sessionStartedAt: state.startedAt,
        route: routeFromSamples(routeSamples),
        distanceKm,
        splitsSecPerKm: splitsFromSamples(routeSamples, distanceKm, activeSeconds(state)),
        elevationGainM: elevationGainFromSamples(routeSamples) || null,
        savedRouteId: state.savedRouteId ?? null,
      };
      change({ startedAt: null, sets: [], rounds: 0, pausedAt: null, pausedMs: 0, ...RESET_TRACK, pendingRun, savedRouteId: null, target: null });
      return pendingRun;
    },
    clearPendingRun: () => change({ pendingRun: null }),
    clear: () => {
      set({ watchMetrics: null, watchLiveRoute: null, watchEnding: false });
      change({ startedAt: null, sets: [], rounds: 0, pausedAt: null, pausedMs: 0, ...RESET_TRACK, pendingRun: null, device: 'phone', savedRouteId: null, target: null });
    },
    watchMetrics: null,
    watchSeenAt: null,
    watchLiveRoute: null,
    watchEnding: false,
    watchResult: null,
    watchImport: null,
    beginOnWatch: (typeKey, target = null) => {
      set({ watchMetrics: null, watchLiveRoute: null, watchEnding: false, watchResult: null, watchImport: null });
      change({ startedAt: Date.now(), typeKey, sets: [], rounds: 0, pausedAt: null, pausedMs: 0, ...RESET_TRACK, pendingRun: null, device: 'watch', target });
    },
    applyWatchMetrics: (metrics) => {
      const current = get();
      // A phone-recorded session is never taken over by the watch.
      if (current.startedAt && current.device === 'phone') return;
      const now = Date.now();
      // Express the watch's active time in this store's terms: active = now − startedAt − paused.
      const pausedMs = Math.max(0, now - metrics.startedAt - metrics.elapsedSec * 1000);
      const timing = { startedAt: metrics.startedAt, typeKey: metrics.typeKey, device: 'watch' as const, pausedMs, pausedAt: metrics.state === 'paused' ? now : null };
      // A new session starts without the previous one's route.
      const watchLiveRoute = metrics.route ?? (current.watchMetrics?.startedAt === metrics.startedAt ? current.watchLiveRoute : null);
      set({ watchMetrics: metrics, watchLiveRoute, watchSeenAt: now });
      // Write to disk only when the session is adopted or changes shape, not on every tick.
      if (current.startedAt !== metrics.startedAt || current.typeKey !== metrics.typeKey || (current.pausedAt !== null) !== (metrics.state === 'paused')) change({ ...timing, sets: [], rounds: 0, ...RESET_TRACK, pendingRun: null });
      else set(timing);
    },
    setWatchPaused: (paused) => {
      const current = get();
      if (current.device !== 'watch' || !current.startedAt) return;
      if (paused && !current.pausedAt) change({ pausedAt: Date.now() });
      if (!paused && current.pausedAt) change({ pausedAt: null, pausedMs: current.pausedMs + (Date.now() - current.pausedAt) });
    },
    setWatchEnding: (watchEnding) => set({ watchEnding }),
    watchEnded: (result) => {
      set({ watchMetrics: null, watchLiveRoute: null, watchEnding: false, watchResult: result });
      if (get().device === 'watch') change({ startedAt: null, sets: [], rounds: 0, pausedAt: null, pausedMs: 0, ...RESET_TRACK, pendingRun: null, device: 'phone' });
    },
    dismissWatchResult: () => set({ watchResult: null, watchImport: null }),
  };
});

// Restore a session that survived an app kill.
void read().then((saved) => {
  const current = useLiveActivity.getState();
  // A session begun in this launch before the read finished wins over the copy on disk.
  if (saved && current.startedAt === null) useLiveActivity.setState({
    ...EMPTY,
    ...saved,
    routeSamples: saved.routeSamples ?? [],
    segment: saved.segment ?? 0,
    distanceM: saved.distanceM ?? 0,
    lastFix: saved.lastFix ?? null,
    device: saved.device ?? 'phone',
    // A pending run saved before pending runs named their session cannot be matched safely.
    pendingRun: saved.pendingRun?.sessionStartedAt ? saved.pendingRun : null,
    hydrated: true,
  });
  else useLiveActivity.setState({ hydrated: true });
  const buffered = samplesBeforeHydration.splice(0);
  for (const sample of buffered) useLiveActivity.getState().addRouteSample(sample);
});
