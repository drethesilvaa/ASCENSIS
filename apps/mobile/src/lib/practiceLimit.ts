import { queryClient } from '@/api/query';
import type { GamesOverview } from '@/api/types';
import { showProLimit } from '@/lib/proLimit';

/**
 * Free accounts play a few practice games a day (the daily is always free). Practice is played on
 * the device and uploaded later, so the app checks before a game starts: a game over the limit would
 * be refused when it reaches the server. Counts what the server reported plus games sent since.
 */
export function practiceLeft(): number | null {
  const practice = queryClient.getQueryData<GamesOverview>(['games'])?.practice;
  if (!practice || practice.limit === null) return null;
  return Math.max(0, practice.limit - practice.today);
}

/** Runs `start` when another practice game fits today; otherwise offers Pro and doesn't start. */
export function startPractice(start: () => void): void {
  const left = practiceLeft();
  if (left === 0) {
    const limit = queryClient.getQueryData<GamesOverview>(['games'])?.practice?.limit ?? 0;
    showProLimit('practiceGamesPerDay', limit);
    return;
  }
  start();
}

/** A practice game was sent (or queued offline): count it until the next overview arrives. */
export function notePracticePlayed(): void {
  queryClient.setQueryData<GamesOverview>(['games'], (data) =>
    data?.practice && data.practice.limit !== null ? { ...data, practice: { ...data.practice, today: data.practice.today + 1 } } : data);
}
