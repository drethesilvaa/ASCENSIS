import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

import { WATCH_SPORTS, type WatchSportKey } from './sports';

export { isWatchSport, startsOutdoors, WATCH_SPORTS, type WatchSportKey } from './sports';

export interface WatchAvailability {
  /** iOS 17+ with HealthKit (mirroring), or Android with Google Play services (Wear OS Data Layer). */
  supported: boolean;
  paired: boolean;
  /** The Ascensis watch app is on the paired watch. */
  installed: boolean;
}

export type WatchState = 'prepared' | 'running' | 'paused' | 'stopping' | 'ended' | 'disconnected' | 'idle';

export interface WatchMetrics {
  typeKey: string;
  state: 'running' | 'paused';
  /** Epoch ms. */
  startedAt: number;
  elapsedSec: number;
  heartRate: number;
  distanceM: number;
  energyKcal: number;
  tracksDistance: boolean;
  /**
   * The route so far as an encoded polyline (engine `decodePolyline`), thinned for drawing.
   * Sent at most every 5 s when it changed, so most metrics come without it: keep the last one.
   */
  route?: string;
}

export interface WatchEnded {
  typeKey: string;
  /** HealthKit workout UUID or Health Connect record id; absent when the workout could not be saved. */
  workoutId?: string;
  saved: boolean;
  /** Saved route the athlete followed. */
  routeId?: string;
  startedAt: number;
  durationSec: number;
  distanceM: number;
  averageHeartRate?: number;
  energyKcal: number;
}

/** A saved route as the watch app reads it. */
export interface WatchRoute {
  id: string;
  name: string;
  typeKey: string;
  /** Google encoded polyline. */
  polyline: string;
  distanceM: number;
  elevationGainM: number | null;
  bestSec: number | null;
  attempts: number;
}

export type WatchEvent =
  | ({ event: 'metrics' } & WatchMetrics)
  | ({ event: 'ended' } & WatchEnded)
  | { event: 'state'; state: WatchState; startedAt?: number }
  | { event: 'error'; message: string }
  | ({ event: 'availability' } & WatchAvailability);

type NativeWatch = {
  availability(): WatchAvailability;
  current(): (Partial<WatchMetrics> & { event: string; state?: string }) | null;
  /** iOS takes the HealthKit type number, Android the Ascensis type key; both take an optional saved route to follow. */
  start(activity: number | string, outdoor: boolean, routeId?: string | null): Promise<void>;
  /** Saved routes for the watch (WatchConnectivity file on iOS, a Data Layer item on Android). */
  syncRoutes(json: string): void;
  /** The athlete's recent sports, newest first, for the watch to list first. */
  syncRecentSports?(keys: string[]): void;
  pause(): void;
  resume(): void;
  end(): void;
  /** Android only: Apple Watch reads the date of birth from Health itself. */
  setMaxHeartRate?(bpm: number): void;
  addListener(name: 'onWatchEvent', listener: (event: WatchEvent) => void): EventSubscription;
};

const Native = Platform.OS === 'ios' || Platform.OS === 'android' ? requireOptionalNativeModule<NativeWatch>('AscensisWatch') : null;

/**
 * Health Connect records the phone writes when a Wear OS workout ends. The
 * watch cannot write to Health Connect itself, so the phone saves it there and
 * the regular Health Connect sync imports it.
 */
export const WEAR_WRITE_RECORDS = ['ExerciseSession', 'HeartRate', 'Distance', 'ActiveCaloriesBurned'] as const;

/** Asks for Health Connect write access for Wear OS workouts. Never throws; false when not granted. */
export async function requestWearWriteAccess(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const hc = require('react-native-health-connect') as typeof import('react-native-health-connect');
    await hc.initialize();
    const base = WEAR_WRITE_RECORDS.map((recordType) => ({ accessType: 'write' as const, recordType }));
    // Writing the GPS route needs its own permission; builds that reject it still get the rest.
    const granted = await hc
      .requestPermission([...base, { accessType: 'write' as const, recordType: 'ExerciseRoute' as const }])
      .catch(() => hc.requestPermission(base));
    return granted.some((p) => p.accessType === 'write' && p.recordType === 'ExerciseSession');
  } catch {
    return false;
  }
}

const NONE: WatchAvailability = { supported: false, paired: false, installed: false };

export const watch = {
  /** Not in this build (Expo Go, web) when false. */
  inBuild: !!Native,
  availability(): WatchAvailability {
    try {
      return Native?.availability() ?? NONE;
    } catch {
      return NONE;
    }
  },
  current() {
    return Native?.current() ?? null;
  },
  /** `routeId`: a saved route the watch guides the athlete along. */
  async start(typeKey: WatchSportKey, outdoor: boolean, routeId: string | null = null): Promise<void> {
    if (!Native) throw new Error('The watch is not available in this build.');
    if (Platform.OS === 'android') {
      // Asked here, while the athlete is looking, so the finished workout can be saved; it still records without it.
      await requestWearWriteAccess();
      await Native.start(typeKey, outdoor, routeId);
      return;
    }
    await Native.start(WATCH_SPORTS[typeKey].raw, outdoor, routeId);
  },
  /** Hands the saved routes to the watch app (sent in the background, newest list wins). */
  syncRoutes(routes: WatchRoute[]): void {
    try {
      Native?.syncRoutes(JSON.stringify({ version: 1, routes }));
    } catch {
      // A watch that cannot take them now gets them with the next list.
    }
  },
  /** Orders the watch's sport ring: these first (newest first), then the rest. Newest list wins. */
  syncRecentSports(keys: string[]): void {
    try {
      Native?.syncRecentSports?.(keys);
    } catch {
      // The watch keeps its last list, and its own starts, until the next one.
    }
  },
  pause: () => Native?.pause(),
  resume: () => Native?.resume(),
  end: () => Native?.end(),
  /** Heart-rate zones on Wear OS: 220 − age from the athlete's profile (the watch falls back to 190). */
  setMaxHeartRate(birthYear: number | null | undefined): void {
    const age = birthYear ? new Date().getFullYear() - birthYear : 0;
    if (age >= 12 && age <= 100) Native?.setMaxHeartRate?.(220 - age);
  },
  subscribe(listener: (event: WatchEvent) => void): () => void {
    const sub = Native?.addListener('onWatchEvent', listener);
    return () => sub?.remove();
  },
};
