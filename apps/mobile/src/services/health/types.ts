import { ACTIVITY_TYPES, type ActivityMetrics } from '@ascensis/engine';

export type HealthProviderKey = 'apple_health' | 'health_connect';

export interface HealthWorkout {
  /** Record id in the health platform: makes re-syncing idempotent. */
  externalId: string;
  typeKey: string;
  startedAt: string;
  durationSec: number;
  utcOffsetMinutes?: number;
  metrics: ActivityMetrics;
  sourceApp?: string;
  sourceDevice?: string;
  /** GPS route as a Google encoded polyline (outdoor sessions only). */
  route?: string;
  /** Saved route the athlete followed (workouts recorded by the Ascensis watch app). */
  savedRouteId?: string;
  /** Recorded by the Ascensis watch app: the athlete started it in Ascensis, so it is never held for review. */
  recordedInAscensis?: boolean;
}

export interface HealthSample {
  externalId: string;
  kind: 'resting_hr' | 'hrv_rmssd';
  value: number;
  measuredAt: string;
  sourceApp?: string;
}

export interface HealthReadResult {
  workouts: HealthWorkout[];
  samples: HealthSample[];
}

/** What the health platform currently holds, for the "Check connection" button. Stays on the device. */
export interface HealthCheck {
  exerciseAllowed: boolean;
  /** Exercise sessions in the last 30 days. */
  workouts: number;
  /** Names of the apps that wrote them. */
  sources: string[];
  /** Start of the most recent one. */
  newest?: string;
}

export interface HealthAvailability {
  available: boolean;
  /** Shown to the athlete when the integration cannot be used. */
  reason?: string;
}

/**
 * A device health platform. Each platform file implements this against the
 * real native module; nothing is simulated. When the native module is not
 * part of the running build (Expo Go, web), `availability()` says so.
 */
export interface HealthProvider {
  key: HealthProviderKey | null;
  name: string;
  /** What Ascensis reads, in the athlete's words. */
  reads: string[];
  availability(): Promise<HealthAvailability>;
  /** Ask the athlete for read access. Resolves with the data types requested. */
  requestPermissions(): Promise<{ granted: boolean; scopes: string[] }>;
  /**
   * Whether a data type was added since the athlete last answered the
   * permission screen (Apple Health asks per type, e.g. steps added in an
   * update). Only defined where the platform can tell.
   */
  hasUnaskedTypes?(): Promise<boolean>;
  /** Read everything since `since`. Only ever reads, Ascensis writes nothing back. */
  read(since: Date): Promise<HealthReadResult>;
  /** Open the platform's own permission screen, where access can be changed or revoked. */
  openSettings?(): void;
  /**
   * Whether GPS routes may be read. `unknown` on Apple Health, which never
   * tells an app whether read access was granted.
   */
  routeAccess?(): Promise<'granted' | 'denied' | 'unknown'>;
  /**
   * Whether exercise heart rate may be read, and whether the watch app may write it
   * (Android only; Apple Health hides both, so it leaves this out).
   */
  heartRateAccess?(): Promise<{ read: boolean; write: boolean } | null>;
  /** Look at what is there without importing it (last 30 days of workouts). */
  check?(): Promise<HealthCheck>;
}

/** Platform workout-type name → Ascensis activity type key. */
export function typeKeyFor(platform: 'healthKit' | 'healthConnect', platformType: string): { typeKey: string; label?: string } {
  const field = platform === 'healthKit' ? 'healthKitTypes' : 'healthConnectTypes';
  const match = ACTIVITY_TYPES.find((t) => t.category !== 'lifestyle' && t[field]?.includes(platformType));
  if (match) return { typeKey: match.key };
  // Anything Ascensis has no dedicated type for is kept, labelled with its original name.
  return { typeKey: 'other_sport', label: platformType.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() };
}

export const NOT_IN_BUILD =
  'Health data access needs the Ascensis app itself (a development or store build). It is not available inside Expo Go or in the browser.';
