import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { createContext, useContext, useEffect } from 'react';
import { Platform } from 'react-native';
import { Easing, makeMutable, withTiming } from 'react-native-reanimated';
import { claimableQuests } from '@/lib/quests';
import { useActivityTags, useChallenges, useFeed, useFriends, useNotifications, useOverview, useQuests, useRivalries } from '@/api/hooks';
import { newestFriendSession, useFeedSeen } from '@/stores/feedSeen';
import { useAuth } from '@/stores/auth';

export const TAB_BAR_HEIGHT = 64;
/** Space between the floating glass bar and the bottom safe-area edge. */
export const FLOATING_BAR_GAP = 8;

/**
 * iOS 26+ draws the tab bar as a floating Liquid Glass pill that content
 * scrolls beneath. Everywhere else the bar stays a solid strip in the layout.
 */
export const floatingGlassBar = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/**
 * Extra bottom padding a tab screen needs so its last row clears the floating
 * bar. Zero outside the tabs, and zero when the bar sits in the layout.
 */
export const TabBarOverlapContext = createContext(0);
export const useTabBarOverlap = () => useContext(TabBarOverlapContext);

/**
 * How far the floating bar has shrunk: 0 full size, 1 minimized. Like the system tab bar on
 * iOS 26, it shrinks while you scroll down through a tab and comes back as soon as you scroll up,
 * reach the top, switch tabs or open the + menu. Screens drive it (see `useTabBarScrollTracker`
 * in Screen); the bar reads it on the UI thread.
 */
export const tabBarMinimized = makeMutable(0);
let minimized = false;
export function setTabBarMinimized(next: boolean) {
  if (!floatingGlassBar || next === minimized) return;
  minimized = next;
  tabBarMinimized.value = withTiming(next ? 1 : 0, { duration: 280, easing: Easing.out(Easing.cubic) });
}

/** Ignore jitter smaller than this, and never shrink this close to the top. */
const SCROLL_STEP = 6;
const SHRINK_AFTER = 48;
/**
 * Feed it scroll offsets; it shrinks the bar on the way down and restores it on the way up.
 * `maxY` is the furthest real offset, so the rubber-band bounce past the end doesn't read as
 * scrolling back up.
 */
export function createTabBarScrollTracker() {
  let last = 0;
  return (rawY: number, maxY: number) => {
    const y = Math.min(rawY, Math.max(0, maxY));
    if (y <= SHRINK_AFTER) { last = y; setTabBarMinimized(false); return; }
    const delta = y - last;
    if (Math.abs(delta) < SCROLL_STEP) return;
    last = y;
    setTabBarMinimized(delta > 0);
  };
}

export type TabRoute = 'index' | 'quests' | 'realm' | 'character';

/**
 * Which tabs hold something waiting on the player. Each rule mirrors what the
 * tab itself surfaces, so the dot clears once the item is dealt with there.
 */
export function useTabAttention(): Record<TabRoute, boolean> {
  const notifications = useNotifications();
  const quests = useQuests();
  const friends = useFriends();
  const rivalries = useRivalries();
  const challenges = useChallenges();
  const tags = useActivityTags();
  const overview = useOverview();
  const feed = useFeed(3);
  const userId = useAuth((s) => s.user?.id ?? null);
  const seenAt = useFeedSeen((s) => s.seenAt);
  const markSeen = useFeedSeen((s) => s.markSeen);

  useEffect(() => { if (userId) useFeedSeen.getState().load(userId); }, [userId]);
  // Nothing is "new" on the first open: what is already there counts as seen.
  const newest = newestFriendSession(feed.data?.pages[0]?.items);
  useEffect(() => { if (userId && seenAt === null && newest > 0) markSeen(newest); }, [userId, seenAt, newest, markSeen]);
  const newFriendActivity = seenAt !== null && newest > seenAt;

  const claimable = quests.data ? claimableQuests(quests.data).length > 0 : false;
  const waiting =
    (friends.data?.incoming.length ?? 0) +
    (rivalries.data?.incoming.length ?? 0) +
    (challenges.data?.invitations.length ?? 0) +
    (tags.data?.items.length ?? 0);

  return {
    index: (notifications.data?.unread ?? 0) > 0,
    quests: claimable,
    realm: waiting > 0 || newFriendActivity,
    character: overview.data?.evolutions.some((e) => e.eligible) ?? false,
  };
}
