import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

import { WATCH_SPORTS, type WatchSportKey } from './sports';

export { isWatchSport, WATCH_SPORTS, type WatchSportKey } from './sports';

export interface WatchAvailability {
  /** iOS 17+ with HealthKit: mirroring is possible at all. */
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
}

export interface WatchEnded {
  typeKey: string;
  /** HealthKit workout UUID; absent when the watch could not save it. */
  workoutId?: string;
  saved: boolean;
  startedAt: number;
  durationSec: number;
  distanceM: number;
  averageHeartRate?: number;
  energyKcal: number;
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
  start(activityType: number, outdoor: boolean): Promise<void>;
  pause(): void;
  resume(): void;
  end(): void;
  addListener(name: 'onWatchEvent', listener: (event: WatchEvent) => void): EventSubscription;
};

const Native = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeWatch>('AscensisWatch') : null;

const NONE: WatchAvailability = { supported: false, paired: false, installed: false };

export const watch = {
  /** Not in this build (Expo Go, Android, web) when false. */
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
  async start(typeKey: WatchSportKey, outdoor: boolean): Promise<void> {
    if (!Native) throw new Error('Apple Watch is not available in this build.');
    await Native.start(WATCH_SPORTS[typeKey].raw, outdoor);
  },
  pause: () => Native?.pause(),
  resume: () => Native?.resume(),
  end: () => Native?.end(),
  subscribe(listener: (event: WatchEvent) => void): () => void {
    const sub = Native?.addListener('onWatchEvent', listener);
    return () => sub?.remove();
  },
};
