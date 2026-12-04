import * as Device from 'expo-device';
import { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { Button, Icon, Notice, T } from '@/components/ui';
import { checkVerdict, guidePackages, suggestGuide, thirdPartyNote, WATCH_GUIDES, type WatchGuide } from '@/lib/watchGuides';
import { formatDate } from '@/lib/format';
import { connectHealth } from '@/services/health/autoSync';
import { scheduleBackgroundHealthSync } from '@/services/health/backgroundSync';
import { healthProvider } from '@/services/health/provider';
import type { HealthCheck } from '@/services/health/types';
import { track } from '@/services/monitoring';
import { colors, radius, space } from '@/theme';
import { installedApps, openApp } from '../../../modules/ascensis-apps';
import { IntroCard, IntroPage, IntroRow, IntroSteps, IntroTitle } from './introParts';

export type ConnectPhase = 'choose' | 'phone' | 'steps' | 'result';

/** What the step remembers. The introduction holds it, because each phase and page is mounted afresh. */
export interface ConnectState {
  phase: ConnectPhase;
  chosen: string | null;
  check: HealthCheck | null;
  appleConnected: boolean;
}

export const CONNECT_START: ConnectState = { phase: 'choose', chosen: null, check: null, appleConnected: false };

interface Props {
  state: ConnectState;
  update: (patch: Partial<ConnectState>) => void;
  /** Move on to the next page of the introduction. */
  onDone: () => void;
  onConnected: () => void;
}

/** The introduction's "bring your workouts in" page. Each phone hears only about its own health app. */
export function IntroConnect(props: Props) {
  return Platform.OS === 'ios' ? <AppleConnect {...props} /> : <AndroidConnect {...props} />;
}

function AppleConnect({ state, update, onDone, onConnected }: Props) {
  const [busy, setBusy] = useState(false);
  const connected = state.appleConnected;
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const availability = await healthProvider.availability();
      if (!availability.available) setError(availability.reason ?? 'Health data is not available on this device.');
      else if (await connectHealth()) {
        update({ appleConnected: true });
        onConnected();
        await scheduleBackgroundHealthSync();
      } else setError('Apple Health was not connected. You can try again in Settings, under Health data.');
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };

  return (
    <IntroPage
      footer={connected ? <Button label="Continue" onPress={onDone} /> : (
        <>
          <Button label="Connect Apple Health" loading={busy} onPress={() => void connect()} />
          <Button label="Do this later" variant="ghost" disabled={busy} onPress={onDone} />
        </>
      )}>
      <IntroTitle title="Bring your workouts in" body="Connect Apple Health and what you record shows up in Ascensis." />
      <IntroRow icon="clock" title="With Apple Watch" body="Your watch workouts come in by themselves." />
      <IntroRow icon="run" title="Only your iPhone" body="Steps come from Apple Health. Record workouts live in Ascensis." />
      <IntroRow icon="link" title="Other watches and apps" body="Turn on Apple Health inside them." />
      {connected ? <Notice tone="success">Apple Health is connected.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </IntroPage>
  );
}

function AndroidConnect({ state, update, onDone, onConnected }: Props) {
  const { phase, chosen, check } = state;
  const setPhase = (next: ConnectPhase) => update({ phase: next });
  const [installed, setInstalled] = useState(() => installedApps(guidePackages()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Coming back from another app or the Play Store: see what changed there.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setInstalled(installedApps(guidePackages()));
    });
    return () => sub.remove();
  }, []);

  const guide = WATCH_GUIDES.find((g) => g.id === (chosen ?? suggestGuide(installed, Device.manufacturer)))!;
  const open = (packageName: string) => void openApp(packageName).catch((e) => setError(errorMessage(e)));

  const runCheck = async () => {
    setBusy(true);
    setError(null);
    try {
      const availability = await healthProvider.availability();
      if (!availability.available) setError(availability.reason ?? 'Health Connect is not available on this device.');
      else {
        // Asks for access if needed and imports the last 30 days; then look at what is there.
        if (await connectHealth()) {
          onConnected();
          await scheduleBackgroundHealthSync();
        }
        const result = await healthProvider.check!();
        track('health_checked', { watch: guide.id, allowed: result.exerciseAllowed, workouts: result.workouts });
        update({ check: result, phase: 'result' });
      }
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };

  const problem = error ? <Notice tone="danger">{error}</Notice> : null;
  const later = <Button label="Do this later" variant="ghost" disabled={busy} onPress={onDone} />;

  if (phase === 'choose') {
    const found = guide.app && installed.includes(guide.app.packageName) ? guide.app.name : null;
    return (
      <IntroPage footer={<><Button label="Continue" onPress={() => { setError(null); setPhase(guide.id === 'phone' ? 'phone' : 'steps'); }} />{later}</>}>
        <IntroTitle title="Bring your workouts in" body="What do you record with?" />
        {found ? <T variant="body" color={colors.gold}>{`We found ${found} on this phone.`}</T> : null}
        <View style={styles.grid}>
          {WATCH_GUIDES.map((g: WatchGuide) => (
            <Pressable key={g.id} accessibilityRole="radio" accessibilityState={{ selected: g.id === guide.id }} onPress={() => update({ chosen: g.id })} style={[styles.tile, g.id === guide.id ? styles.tileOn : null]}>
              <Icon name={g.id === 'phone' ? 'run' : g.id === 'other' ? 'link' : 'clock'} size={22} color={colors.gold} />
              <T variant="bodyStrong" style={{ flex: 1 }}>{g.label}</T>
            </Pressable>
          ))}
        </View>
      </IntroPage>
    );
  }

  if (phase === 'phone') {
    return (
      <IntroPage footer={<><Button label="I will record in Ascensis" onPress={onDone} /><Button label="Connect another app" variant="secondary" onPress={() => setPhase('steps')} /></>}>
        <IntroTitle title="No watch? Your phone is enough" body="Choose how you want to record." />
        <IntroCard>
          <IntroRow icon="clock" title="Record in Ascensis" body="Time, distance and route with GPS. Nothing to connect." />
          <IntroRow icon="link" title="In another app" body="Strava or Samsung Health, through Health Connect." />
        </IntroCard>
      </IntroPage>
    );
  }

  const routes = guide.routes.filter((route) => !route.record);
  const openButtons = routes.flatMap((route) => route.apps).filter((app, i, all) => all.indexOf(app) === i);

  if (phase === 'steps') {
    const privacy = thirdPartyNote(guide);
    return (
      <IntroPage footer={<><Button label="Done, check the connection" loading={busy} onPress={() => void runCheck()} />{later}</>}>
        <IntroTitle title="Connect your app" body="Follow the steps, then come back here." />
        {guide.notice && guide.id !== 'phone' ? <Notice>{guide.notice}</Notice> : null}
        {routes.map((route, index) => (
          <IntroCard key={`${guide.id}-${index}`}>
            {route.title ? <T variant="heading">{route.title}</T> : null}
            {route.note ? <T variant="body" color={colors.textMuted}>{route.note}</T> : null}
            <IntroSteps steps={route.steps} />
            {route.apps.map((app) => (
              <Button key={app.packageName} variant="secondary" label={installed.includes(app.packageName) ? `Open the ${app.name} app` : `Get ${app.name} from the store`} onPress={() => open(app.packageName)} />
            ))}
          </IntroCard>
        ))}
        {privacy ? <T variant="small">{privacy}</T> : null}
        <T variant="small">Menu names can differ between app versions.</T>
        {problem}
      </IntroPage>
    );
  }

  const verdict = checkVerdict(check ?? { exerciseAllowed: false, workouts: 0, sources: [] });
  const ok = verdict.tone === 'success';
  return (
    <IntroPage
      footer={ok ? <Button label="Continue" onPress={onDone} /> : (
        <>
          <Button label="Check again" loading={busy} onPress={() => void runCheck()} />
          <Button label="Continue and sort this out later" variant="ghost" disabled={busy} onPress={onDone} />
        </>
      )}>
      <View style={[styles.badge, { alignSelf: 'center' }]}><Icon name={ok ? 'check' : 'warning'} size={44} color={ok ? colors.success : colors.warning} /></View>
      <IntroTitle title={verdict.title} body={verdict.body} />
      {ok ? (
        <IntroCard>
          <T variant="body">Ascensis has read them. New ones may wait for your review before they count.</T>
          {check?.newest ? <T variant="body" color={colors.textMuted}>{`Latest workout: ${formatDate(check.newest)}`}</T> : null}
        </IntroCard>
      ) : (
        <IntroCard>
          <IntroSteps steps={['In Health Connect, check that your app may write exercise and Ascensis may read it.', 'Record a 10-minute walk.', 'Open the app that recorded it so it syncs.']} />
          <Button label="Open Health Connect" variant="secondary" onPress={() => healthProvider.openSettings?.()} />
          {openButtons.map((app) => (
            <Button key={app.packageName} variant="secondary" label={installed.includes(app.packageName) ? `Open the ${app.name} app` : `Get ${app.name} from the store`} onPress={() => open(app.packageName)} />
          ))}
        </IntroCard>
      )}
      {problem}
    </IntroPage>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexBasis: '47%', flexGrow: 1, minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.surface },
  tileOn: { backgroundColor: colors.surfaceRaised, borderColor: colors.gold },
  badge: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
