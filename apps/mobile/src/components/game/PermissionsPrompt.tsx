import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { AppState, Modal, Platform, StyleSheet, View } from 'react-native';
import { getSecret, setSecret } from '@/api/storage';
import Animated from 'react-native-reanimated';
import { Button, motion, T, Toggle, useLinger } from '@/components/ui';
import { askForNewHealthTypes, autoSyncHealth, connectHealth } from '@/services/health/autoSync';
import { scheduleBackgroundHealthSync } from '@/services/health/backgroundSync';
import { healthProvider } from '@/services/health/provider';
import { analyticsAvailable, setAnalyticsConsent, track } from '@/services/monitoring';
import { PERMISSIONS_ASKED_KEY } from '@/services/permissionsAsked';
import { pushAlreadyAllowed, registerForPush } from '@/services/push';
import { syncTimezone } from '@/services/timezone';
import { useTutorial } from '@/stores/tutorial';
import { colors, radius, space } from '@/theme';

/**
 * Analytics is opt-in (GDPR: consent must be an active choice, so the switch
 * starts off). The athlete can turn it on here or later in Settings › Privacy.
 */
const ANALYTICS_DEFAULT = false;

/** Wait after the tutorial closes: longer than its fade-out (useLinger, 320ms) plus the native dismissal. */
const HANDOFF_MS = 700;

/**
 * Mounted once inside the signed-in app.
 * - For athletes who did not make these choices on the last page of the introduction:
 *   opens after it closes (or straight away when it is not needed).
 *   Each permission has its own switch: notifications and health start on, analytics starts off. Continue asks the
 *   phone only for the ones left on, then the choice is saved and the sheet
 *   never opens again on this device.
 * - Every open: keeps the push token fresh when already allowed, syncs
 *   health data when the last sync is more than a few hours old, and makes
 *   sure the background sync (backgroundSync.ts) is scheduled.
 */
export function PermissionsPrompt() {
  const { t } = useT();
  const [notAskedYet, setNotAskedYet] = useState(false);
  // Never on top of the tutorial: wait until it has finished or was not needed.
  const tutorialDone = useTutorial((s) => s.settled && !s.open);
  // iOS cannot present a modal while another one is still closing: the second one never appears.
  // Give the tutorial time to finish its fade-out before opening this sheet.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!tutorialDone) return;
    const timer = setTimeout(() => setReady(true), HANDOFF_MS);
    // The tutorial reopening hides the sheet again until it has faded out once more.
    return () => {
      clearTimeout(timer);
      setReady(false);
    };
  }, [tutorialDone]);
  const answeredInIntroduction = useTutorial((s) => s.permissionsAnswered);
  const visible = notAskedYet && ready && !answeredInIntroduction;
  const mounted = useLinger(visible);
  const [busy, setBusy] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [health, setHealth] = useState(true);
  const [analytics, setAnalytics] = useState(ANALYTICS_DEFAULT);

  // Follow the device's timezone (travel, daylight saving) on launch and every foreground, web too.
  useEffect(() => {
    void syncTimezone();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncTimezone();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void (async () => {
      const asked = await getSecret(PERMISSIONS_ASKED_KEY).catch(() => null);
      if (!asked) setNotAskedYet(true);
      else if (await pushAlreadyAllowed()) void registerForPush();
    })();
    void autoSyncHealth().then(async (connected) => {
      if (!connected) return;
      await scheduleBackgroundHealthSync();
      // An update may read a type the athlete has not been asked about yet (steps on Apple Health).
      await askForNewHealthTypes();
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void autoSyncHealth();
    });
    return () => sub.remove();
  }, []);

  const finish = async (answer: 'continued' | 'dismissed') => {
    await setSecret(PERMISSIONS_ASKED_KEY, new Date().toISOString()).catch(() => undefined);
    // The analytics switch is saved either way: it was on screen, and the athlete saw its state.
    if (analyticsAvailable) {
      await setAnalyticsConsent(analytics);
      track('permissions_prompt_answered', { answer, notifications, health });
    }
    setNotAskedYet(false);
  };

  const proceed = async () => {
    setBusy(true);
    // One system prompt at a time: notifications first, then the health permission screen.
    if (notifications) await registerForPush();
    let healthFailed = false;
    if (health && healthProvider.key) {
      if (await connectHealth().catch(() => false)) await scheduleBackgroundHealthSync();
      else healthFailed = true;
    }
    setBusy(false);
    await finish('continued');
    // Android needs more than this one permission screen: show the way instead of failing silently.
    if (healthFailed && Platform.OS === 'android') router.push('/settings/health-setup');
  };

  if (!mounted) return null;
  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={() => { if (!busy) void finish('dismissed'); }} statusBarTranslucent>
      <View style={styles.overlay}>
        <Animated.View entering={motion.pop} style={styles.sheet}>
          <T variant="title">{t('a.perm.title')}</T>
          <T variant="small" style={{ marginTop: space.xs }}>{t('a.perm.intro')}</T>

          <View style={{ marginTop: space.md }}>
            <Toggle label={t('a.perm.notifications')} description={t('a.perm.notificationsBody')} value={notifications} onChange={setNotifications} />
            {healthProvider.key ? (
              <Toggle label={t('a.perm.health', { provider: healthProvider.name })} description={t('a.perm.healthBody')} value={health} onChange={setHealth} />
            ) : null}
            {analyticsAvailable ? (
              <Toggle label={t('a.perm.analytics')} description={t('a.perm.analyticsBody')} value={analytics} onChange={setAnalytics} />
            ) : null}
          </View>

          <Button label={t('a.perm.continue')} loading={busy} onPress={() => void proceed()} style={{ marginTop: space.lg }} />
          <T variant="tiny" center style={{ marginTop: space.sm }}>{t('a.perm.footnote')}</T>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: space.lg },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, borderWidth: 1, borderColor: colors.line },
});
