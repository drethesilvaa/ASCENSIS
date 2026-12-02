import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { BaselineProgress, CardDismissal } from '@/lib/baselineProgress';

/**
 * The baseline flow's device state, per account: progress through the six
 * tests, the Home card's "Not now" count, and whether the post-session nudge
 * has been shown. Saved under a key that includes the account id, so a
 * shared phone never resumes someone else's baseline.
 */

interface Saved {
  progress: BaselineProgress | null;
  card: CardDismissal | null;
  logNudgeShown: boolean;
}

interface BaselineState extends Saved {
  userId: string | null;
  /** Not saved: which on-screen nudge claimed the one-time post-session line, so it stays up while shown. */
  nudgeOwner: string | null;
  /** Load the saved state for this account (no-op when already loaded). */
  load: (userId: string) => void;
  setProgress: (p: BaselineProgress | null) => void;
  setCard: (c: CardDismissal) => void;
  markLogNudge: (owner: string) => void;
}

const EMPTY: Saved = { progress: null, card: null, logNudgeShown: false };
const web = Platform.OS === 'web';
const keyFor = (userId: string) => `ascensis.baseline.${userId.replace(/[^A-Za-z0-9._-]/g, '')}`;

function read(userId: string): Saved {
  try {
    const raw = web ? globalThis.localStorage?.getItem(keyFor(userId)) : SecureStore.getItem(keyFor(userId));
    const parsed = raw ? (JSON.parse(raw) as Partial<Saved>) : {};
    return { ...EMPTY, ...parsed };
  } catch {
    return EMPTY;
  }
}

function write(userId: string | null, saved: Saved) {
  if (!userId) return;
  const json = JSON.stringify(saved);
  try {
    if (web) globalThis.localStorage?.setItem(keyFor(userId), json);
    else void SecureStore.setItemAsync(keyFor(userId), json).catch(() => undefined);
  } catch {
    // Losing it only means the baseline starts again from its first open step.
  }
}

export const useBaseline = create<BaselineState>((set, get) => {
  const save = (patch: Partial<Saved>) => {
    set(patch);
    const s = get();
    write(s.userId, { progress: s.progress, card: s.card, logNudgeShown: s.logNudgeShown });
  };
  return {
    ...EMPTY,
    userId: null,
    nudgeOwner: null,
    load: (userId) => {
      if (get().userId === userId) return;
      set({ userId, ...read(userId) });
    },
    setProgress: (progress) => save({ progress }),
    setCard: (card) => save({ card }),
    markLogNudge: (owner) => { set({ nudgeOwner: owner }); save({ logNudgeShown: true }); },
  };
});
