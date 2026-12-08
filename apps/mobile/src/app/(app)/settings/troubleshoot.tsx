import { ENGINE_VERSION } from '@ascensis/engine';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform, View } from 'react-native';
import { API_URL, errorMessage } from '@/api/client';
import { useHealthStatus, useMe } from '@/api/hooks';
import { Button, Card, ListItem, Notice, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { getLocale } from '@/lib/i18n';
import { openWebPage } from '@/lib/openWebPage';
import { checkVerdict } from '@/lib/watchGuides';
import { connectHealth } from '@/services/health/autoSync';
import { healthProvider } from '@/services/health/provider';
import { syncHealth } from '@/services/health/sync';
import type { HealthCheck } from '@/services/health/types';
import { track } from '@/services/monitoring';
import { pushAlreadyAllowed } from '@/services/push';
import { useOutbox } from '@/stores/outbox';
import { space } from '@/theme';

type Verdict = { tone: 'warning' | 'success'; title: string; body: string };

/** Apple Health never says whether access was granted, so an empty result has two possible causes. */
function verdictFor(check: HealthCheck): Verdict {
  if (Platform.OS !== 'ios') return checkVerdict(check);
  if (!check.workouts) {
    return {
      tone: 'warning',
      title: 'No workouts found',
      body: 'Either nothing from the last 30 days is in Apple Health, or Ascensis is not allowed to read workouts. In the Health app, open your profile, then Apps, choose Ascensis and turn on Workouts.',
    };
  }
  const count = check.workouts === 1 ? '1 workout' : `${check.workouts} workouts`;
  return { tone: 'success', title: 'Workouts found', body: `Apple Health has ${count} from the last 30 days, from ${check.sources.join(', ') || 'another app'}.` };
}

async function loadUpdates(): Promise<{ updateId: string | null; channel: string | null } | null> {
  try {
    const Updates = await import('expo-updates');
    return { updateId: Updates.updateId ?? null, channel: Updates.channel ?? null };
  } catch {
    return null;
  }
}

/** Problems people actually hit, in their words, with the fix next to each. Nothing here leaves the device unless they copy it. */
export default function TroubleshootScreen() {
  const me = useMe();
  const status = useHealthStatus();
  const outbox = useOutbox();
  const connection = status.data?.connections.find((c) => c.provider === healthProvider.key);
  const connected = connection?.status === 'connected';

  const [busy, setBusy] = useState<'check' | 'sync' | 'connect' | 'copy' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<HealthCheck | null>(null);
  const [synced, setSynced] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [notifications, setNotifications] = useState<boolean | null>(null);
  const [location, setLocation] = useState<boolean | null>(null);

  const readPermissions = useCallback(() => {
    void pushAlreadyAllowed().then(setNotifications);
    void Location.getForegroundPermissionsAsync().then((p) => setLocation(p.granted)).catch(() => setLocation(null));
  }, []);

  // Coming back from the phone's settings: show what changed there.
  useEffect(() => {
    readPermissions();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') readPermissions();
    });
    return () => sub.remove();
  }, [readPermissions]);

  const run = async (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(null);
  };

  const runCheck = () => run('check', async () => {
    const availability = await healthProvider.availability();
    if (!availability.available || !healthProvider.check) {
      setError(availability.reason ?? `${healthProvider.name} is not available on this device.`);
      return;
    }
    const result = await healthProvider.check();
    setCheck(result);
    track('troubleshoot_health_checked', { allowed: result.exerciseAllowed, workouts: result.workouts });
  });

  const syncNow = () => run('sync', async () => {
    const summary = await syncHealth(connection?.lastSyncAt ?? null);
    setSynced(summary.imported);
    await status.refetch();
  });

  const connect = () => run('connect', async () => {
    if (!(await connectHealth())) setError(`Ascensis was not given access. Open ${healthProvider.name} and allow it.`);
    await status.refetch();
  });

  const copyDetails = () => run('copy', async () => {
    const updates = await loadUpdates();
    const lines = [
      `App: ${Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? 'unknown'} (${Application.nativeBuildVersion ?? '?'})`,
      `Update: ${updates?.updateId ?? 'built-in'}${updates?.channel ? ` · ${updates.channel}` : ''}`,
      `Engine: ${ENGINE_VERSION}`,
      `Device: ${Device.manufacturer ?? ''} ${Device.modelName ?? ''} · ${Platform.OS} ${Device.osVersion ?? Platform.Version}`.trim(),
      `Language: ${getLocale()}`,
      `Account: ${me.data?.id ?? 'not loaded'}`,
      `Health: ${healthProvider.name} · ${connection?.status ?? 'not connected'}${connection?.lastSyncAt ? ` · last sync ${connection.lastSyncAt}` : ''}${connection?.lastError ? ` · error: ${connection.lastError}` : ''}`,
      check ? `Check: ${check.workouts} workouts in 30 days${check.sources.length ? ` from ${check.sources.join(', ')}` : ''}` : null,
      `Waiting to sync: ${outbox.items.length}${outbox.items.some((i) => i.rejection) ? ` (${outbox.items.filter((i) => i.rejection).length} rejected)` : ''}`,
      `Notifications: ${notifications === null ? 'unknown' : notifications ? 'on' : 'off'} · Location: ${location === null ? 'unknown' : location ? 'on' : 'off'}`,
    ].filter(Boolean);
    const Clipboard = await import('expo-clipboard');
    await Clipboard.setStringAsync(lines.join('\n'));
    setCopied(true);
    track('troubleshoot_details_copied');
  });

  const verdict = check ? verdictFor(check) : null;
  const rejected = outbox.items.filter((i) => i.rejection);
  const pending = status.data?.detectedPending ?? 0;

  return (
    <Screen title="Something not working?" subtitle="Pick what is wrong. Each part checks your phone and shows the fix." back>
      {error ? <View style={{ marginBottom: space.md }}><Notice tone="danger">{error}</Notice></View> : null}

      <Section title="My workout didn't show up">
        <Card>
          {healthProvider.key ? (
            <>
              <T variant="small">
                {connected
                  ? connection?.lastSyncAt ? `${healthProvider.name} is connected. Last sync: ${formatDate(connection.lastSyncAt)}.` : `${healthProvider.name} is connected, but has not synced yet.`
                  : `${healthProvider.name} is not connected, so workouts from your watch or other apps cannot reach Ascensis.`}
              </T>
              {connection?.lastError ? <View style={{ marginTop: space.sm }}><Notice tone="warning" title="The last sync failed">{connection.lastError}</Notice></View> : null}
              {pending > 0 ? (
                <View style={{ marginTop: space.sm }}>
                  <Notice tone="info" title={pending === 1 ? '1 workout is waiting for you' : `${pending} workouts are waiting for you`}>Found by the sync and held until you add or discard them.</Notice>
                  <Button small variant="secondary" label="Review them" onPress={() => router.push('/activities/detected')} style={{ alignSelf: 'flex-start' }} />
                </View>
              ) : null}
              {verdict ? (
                <View style={{ marginTop: space.md }}>
                  <Notice tone={verdict.tone} title={verdict.title}>{verdict.body}</Notice>
                  {check?.newest ? <T variant="tiny">{`Latest workout: ${formatDate(check.newest)}`}</T> : null}
                </View>
              ) : null}
              {synced !== null ? <View style={{ marginTop: space.md }}><Notice tone="success">{synced === 1 ? '1 new workout imported.' : `${synced} new workouts imported.`}</Notice></View> : null}
              <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                {connected ? <Button small icon="refresh" label="Sync now" loading={busy === 'sync'} onPress={() => void syncNow()} /> : <Button small label={`Connect ${healthProvider.name}`} loading={busy === 'connect'} onPress={() => void connect()} />}
                <Button small variant="secondary" label="Check what's there" loading={busy === 'check'} onPress={() => void runCheck()} />
              </Row>
              <T variant="tiny" style={{ marginTop: space.sm }}>The check only looks at your phone. Nothing is imported or sent.</T>
            </>
          ) : (
            <T variant="small">Health data is not available on this device. Log workouts with the + button instead.</T>
          )}
        </Card>
        {Platform.OS === 'android' ? <ListItem icon="link" title="Set up your watch or app" detail="Step by step, for each watch brand" onPress={() => router.push('/settings/health-setup')} /> : null}
        <ListItem icon="flag" title="Result reviews" detail="Results held for review and the proof you sent" onPress={() => router.push('/reviews')} />
      </Section>

      <Section title="Something didn't save">
        <Card>
          {outbox.items.length === 0 ? (
            <T variant="small">Everything you logged has reached Ascensis.</T>
          ) : (
            <>
              <T variant="small">{outbox.items.length === 1 ? '1 change is saved on this phone and waiting for a connection.' : `${outbox.items.length} changes are saved on this phone and waiting for a connection.`}</T>
              {rejected.map((i) => (
                <View key={i.localId} style={{ marginTop: space.sm }}>
                  <Notice tone="danger" title={`Could not be recorded: ${i.label ?? String(i.body?.typeKey ?? 'an activity')}`}>{i.rejection}</Notice>
                  <Button label="Discard" variant="ghost" small onPress={() => void outbox.remove(i.localId)} style={{ alignSelf: 'flex-start' }} />
                </View>
              ))}
              <Button label="Send now" variant="secondary" small loading={outbox.flushing} onPress={() => void outbox.flush()} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
            </>
          )}
        </Card>
      </Section>

      <Section title="Permissions">
        <Card>
          <Permission label="Notifications" detail="Reminders, cheers and results" on={notifications} />
          <Permission label="Location" detail="GPS for runs and rides you record in Ascensis" on={location} />
          {notifications === false || location === false ? (
            <Button small variant="secondary" label="Open phone settings" onPress={() => void Linking.openSettings()} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
          ) : null}
        </Card>
      </Section>

      <Section title="Still stuck?">
        <Card>
          <T variant="small">Copy your app details and paste them in your message. They tell us your app version and what this screen found, nothing else.</T>
          {copied ? <View style={{ marginTop: space.sm }}><Notice tone="success">Copied. Paste them in your message.</Notice></View> : null}
          <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
            <Button small icon="scroll" label="Copy app details" loading={busy === 'copy'} onPress={() => void copyDetails()} />
            <Button small variant="secondary" label="Contact support" onPress={() => void openWebPage(`${API_URL}/support${getLocale() === 'pt' ? '?lang=pt' : ''}`)} />
          </Row>
          <T variant="tiny" style={{ marginTop: space.sm }}>{`Version ${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`}</T>
        </Card>
      </Section>
    </Screen>
  );
}

function Permission({ label, detail, on }: { label: string; detail: string; on: boolean | null }) {
  return (
    <Row style={{ marginBottom: space.sm }}>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong">{label}</T>
        <T variant="tiny">{detail}</T>
      </View>
      <T variant="small">{on === null ? '…' : on ? 'On' : 'Off'}</T>
    </Row>
  );
}
