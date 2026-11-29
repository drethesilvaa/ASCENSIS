/**
 * Live sessions that start with a 3 · 2 · 1 countdown.
 *
 * Only where the first seconds count: pace, splits and times are measured from
 * the start (runs, rides, swims, rows, races on wheels) or the clock is the
 * workout (HIIT intervals, WODs for time). Sessions logged by sets (strength),
 * at an easy pace (walks, hikes, yoga, mobility) or timed by someone else
 * (matches, combat rounds, classes) start straight away.
 */
export const COUNTDOWN_ACTIVITY_TYPES: readonly string[] = [
  'running', 'cycling', 'swimming', 'rowing', 'wheelchair_racing', 'handcycling', 'para_swimming', 'hiit', 'wod',
];

/** Seconds counted down before the clock starts. */
export const START_COUNTDOWN_SEC = 3;

export const hasStartCountdown = (typeKey: string): boolean => COUNTDOWN_ACTIVITY_TYPES.includes(typeKey);
