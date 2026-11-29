import type { Tx } from '../../common/prisma.service.js';

/** How much of a saved route a session has to cover to count for its best time. */
export const ROUTE_COMPLETE_SHARE = 0.9;
/** Saved routes kept per athlete. */
export const SAVED_ROUTE_LIMIT = 100;

/**
 * Marks a session as an attempt at one of the athlete's saved routes. A route
 * that is not theirs (or was deleted since the watch was loaded) is ignored:
 * losing the link must never lose the session.
 */
export async function linkSavedRoute(tx: Tx, userId: string, activityId: string, savedRouteId: string): Promise<boolean> {
  const route = await tx.savedRoute.findFirst({ where: { id: savedRouteId, userId }, select: { id: true } });
  if (!route) return false;
  await tx.activity.updateMany({ where: { id: activityId, userId, savedRouteId: null }, data: { savedRouteId } });
  return true;
}

export type AttemptRow = { id: string; startedAt: Date; durationSec: number; metrics: unknown };

/** Distance of a session in metres, from its metrics. */
export function attemptDistanceM(metrics: unknown): number | null {
  const km = (metrics as { distanceKm?: unknown } | null)?.distanceKm;
  return typeof km === 'number' && Number.isFinite(km) ? km * 1000 : null;
}

/**
 * Attempts, best time and last attempt of a route. Only sessions that covered
 * most of it count for the best time, so turning back halfway is not a record.
 */
export function routeStats(distanceM: number, attempts: readonly AttemptRow[]) {
  let best: AttemptRow | null = null;
  for (const a of attempts) {
    const d = attemptDistanceM(a.metrics);
    if (d == null || d < distanceM * ROUTE_COMPLETE_SHARE || a.durationSec <= 0) continue;
    if (!best || a.durationSec < best.durationSec) best = a;
  }
  const last = attempts.reduce<AttemptRow | null>((m, a) => (!m || a.startedAt > m.startedAt ? a : m), null);
  return {
    attempts: attempts.length,
    bestSec: best?.durationSec ?? null,
    bestActivityId: best?.id ?? null,
    lastAt: last?.startedAt.toISOString() ?? null,
  };
}
