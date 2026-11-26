/**
 * Push delivery rules. Pure: the service gathers the facts, this decides.
 *
 * - Quiet hours: nothing reaches a lock screen at night (athlete's local time).
 *   A push created then is held and sent in the morning, unless it was read first.
 * - Daily cap: routine categories leave the last slot free, so a kudos or a
 *   quest can never use up the allowance before a person invites you somewhere.
 * - Grouping: a second push about the same thing (more kudos on one workout,
 *   another join request for one guild) stays in the inbox while the first is unread.
 */

export const NOTIFICATION_CATEGORIES = ['quest', 'reminder', 'challenge', 'social', 'guild', 'cheer', 'organisation', 'rivalry', 'achievement', 'milestone', 'staff'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/** Local hours (inclusive start, exclusive end) when a push may reach the lock screen. */
export const PUSH_HOURS = { from: 8, to: 22 };

/** A held push older than this is left in the inbox only: news from yesterday is not worth a buzz. */
export const HELD_MAX_AGE_MS = 24 * 3600 * 1000;

/** While a push about the same group is unread and younger than this, the next one stays in the inbox. */
export const GROUP_WINDOW_MS = 3 * 3600 * 1000;

/**
 * Something another person is waiting on you for. These may use the whole daily
 * cap, go out at high priority on Android, and sort first in a batch.
 */
export const DIRECT: ReadonlySet<NotificationCategory> = new Set(['organisation', 'rivalry', 'challenge', 'social']);

/** Order within one batch when the cap cannot fit them all. */
const PRIORITY: NotificationCategory[] = ['organisation', 'staff', 'rivalry', 'challenge', 'social', 'milestone', 'cheer', 'achievement', 'reminder', 'guild', 'quest'];

/** Android notification channels the app creates (services/push.ts); each category posts to one. */
export const ANDROID_CHANNEL: Record<NotificationCategory, 'people' | 'progress' | 'reminders' | 'guild'> = {
  social: 'people',
  cheer: 'people',
  rivalry: 'people',
  challenge: 'people',
  organisation: 'people',
  achievement: 'progress',
  milestone: 'progress',
  quest: 'progress',
  reminder: 'reminders',
  guild: 'guild',
  /** Admins only: work waiting in a staff queue. Shares the people channel so no new channel (and no app build) is needed. */
  staff: 'people',
};

const localMinutes = (now: Date, utcOffsetMinutes: number) => {
  const m = now.getUTCHours() * 60 + now.getUTCMinutes() + utcOffsetMinutes;
  return ((m % 1440) + 1440) % 1440;
};

export function awake(now: Date, utcOffsetMinutes: number): boolean {
  const hour = Math.floor(localMinutes(now, utcOffsetMinutes) / 60);
  return hour >= PUSH_HOURS.from && hour < PUSH_HOURS.to;
}

/** The next local PUSH_HOURS.from (today's if it is still ahead, else tomorrow's). */
export function nextWake(now: Date, utcOffsetMinutes: number): Date {
  const minutes = localMinutes(now, utcOffsetMinutes);
  let wait = PUSH_HOURS.from * 60 - minutes;
  if (wait <= 0) wait += 1440;
  const at = new Date(now.getTime() + wait * 60_000);
  at.setUTCSeconds(0, 0);
  return at;
}

/** How many of this category may still be pushed today. */
export function allowance(category: NotificationCategory, limit: number, sentToday: number): number {
  const cap = DIRECT.has(category) ? limit : limit - 1;
  return Math.max(0, cap - sentToday);
}

export const byPriority = <T extends { category: NotificationCategory }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => PRIORITY.indexOf(a.category) - PRIORITY.indexOf(b.category));
