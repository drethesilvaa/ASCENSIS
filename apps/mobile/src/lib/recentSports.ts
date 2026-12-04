import { ACTIVITY_TYPES } from '@ascensis/engine';

/**
 * The sports an athlete practised most recently, newest first, from their log
 * (sessions recorded here, on a watch, or imported from Health, Garmin or Strava).
 * The start screen lists these first, and the watches order their sport ring by it.
 */
export function recentSportKeys(items: readonly { typeKey: string }[], allowed: (typeKey: string) => boolean, limit = 12): string[] {
  const keys: string[] = [];
  for (const { typeKey } of items) {
    if (keys.length >= limit) break;
    if (allowed(typeKey) && !keys.includes(typeKey)) keys.push(typeKey);
  }
  return keys;
}

/** Recent sports first, then the defaults not already listed, up to `size`. */
export function recentFirst(recent: readonly string[], defaults: readonly string[], size: number): string[] {
  const out = [...recent.slice(0, size)];
  for (const key of defaults) {
    if (out.length >= size) break;
    if (!out.includes(key)) out.push(key);
  }
  return out;
}

/** The newest session of a sport in the log (items come newest first), for the start screen's "last time" line. */
export function lastSessionOf<T extends { typeKey: string }>(items: readonly T[], typeKey: string): T | undefined {
  return items.find((item) => item.typeKey === typeKey);
}

/** What an empty route choice is called: a run is free, a ride is free, anything else simply has no route. */
export function noRouteLabel(typeKey: string): string {
  if (typeKey === 'running') return 'Free run';
  if (typeKey === 'cycling' || typeKey === 'handcycling') return 'Free ride';
  return 'No route';
}

/** The types a live session can record: anything timed or made of sets, apart from sleep. */
export const TIMED_TYPES = ACTIVITY_TYPES.filter((t) => t.key !== 'sleep' && (t.requiresDuration || t.fields.includes('sets')));
export const isTimedType = (typeKey: string): boolean => TIMED_TYPES.some((t) => t.key === typeKey);
