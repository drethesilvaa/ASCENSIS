import { Cinzel_600SemiBold } from '@expo-google-fonts/cinzel';
import { CormorantGaramond_500Medium, CormorantGaramond_500Medium_Italic, CormorantGaramond_600SemiBold, CormorantGaramond_700Bold } from '@expo-google-fonts/cormorant-garamond';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { queryClient } from '@/api/query';
import { CelebrationHost } from '@/components/game/Celebration';
import { Button, Glow, Icon, T } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { useOutbox } from '@/stores/outbox';
import { colors, space } from '@/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Cinzel_600SemiBold, CormorantGaramond_500Medium, CormorantGaramond_500Medium_Italic, CormorantGaramond_600SemiBold, CormorantGaramond_700Bold });
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const bootstrap = useAuth((s) => s.bootstrap);
  const loadOutbox = useOutbox((s) => s.load);
  const flushOutbox = useOutbox((s) => s.flush);

  useEffect(() => {
    void bootstrap();
    void loadOutbox();
  }, [bootstrap, loadOutbox]);

  // Anything logged offline is sent when the app comes back to the foreground.
  useEffect(() => {
    if (status !== 'signedIn') return;
    void flushOutbox();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushOutbox();
    });
    return () => sub.remove();
  }, [status, flushOutbox]);

  const ready = (fontsLoaded || !!fontError) && status !== 'loading';
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  if (!ready) return null;

  if (status === 'offline') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Glow />
        <Icon name="link" size={40} color={colors.warning} />
        <T variant="title" center style={{ marginTop: space.lg }}>No connection</T>
        <T variant="small" center style={{ marginTop: space.sm, maxWidth: 300 }}>Ascensis could not reach its server. Your session is safe — try again when you are back online.</T>
        <Button label="Try again" icon="refresh" onPress={() => void bootstrap()} style={{ marginTop: space.xl }} />
      </View>
    );
  }

  const signedIn = status === 'signedIn' && !!user;
  const setUp = signedIn && user.onboarded && user.hasCharacter;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
          <Stack.Protected guard={setUp}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && !setUp}>
            <Stack.Screen name="(setup)" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
        </Stack>
        <CelebrationHost />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
