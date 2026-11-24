import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getSecret, setSecret } from '@/api/storage';
import { useCelebrations } from '@/stores/celebrations';
import { track } from './monitoring';

/**
 * The store's own "rate this app" sheet (SKStoreReviewController on iOS, the
 * Play In-App Review flow on Android), asked for only right after something
 * went well, and rarely.
 *
 * Both stores decide whether the sheet really appears (Apple: at most three
 * times a year; Google: an undisclosed quota) and never say whether it did,
 * so the rules here keep requests rare and well-timed:
 *  - the athlete has used the app for at least 3 days and had 3 good moments;
 *  - at most once every 120 days, once per app version, once per launch;
 *  - only when nothing else is on screen (no celebration still queued).
 * Never after an error, a held session or an offline save, and never from a
 * button: the stores ask apps not to tie the sheet to a tap.
 */

type StoreReview = typeof import('expo-store-review');

function load(): StoreReview | null {
  if (Platform.OS === 'web') return null;
  try {
    // Builds made before the module was added (reached by an over-the-air update) don't have it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-store-review') as StoreReview;
  } catch {
    return null;
  }
}

const KEY = 'ascensis.review.v1';
const MIN_DAYS_INSTALLED = 3;
const MIN_GOOD_MOMENTS = 3;
const DAYS_BETWEEN_ASKS = 120;
const DAY_MS = 86_400_000;

interface ReviewState {
  firstSeenAt: string;
  goodMoments: number;
  lastAskedAt: string | null;
  askedVersion: string | null;
}

const appVersion = () => Constants.expoConfig?.version ?? 'unknown';
let askedThisLaunch = false;
let pending: ReturnType<typeof setTimeout> | null = null;

async function read(): Promise<ReviewState> {
  try {
    const raw = await getSecret(KEY);
    if (raw) return JSON.parse(raw) as ReviewState;
  } catch {
    // A corrupt entry starts over.
  }
  const fresh: ReviewState = { firstSeenAt: new Date().toISOString(), goodMoments: 0, lastAskedAt: null, askedVersion: null };
  await write(fresh);
  return fresh;
}

async function write(state: ReviewState): Promise<void> {
  try {
    await setSecret(KEY, JSON.stringify(state));
  } catch {
    // Not being able to remember only means asking less precisely; never fail the caller.
  }
}

/** Call once at start-up so the "used for 3 days" clock starts on first launch. */
export function startReviewClock(): void {
  void read();
}

/** Something went well (a session saved with XP, a level, a record…). */
export async function noteGoodMoment(): Promise<void> {
  const state = await read();
  await write({ ...state, goodMoments: state.goodMoments + 1 });
}

function eligible(state: ReviewState, now: number): boolean {
  if (askedThisLaunch) return false;
  if (now - new Date(state.firstSeenAt).getTime() < MIN_DAYS_INSTALLED * DAY_MS) return false;
  if (state.goodMoments < MIN_GOOD_MOMENTS) return false;
  if (state.askedVersion === appVersion()) return false;
  if (state.lastAskedAt && now - new Date(state.lastAskedAt).getTime() < DAYS_BETWEEN_ASKS * DAY_MS) return false;
  return true;
}

/**
 * Ask for a rating if the rules allow, a moment after the good thing, once
 * the screen is calm. `moment` is only for analytics.
 */
export function askForReviewAfter(moment: 'celebration' | 'session_logged' | 'belt_promoted', delayMs = 1200): void {
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = null;
    void (async () => {
      const reviews = load();
      if (!reviews) return;
      // Still celebrating: the last celebration's dismissal will call again.
      if (useCelebrations.getState().queue.length > 0) return;
      const state = await read();
      if (!eligible(state, Date.now())) return;
      try {
        if (!(await reviews.isAvailableAsync()) || !(await reviews.hasAction())) return;
        askedThisLaunch = true;
        await write({ ...state, lastAskedAt: new Date().toISOString(), askedVersion: appVersion() });
        track('store_review_prompted', { moment });
        await reviews.requestReview();
      } catch {
        // The store sheet is a nicety; nothing depends on it.
      }
    })();
  }, delayMs);
}
