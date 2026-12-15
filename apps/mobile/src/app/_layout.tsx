import { LogBox } from 'react-native';
LogBox.ignoreAllLogs(true);
// Must stay first: settles the edition before any name is read.
import '@/edition';
// Then the language, so text built when a module loads is in the right one.
import '@/lib/i18n';
// Crash reporting starts before anything else can throw.
import { restoreAnalyticsConsent, trackScreen, withMonitoring } from '@/services/monitoring';
// Defines the background health sync task; must load on every launch, including background ones.
import '@/services/health/backgroundSync';
// Defines the live-run GPS task at module load so background samples can be delivered after a suspension.
import '@/services/runTracking';
import { startWatchBridge } from '@/services/watchBridge';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_900Black } from '@expo-google-fonts/inter/900Black';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useSyncExternalStore } from 'react';
import * as SystemUI from 'expo-system-ui';
import { Appearance, AppState, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { queryClient } from '@/api/query';
import { CelebrationHost } from '@/components/game/Celebration';
import { RewardToastHost } from '@/components/game/RewardToast';
import { Button, Glow, Icon, T } from '@/components/ui';
import { DialogHost } from '@/components/ui/Dialog';
import { useAuth } from '@/stores/auth';
import { useOutbox } from '@/stores/outbox';
import { startOfflineCache } from '@/services/offlineCache';
import { setPurchasesUser } from '@/services/purchases';
import { useCustomExercises } from '@/stores/exercises';
import { colors, isDark, scheme, space, themePreference } from '@/theme';
import { isReloading, onReloadingChange, reloadApp } from '@/theme/scheme';
import { BrandLoader } from '@/components/BrandLoader';
import { startReviewClock } from '@/services/review';
import { installNavGuard } from '@/lib/installNavGuard';
import { homeHref } from '@/lib/homeHref';
import { useAppUpdate } from '@/services/appUpdate';
import { UpdateAvailableCard, UpdateRequiredScreen } from '@/components/AppUpdatePrompt';

// Before any screen renders: a double tap must open a screen once, not stack it.
installNavGuard();

// The window behind the app (seen during transitions and keyboard animations) matches the theme.
void SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);

// When the athlete follows the phone's theme, a change on the phone redraws the app in the new palette.
// iOS also reports a change while the app is in the background (it snapshots the app in both
// light and dark for the app switcher), so a change only counts while the app is open, and it
// is checked again when the app comes back. Restarting in the background could leave the app
// drawn in the wrong palette or mid-restart when the athlete returns (e.g. from Mail).
if (themePreference === 'system') {
  const followPhone = () => {
    if (AppState.currentState !== 'active') return;
    if ((Appearance.getColorScheme() === 'dark' ? 'dark' : 'light') !== scheme) void reloadApp();
  };
  Appearance.addChangeListener(followPhone);
  AppState.addEventListener('change', (state) => { if (state === 'active') followPhone(); });
}

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_900Black });
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const bootstrap = useAuth((s) => s.bootstrap);
  const loadOutbox = useOutbox((s) => s.load);
  const loadCustomExercises = useCustomExercises((s) => s.load);
  const flushOutbox = useOutbox((s) => s.flush);

  // Analytics only run with consent; re-apply the stored choice (PostHog's own state does not survive a reinstall).
  useEffect(() => {
    void restoreAnalyticsConsent();
    // The rating sheet waits until the app has been used for a few days: start that clock on first launch.
    startReviewClock();
  }, []);

  const pathname = usePathname();
  useEffect(() => {
    trackScreen(pathname);
  }, [pathname]);

  useEffect(() => {
    void bootstrap();
    void loadOutbox();
    void loadCustomExercises();
  }, [bootstrap, loadOutbox, loadCustomExercises]);

  // A new account cannot use the API until its email is verified: nothing is loaded for it until then.
  const mustVerify = !!user?.mustVerifyEmail;

  // Custom exercises live on the server (A11): fetch them once someone is signed in.
  useEffect(() => {
    if (user && !mustVerify) void loadCustomExercises();
  }, [user, mustVerify, loadCustomExercises]);

  // In-app subscriptions belong to the signed-in account (RevenueCat App User ID = API user id).
  const userId = user?.id ?? null;
  useEffect(() => {
    void setPurchasesUser(userId);
  }, [userId]);

  // Offline copy of the main screens (A13), tied to this account.
  useEffect(() => {
    if (user && !mustVerify) void startOfflineCache(user);
  }, [user, mustVerify]);

  // Workouts recorded on Apple Watch or Wear OS show live here, whichever device started them.
  useEffect(() => {
    if (status === 'signedIn' && !mustVerify) return startWatchBridge();
  }, [status, mustVerify]);

  // Anything logged offline is sent when the app comes back to the foreground.
  useEffect(() => {
    if (status !== 'signedIn' || mustVerify) return;
    void flushOutbox();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushOutbox();
    });
    return () => sub.remove();
  }, [status, mustVerify, flushOutbox]);

  // A newer store build: a card to dismiss, or a full screen when this build is no longer supported.
  const update = useAppUpdate();

  const reloading = useSyncExternalStore(onReloadingChange, isReloading);
  const ready = (fontsLoaded || !!fontError) && status !== 'loading';
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  // Booting (incl. after a language/theme restart, when the native splash is not shown again) or restarting: brand cover, never a blank screen.
  if (!ready || reloading) return <BrandLoader />;

  // Checked before the connection screen: an unsupported build may be exactly why the server cannot be used.
  if (update.state.kind === 'required') return <UpdateRequiredScreen storeUrl={update.state.storeUrl} />;

  if (status === 'offline') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Glow />
        <Icon name="link" size={40} color={colors.warning} />
        <T variant="title" center style={{ marginTop: space.lg }}>No connection</T>
        <T variant="small" center style={{ marginTop: space.sm, maxWidth: 300 }}>Ascensis could not reach its server. Your session is safe. Try again when you are back online.</T>
        <Button label="Try again" icon="refresh" onPress={() => void bootstrap()} style={{ marginTop: space.xl }} />
      </View>
    );
  }

  const signedIn = status === 'signedIn' && !!user;
  const verified = signedIn && !user.mustVerifyEmail;
  const setUp = verified && user.onboarded && user.hasCharacter;
  // Every blocked screen goes straight to the one this account belongs on. Without it the router
  // falls back to the shortest open route (`join`), which then bounces on to `/`.
  const home = homeHref(signedIn ? user : null);
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg, direction: 'ltr' }}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
          <Stack.Protected guard={setUp} redirectTo={home}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={verified && !setUp} redirectTo={home}>
            <Stack.Screen name="(setup)" />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && !verified} redirectTo={home}>
            <Stack.Screen name="verify-pending" />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn} redirectTo={home}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
        </Stack>
        <RewardToastHost />
        <CelebrationHost />
        <DialogHost />
        {update.state.kind === 'available' ? <UpdateAvailableCard state={update.state} onDismiss={update.dismiss} /> : null}
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

export default withMonitoring(RootLayout);
