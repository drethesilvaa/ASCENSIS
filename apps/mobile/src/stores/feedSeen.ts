import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { FeedItem } from '@/api/types';

/**
 * How far into the friends' feed the player has looked, per account: the start time of the newest
 * friend session they have seen. The Social tab shows its dot while a friend has something newer.
 * Device-only; losing it just means the dot waits for the next session after the first open.
 */
const web = Platform.OS === 'web';
const keyFor = (userId: string) => `ascensis.feedSeen.${userId.replace(/[^A-Za-z0-9._-]/g, '')}`;

/** Start time (ms) of the newest friend session in the items, or 0 when there is none. */
export function newestFriendSession(items: FeedItem[] | undefined): number {
  let newest = 0;
  for (const item of items ?? []) {
    if (item.kind === 'daily' || item.kind === 'test') continue;
    const at = Date.parse(item.activity.startedAt);
    if (at > newest) newest = at;
  }
  return newest;
}

function read(userId: string): number | null {
  try {
    const raw = web ? globalThis.localStorage?.getItem(keyFor(userId)) : SecureStore.getItem(keyFor(userId));
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function write(userId: string, at: number) {
  try {
    if (web) globalThis.localStorage?.setItem(keyFor(userId), String(at));
    else void SecureStore.setItemAsync(keyFor(userId), String(at)).catch(() => undefined);
  } catch {
    // Not saving only means the dot may show once more.
  }
}

interface FeedSeenState {
  userId: string | null;
  /** Newest friend session seen; null until the first open, which counts what is there as seen. */
  seenAt: number | null;
  load: (userId: string) => void;
  markSeen: (at: number) => void;
}

export const useFeedSeen = create<FeedSeenState>((set, get) => ({
  userId: null,
  seenAt: null,
  load: (userId) => {
    if (get().userId === userId) return;
    set({ userId, seenAt: read(userId) });
  },
  markSeen: (at) => {
    const { userId, seenAt } = get();
    if (!userId || at <= 0 || (seenAt !== null && at <= seenAt)) return;
    set({ seenAt: at });
    write(userId, at);
  },
}));
