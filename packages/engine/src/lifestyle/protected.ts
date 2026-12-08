/**
 * Protected days: calendar days on which resting is intentional, so the
 * evaluators treat them as planned rest instead of a missed day.
 *
 * Generic on purpose. Only the cycle feeds it today; pause, illness or
 * recovery days can join the union later without touching the evaluators.
 *
 * Privacy: the source never leaves the engine. Every result computed with
 * protected days looks exactly like one computed from ordinary rest days.
 */
export type ProtectedDateSource = 'cycle';

/** Protected calendar days (`YYYY-MM-DD`) and why they are protected. */
export type ProtectedDates = ReadonlyMap<string, ProtectedDateSource>;

/** Protected days in [start, end] that are not in `activeDates`. */
export function protectedRestDays(protectedDates: ProtectedDates | undefined, start: string, end: string, activeDates: ReadonlySet<string>): number {
  if (!protectedDates?.size) return 0;
  let n = 0;
  for (const date of protectedDates.keys()) if (date >= start && date <= end && !activeDates.has(date)) n++;
  return n;
}
