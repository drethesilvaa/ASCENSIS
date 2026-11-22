import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import { claimableQuests } from '@/lib/quests';
import { useActivityTags, useChallenges, useFriends, useNotifications, useOverview, useQuests, useRivalries } from '@/api/hooks';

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

  const claimable = quests.data ? claimableQuests(quests.data).length > 0 : false;
  const waiting =
    (friends.data?.incoming.length ?? 0) +
    (rivalries.data?.incoming.length ?? 0) +
    (challenges.data?.invitations.length ?? 0) +
    (tags.data?.items.length ?? 0);

  return {
    index: (notifications.data?.unread ?? 0) > 0,
    quests: claimable,
    realm: waiting > 0,
    character: overview.data?.evolutions.some((e) => e.eligible) ?? false,
  };
}
