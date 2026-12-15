/**
 * Drops a navigation that repeats the previous one within a short window, so a fast double tap
 * opens a screen once instead of stacking it (and needing as many "back" taps to leave).
 * Pure: the caller passes the clock, which keeps it testable.
 */
export const NAV_WINDOW_MS = 700;

export type NavGuard = (key: string, now: number) => boolean;

/** Returns true when the call should go through, false when it is a repeat to drop. */
export function createNavGuard(windowMs: number = NAV_WINDOW_MS): NavGuard {
  let lastKey: string | null = null;
  let lastAt = -Infinity;
  return (key, now) => {
    if (key === lastKey && now - lastAt < windowMs) return false;
    lastKey = key;
    lastAt = now;
    return true;
  };
}

/** A stable key for a navigation call: method plus its href (string or object). */
export function navKey(method: string, args: unknown[]): string {
  try {
    return `${method}:${JSON.stringify(args[0] ?? null)}`;
  } catch {
    return `${method}:?`;
  }
}
