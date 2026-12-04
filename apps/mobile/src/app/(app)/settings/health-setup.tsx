import * as Device from 'expo-device';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useHealthStatus } from '@/api/hooks';
import { Button, Card, Chip, Notice, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { checkVerdict, guidePackages, suggestGuide, thirdPartyNote, WATCH_GUIDES } from '@/lib/watchGuides';
import { connectHealth } from '@/services/health/autoSync';
import { scheduleBackgroundHealthSync } from '@/services/health/backgroundSync';
import { healthProvider } from '@/services/health/provider';
import { syncHealth } from '@/services/health/sync';
import type { HealthCheck } from '@/services/health/types';
import { track } from '@/services/monitoring';
import { space } from '@/theme';
import { installedApps, openApp } from '../../../../modules/ascensis-apps';

/** Android: how to record without a watch, or get a watch's or another app's workouts into Health Connect, then prove they arrived. */
export default function HealthSetupRoute() {
  // Everything here is about Android: an iPhone that follows a link lands on its own health screen.
  return Platform.OS === 'ios' ? <Redirect href="/settings/integrations" /> : <HealthSetup />;
}

function HealthSetup() {
  const status = useHealthStatus();
  const connected = status.data?.connections.find((c) => c.provider === healthProvider.key)?.status === 'connected';
  const [installed, setInstalled] = useState(() => installedApps(guidePackages()));
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState<'connect' | 'check' | 'import' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<HealthCheck | null>(null);
  const [imported, setImported] = useState<number | null>(null);

  // Coming back from another app or the Play Store: see what changed there.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setInstalled(installedApps(guidePackages()));
      setCheck(null);
    });
    return () => sub.remove();
  }, []);

  const guide = WATCH_GUIDES.find((g) => g.id === (chosen ?? suggestGuide(installed, Device.manufacturer)))!;
  const verdict = check ? checkVerdict(check) : null;
  const privacy = thirdPartyNote(guide);

  const run = async (kind: 'connect' | 'check' | 'import', action: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(null);
  };

  const connect = () => run('connect', async () => {
    if (!(await connectHealth())) {
      setError('Ascensis was not given access. Open Health Connect, choose Ascensis and allow exercise.');
      return;
    }
    await scheduleBackgroundHealthSync();
    await status.refetch();
  });

  const runCheck = () => run('check', async () => {
    const availability = await healthProvider.availability();
    if (!availability.available) {
      setError(availability.reason ?? 'Health Connect is not available on this device.');
      return;
    }
    const result = await healthProvider.check!();
    setCheck(result);
    setImported(null);
    track('health_checked', { watch: guide.id, allowed: result.exerciseAllowed, workouts: result.workouts });
  });

  const importAll = () => run('import', async () => {
    const summary = await syncHealth(null, true);
    setImported(summary.imported);
  });

  return (
    <Screen title="Get your workouts in" subtitle="Record in Ascensis, or let your watch or phone app share through Health Connect." back>
      <Section title="What do you record with?">
        <Row style={{ flexWrap: 'wrap' }} gap={space.sm}>
          {WATCH_GUIDES.map((g) => (
            <Chip key={g.id} label={g.label} icon={g.app && installed.includes(g.app.packageName) ? 'check' : undefined} selected={g.id === guide.id} onPress={() => { setChosen(g.id); setCheck(null); setError(null); }} />
          ))}
        </Row>
      </Section>

      <Section title="1. Record or share">
        {guide.notice ? <View style={{ marginBottom: space.md }}><Notice>{guide.notice}</Notice></View> : null}
        {guide.routes.map((route, index) => (
          <Card key={`${guide.id}-${index}`} style={{ marginBottom: space.md }}>
            {route.title ? <T variant="heading">{route.title}</T> : null}
            {route.note ? <T variant="small">{route.note}</T> : null}
            {route.steps.map((step, i) => (
              <Row key={step} align="flex-start" style={{ marginTop: space.sm }}>
                <T variant="bodyStrong">{i + 1}</T>
                <T variant="body" style={{ flex: 1 }}>{step}</T>
              </Row>
            ))}
            <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
              {route.record ? <Button small icon="run" label="Start a session" onPress={() => router.push('/start')} /> : null}
              {route.apps.map((app) => (
                <Button key={app.packageName} small variant="secondary" label={installed.includes(app.packageName) ? `Open the ${app.name} app` : `Get ${app.name} from the store`} onPress={() => void openApp(app.packageName).catch((e) => setError(errorMessage(e)))} />
              ))}
            </Row>
          </Card>
        ))}
        {privacy ? <T variant="tiny">{privacy}</T> : null}
        <T variant="tiny">Menu names can differ between app versions.</T>
      </Section>

      <Section title="2. Let Ascensis read it">
        <Card>
          <T variant="small">{connected ? 'Ascensis is connected. In Health Connect, make sure exercise is allowed for it.' : 'Allow Ascensis to read exercise, distance and heart rate.'}</T>
          <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
            {connected ? null : <Button small label="Connect Health Connect" loading={busy === 'connect'} onPress={() => void connect()} />}
            <Button small variant="secondary" label="Open Health Connect" onPress={() => healthProvider.openSettings?.()} />
          </Row>
        </Card>
      </Section>

      <Section title="3. Check that it works">
        <Card>
          <T variant="small">Record a short workout, open the app that recorded it, then check.</T>
          {verdict ? (
            <View style={{ marginTop: space.md }}>
              <Notice tone={verdict.tone} title={verdict.title}>{verdict.body}</Notice>
              {check?.newest ? <T variant="tiny">{`Latest workout: ${formatDate(check.newest)}`}</T> : null}
            </View>
          ) : null}
          {imported !== null ? <View style={{ marginTop: space.md }}><Notice tone="success">{imported === 1 ? '1 new workout imported.' : `${imported} new workouts imported.`}</Notice></View> : null}
          {error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{error}</Notice></View> : null}
          <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
            <Button small icon="refresh" label="Check connection" loading={busy === 'check'} onPress={() => void runCheck()} />
            {connected && check?.workouts ? <Button small variant="secondary" label="Import last 30 days" loading={busy === 'import'} onPress={() => void importAll()} /> : null}
          </Row>
        </Card>
      </Section>
    </Screen>
  );
}
