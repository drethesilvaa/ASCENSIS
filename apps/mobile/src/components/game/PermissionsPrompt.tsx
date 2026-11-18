import { useEffect, useState } from 'react';
import { AppState, Modal, Platform, StyleSheet, View } from 'react-native';
import { getSecret, setSecret } from '@/api/storage';
import { Button, Icon, Row, T } from '@/components/ui';
import { autoSyncHealth, connectHealth } from '@/services/health/autoSync';
import { scheduleBackgroundHealthSync } from '@/services/health/backgroundSync';
import { healthProvider } from '@/services/health/provider';
import { pushAlreadyAllowed, registerForPush } from '@/services/push';
import { colors, radius, space } from '@/theme';

/** Bump the suffix to ask everyone again after the prompt changes. */
const ASKED_KEY = 'ascensis.permissions-asked.v1';

/**
 * Mounted once inside the signed-in app.
 * - First open on this device: explains and asks for notifications and health data.
 * - Every open: keeps the push token fresh when already allowed, syncs
 *   health data when the last sync is more than a few hours old, and makes
 *   sure the background sync (backgroundSync.ts) is scheduled.
 */
export function PermissionsPrompt() {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void (async () => {
      const asked = await getSecret(ASKED_KEY).catch(() => null);
      if (!asked) setVisible(true);
      else if (await pushAlreadyAllowed()) void registerForPush();
    })();
    void autoSyncHealth().then((connected) => (connected ? scheduleBackgroundHealthSync() : undefined));
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void autoSyncHealth();
    });
    return () => sub.remove();
  }, []);

  const finish = async () => {
    await setSecret(ASKED_KEY, new Date().toISOString()).catch(() => undefined);
    setVisible(false);
  };

  const allow = async () => {
    setBusy(true);
    // One system prompt at a time: notifications first, then the health permission screen.
    await registerForPush();
    if (await connectHealth().catch(() => false)) await scheduleBackgroundHealthSync();
    setBusy(false);
    await finish();
  };

  if (!visible) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => void finish()} statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <T variant="title">Two quick permissions</T>
          <T variant="small" style={{ marginTop: space.xs }}>You can change either one later in Settings.</T>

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

          <Button label="Allow" loading={busy} onPress={() => void allow()} style={{ marginTop: space.xl }} />
          <Button label="Not now" variant="ghost" disabled={busy} onPress={() => void finish()} style={{ marginTop: space.sm }} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: space.lg },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, borderWidth: 1, borderColor: colors.line },
});
