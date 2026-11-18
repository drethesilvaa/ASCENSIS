import { isPaused, type PauseInterval } from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';

/** Event type recording a finished pause: payload `{ from, to, reason }`. */
export const PAUSE_ENDED = 'pause_ended';

/**
 * Every pause period of an athlete (A10): finished ones from the event log,
 * plus the current one from `User` (H4). A pause whose `pauseUntil` has passed
 * counts up to that date.
 */
export async function pausesFor(tx: Tx, userId: string, now: Date): Promise<{ paused: boolean; intervals: PauseInterval[] }> {
  const [user, ended] = await Promise.all([
    tx.user.findUniqueOrThrow({ where: { id: userId }, select: { pausedAt: true, pauseUntil: true } }),
    tx.progressionEvent.findMany({ where: { userId, type: PAUSE_ENDED }, select: { payload: true } }),
  ]);
  const intervals: PauseInterval[] = ended.map((e) => e.payload as unknown as PauseInterval).filter((p) => p?.from && p.to);
  if (user.pausedAt) {
    const until = user.pauseUntil && user.pauseUntil.getTime() < now.getTime() ? user.pauseUntil.toISOString() : null;
    intervals.push({ from: user.pausedAt.toISOString(), to: until });
  }
  return { paused: isPaused(user, now), intervals };
}
