import { useEffect, useState } from 'react';
import { AppState, Modal, Platform, StyleSheet, View } from 'react-native';
import { useActivities } from '@/api/hooks';
import { getSecret, setSecret } from '@/api/storage';
import { Button, Icon, Row, T, Toggle } from '@/components/ui';
import { autoSyncHealth, connectHealth } from '@/services/health/autoSync';
import { scheduleBackgroundHealthSync } from '@/services/health/backgroundSync';
import { healthProvider } from '@/services/health/provider';
import { analyticsAvailable, setAnalyticsConsent, track } from '@/services/monitoring';
import { pushAlreadyAllowed, registerForPush } from '@/services/push';
import { syncTimezone } from '@/services/timezone';
import { colors, radius, space } from '@/theme';

/** Bump the suffix to ask everyone again after the prompt changes. */
const ASKED_KEY = 'ascensis.permissions-asked.v1';

/**
 * Mounted once inside the signed-in app.
 * - Value first: the sheet waits until the athlete has logged their first
 *   activity on this account, so nothing is asked before Ascensis has shown
 *   what it does (report I12). Then it explains and asks once.
 * - Every open: keeps the push token fresh when already allowed, syncs
 *   health data when the last sync is more than a few hours old, and makes
 *   sure the background sync (backgroundSync.ts) is scheduled.
 */
export function PermissionsPrompt() {
  const [notAskedYet, setNotAskedYet] = useState(false);
  const activities = useActivities();
  const hasLogged = (activities.data?.items.length ?? 0) > 0;
  const visible = notAskedYet && hasLogged;
  const [busy, setBusy] = useState(false);
  // Opt-in: off until the athlete turns it on.
  const [analytics, setAnalytics] = useState(false);

  // Follow the device's timezone (travel, daylight saving) on launch and every foreground — web too.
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
      const asked = await getSecret(ASKED_KEY).catch(() => null);
      if (!asked) setNotAskedYet(true);
      else if (await pushAlreadyAllowed()) void registerForPush();
    })();
    void autoSyncHealth().then((connected) => (connected ? scheduleBackgroundHealthSync() : undefined));
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void autoSyncHealth();
    });
    return () => sub.remove();
  }, []);

  const finish = async (answer: 'allowed' | 'later') => {
    await setSecret(ASKED_KEY, new Date().toISOString()).catch(() => undefined);
    if (analyticsAvailable) {
      await setAnalyticsConsent(analytics);
      track('permissions_prompt_answered', { answer });
    }
    setNotAskedYet(false);
  };

  const allow = async () => {
    setBusy(true);
    // One system prompt at a time: notifications first, then the health permission screen.
    await registerForPush();
    if (await connectHealth().catch(() => false)) await scheduleBackgroundHealthSync();
    setBusy(false);
    await finish('allowed');
  };

  if (!visible) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => void finish('later')} statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <T variant="title">First one logged — nice</T>
          <T variant="small" style={{ marginTop: space.xs }}>Two optional permissions can make the next ones easier. Nothing is asked unless you tap Allow, and you can change either later in Settings.</T>

          <Row align="flex-start" style={{ marginTop: space.lg }}>
            <Icon name="bell" color={colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">Notifications</T>
              <T variant="small">Know when a quest is ready to claim, a friend challenges you, or you unlock something.</T>
            </View>
          </Row>

          {healthProvider.key ? (
            <Row align="flex-start" style={{ marginTop: space.md }}>
              <Icon name="heart" color={colors.gold} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{healthProvider.name}, synced daily</T>
                <T variant="small">Your workouts, sleep, steps and water are imported automatically, so you do not have to log them. Ascensis only reads; it never writes.</T>
              </View>
            </Row>
          ) : null}

          {analyticsAvailable ? (
            <View style={{ marginTop: space.md }}>
              <Toggle label="Share usage analytics" description="Which screens you open and what you do, linked to your account. Never your health data. Helps us improve Ascensis." value={analytics} onChange={setAnalytics} />
            </View>
          ) : null}

          <Button label="Allow" loading={busy} onPress={() => void allow()} style={{ marginTop: space.xl }} />
          <Button label="Not now" variant="ghost" disabled={busy} onPress={() => void finish('later')} style={{ marginTop: space.sm }} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: space.lg },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, borderWidth: 1, borderColor: colors.line },
});
