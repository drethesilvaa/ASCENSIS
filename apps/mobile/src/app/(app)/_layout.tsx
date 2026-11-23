import { Stack } from 'expo-router';
import { PermissionsPrompt } from '@/components/game/PermissionsPrompt';
import { Tutorial } from '@/components/game/Tutorial';
import { usePushTapRouting } from '@/services/push';
import { colors } from '@/theme';

export default function AppLayout() {
  usePushTapRouting();
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        {/* Logging is reachable from anywhere and opens over whatever the athlete was doing. */}
        <Stack.Screen name="log/index" options={{ presentation: 'modal' }} />
        <Stack.Screen name="log/[type]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="start" options={{ presentation: 'modal' }} />
      </Stack>
      <PermissionsPrompt />
      <Tutorial />
    </>
  );
}
