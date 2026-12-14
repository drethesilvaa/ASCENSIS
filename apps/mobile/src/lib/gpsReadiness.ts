import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

/**
 * GPS state before a distance session starts, so the first kilometre is not drawn from a cold fix.
 * - `ask`: location access not granted yet; it is asked when the session starts.
 * - `denied` / `off`: no GPS for this session until the athlete changes it in Settings.
 * - `searching`: listening, no fix good enough yet.
 * - `ready`: a fix within READY_ACCURACY_M.
 */
export type GpsReadiness =
  | { state: 'idle' | 'ask' | 'denied' | 'off' | 'searching' }
  | { state: 'ready'; accuracyM: number };

/** Horizontal accuracy good enough to start on, in metres. */
export const READY_ACCURACY_M = 20;
const IDLE: GpsReadiness = { state: 'idle' };
/** A warm-up fix younger than this may seed the session, so its first metres are not lost. */
const WARM_FIX_MAX_AGE_MS = 10_000;

export type WarmFix = { latitude: number; longitude: number; accuracy: number | null; altitude: number | null; time: number };
let warmFix: WarmFix | null = null;

/**
 * The last good warm-up fix, if it is recent and good enough (READY_ACCURACY_M), and forgets it.
 * The live session starts its track from it instead of waiting for the tracking task's first fix.
 */
export function takeWarmFix(now = Date.now()): WarmFix | null {
  const fix = warmFix;
  warmFix = null;
  if (!fix || now - fix.time > WARM_FIX_MAX_AGE_MS || fix.accuracy == null || fix.accuracy < 0 || fix.accuracy > READY_ACCURACY_M) return null;
  return fix;
}

export function readinessFromAccuracy(accuracy: number | null | undefined): GpsReadiness {
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy > READY_ACCURACY_M) return { state: 'searching' };
  return { state: 'ready', accuracyM: Math.max(1, Math.round(accuracy)) };
}

/**
 * Listens for fixes while `active`, without asking for permission (the start button does that).
 * The subscription stops as soon as the session starts or the screen closes, so it costs no battery after.
 */
export function useGpsReadiness(active: boolean): GpsReadiness {
  const [readiness, setReadiness] = useState<GpsReadiness>({ state: 'idle' });
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (cancelled) return;
        if (!permission.granted) {
          setReadiness({ state: permission.canAskAgain ? 'ask' : 'denied' });
          return;
        }
        if (!(await Location.hasServicesEnabledAsync())) {
          if (!cancelled) setReadiness({ state: 'off' });
          return;
        }
        setReadiness({ state: 'searching' });
        const next = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 0 },
          (fix) => {
            warmFix = { latitude: fix.coords.latitude, longitude: fix.coords.longitude, accuracy: fix.coords.accuracy, altitude: fix.coords.altitude, time: fix.timestamp };
            setReadiness(readinessFromAccuracy(fix.coords.accuracy));
          },
        );
        if (cancelled) next.remove();
        else subscription = next;
      } catch {
        if (!cancelled) setReadiness({ state: 'off' });
      }
    })();
    return () => {
      cancelled = true;
      subscription?.remove();
      setReadiness({ state: 'idle' });
    };
  }, [active]);
  return active ? readiness : IDLE;
}
