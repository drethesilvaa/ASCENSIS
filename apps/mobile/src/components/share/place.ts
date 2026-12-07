import { decodePolyline } from '@ascensis/engine';
import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { placeOf, type Place } from './logic';

/** What a lookup found, and for which route. */
type Found = { route: string; place: Place | null; needsPermission: boolean };

/**
 * The town of a shared route, from the phone's own geocoder (Apple's or
 * Google's). Only one point is looked up: the middle of the route whose ends
 * are already trimmed.
 *
 * Android answers only to an app that holds the location permission, so there
 * the sheet offers to ask (`needsPermission`, `allow`) and never asks unprompted.
 * A failed or empty lookup just means no town sticker.
 */
export function usePlace(route: string | null | undefined, wanted: boolean) {
  const [found, setFound] = useState<Found | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!route || !wanted) return;
    let current = true;
    const done = (place: Place | null, needsPermission = false) => { if (current) setFound({ route, place, needsPermission }); };
    void (async () => {
      const points = decodePolyline(route);
      const middle = points?.[Math.floor(points.length / 2)];
      if (!middle || Platform.OS === 'web') return done(null);
      if (Platform.OS === 'android') {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) return done(null, permission.canAskAgain);
      }
      done(placeOf(await Location.reverseGeocodeAsync(middle)));
    })().catch(() => done(null));
    return () => { current = false; };
  }, [route, wanted, attempt]);

  const allow = useCallback(async () => {
    await Location.requestForegroundPermissionsAsync().catch(() => undefined);
    setAttempt((n) => n + 1);
  }, []);

  const mine = found && found.route === route ? found : null;
  return { place: mine?.place ?? null, needsPermission: mine?.needsPermission ?? false, allow };
}
