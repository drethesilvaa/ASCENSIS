import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { useNotifications } from '@/api/hooks';
import { DetectedActivitiesPrompt } from '@/components/game/DetectedActivitiesPrompt';
import { PermissionsPrompt } from '@/components/game/PermissionsPrompt';
import { Tutorial } from '@/components/game/Tutorial';
import { takePendingJoin } from '@/lib/pendingJoin';
import { setAppBadge, usePushTapRouting } from '@/services/push';
import { colors } from '@/theme';

export default function AppLayout() {
  usePushTapRouting();
  // A creator club link opened before signing in or finishing setup: offer the club now.
  useEffect(() => {
    void takePendingJoin().then((code) => { if (code) router.push({ pathname: '/organisations/join', params: { code } }); });
  }, []);
  // The app icon badge follows the inbox: it clears once the inbox is read.
  const unread = useNotifications().data?.unread;
  useEffect(() => { if (unread !== undefined) void setAppBadge(unread); }, [unread]);
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        {/* Logging is reachable from anywhere and opens over whatever the athlete was doing. */}
        {/* Logging screens keep their generous internal spacing, but the native
            presentation itself must fill the screen instead of adding a sheet gap. */}
        <Stack.Screen name="log/index" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="log/[type]" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="log/week" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="log/brick" options={{ presentation: 'fullScreenModal' }} />
        <Stack.Screen name="start" options={{ presentation: 'modal' }} />
        <Stack.Screen name="bjj/rolls/[id]" options={{ presentation: 'modal' }} />
      </Stack>
      <PermissionsPrompt />
      {/* "New activity detected": watch sessions the health sync is holding for review. */}
      <DetectedActivitiesPrompt />
      <Tutorial />
    </>
  );
}
