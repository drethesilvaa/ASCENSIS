import { ACTIVITY_TYPES, encodePolyline, simplifyRoute } from '@ascensis/engine';
import { useT, dateLocale, tr } from '@/lib/i18n';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View } from 'react-native';
import { activityIcon, Button, Card, Chip, Dotted, Field, Icon, Notice, Row, Screen, Section, T, Text } from '@/components/ui';
import { SetsEditor } from '@/components/game/SetsEditor';
import { TemplateBar } from '@/components/game/TemplateBar';
import { RouteOutline } from '@/components/game/RouteMap';
import { activeSeconds, STALE_SESSION_MS, useLiveActivity } from '@/stores/liveActivity';
import { endLiveActivity, startLiveActivity, updateLiveActivity } from '@/services/liveActivity';
import { resumeRunTrackingIfPossible, startRunTracking, stopRunTracking } from '@/services/runTracking';
import { colors, space } from '@/theme';
import { formatDistance, formatPaceIn, useUnits } from '@/lib/units';
import { isWatchSport, watch, WATCH_SPORTS } from '../../../modules/ascensis-watch';

const QUICK_TYPES = ['strength_training', 'wod', 'bodyweight_training', 'core_training', 'running', 'cycling', 'swimming', 'bjj', 'martial_arts', 'football', 'basketball', 'mobility'];
const SET_TYPES = new Set(['strength_training', 'wod', 'bodyweight_training', 'core_training']);
/** Everything that can be timed live: types with a duration or sets (not sleep, meals, water or habits). */
const TIMED_TYPES = ACTIVITY_TYPES.filter((t) => t.key !== 'sleep' && (t.requiresDuration || t.fields.includes('sets')));

const ANDROID = Platform.OS === 'android';

/** What happens to a finished watch workout on its way into the log. */
const WATCH_IMPORT_TEXT: Record<'waiting' | 'imported' | 'not_connected' | 'not_found' | 'failed', string> = {
  waiting: ANDROID ? 'Adding it to your log from Health Connect…' : 'Adding it to your log from Apple Health…',
  imported: 'Added to your log.',
  not_connected: ANDROID ? 'Connect Health Connect in Settings to add watch workouts to your log.' : 'Connect Apple Health in Settings to add watch workouts to your log.',
  not_found: ANDROID ? 'Health Connect has not received it yet. It is added at the next sync.' : 'Apple Health has not received it yet. It is added at the next sync.',
  failed: 'It could not be added yet. It is added at the next sync.',
};

/** The watch texts name the devices: Apple Watch and iPhone, or a Wear OS watch and the phone, which saves it to Health Connect. */
const WATCH_TEXT = ANDROID
  ? {
      console: 'ASCENSIS / WEAR OS',
      watch: 'Wear OS watch',
      phone: 'Phone',
      waiting: 'Waiting for your watch.',
      stopFollowing: 'Stop following on this phone',
      saved: 'Saved to Health Connect',
      notSaved: 'This workout could not be saved to Health Connect yet',
      phoneHint: 'Your phone keeps the time and, for runs, the GPS route.',
      startFailed: 'Your watch could not start the workout.',
    }
  : {
      console: 'ASCENSIS / APPLE WATCH',
      watch: 'Apple Watch',
      phone: 'iPhone',
      waiting: 'Waiting for your Apple Watch.',
      stopFollowing: 'Stop following on iPhone',
      saved: 'Saved on your Apple Watch',
      notSaved: 'Your Apple Watch could not save this workout',
      phoneHint: 'Your iPhone keeps the time and, for runs, the GPS route.',
      startFailed: 'Your Apple Watch could not start the workout.',
    };

function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

function sessionDate(timestamp: number | null): string | undefined {
  if (!timestamp) return undefined;
  const date = new Date(timestamp);
  return `${date.toLocaleDateString(dateLocale(), { weekday: 'short', month: 'short', day: 'numeric' })} · Started ${date.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' })}`;
}

function SlideToFinish({ onFinish }: { onFinish: () => void }) {
  const { t } = useT();
  const [trackWidth, setTrackWidth] = useState(0);
  const offset = useMemo(() => new Animated.Value(0), []);
  const thumb = 60;
  const max = Math.max(0, trackWidth - thumb - 10);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderMove: (_, gesture) => offset.setValue(Math.max(0, Math.min(max, gesture.dx))),
    onPanResponderRelease: (_, gesture) => {
      if (max > 0 && gesture.dx >= max * 0.82) {
        Animated.timing(offset, { toValue: max, duration: 120, useNativeDriver: true }).start(onFinish);
      } else {
        Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 8 }).start();
      }
    },
    onPanResponderTerminate: () => Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start(),
  }), [max, offset, onFinish]);

  return (
    <View style={styles.sliderWrap}>
      <View style={styles.sliderTrack} onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}>
        <Text style={styles.sliderLabel}>{t('a.start.slide')}</Text>
        <Animated.View
          {...pan.panHandlers}
          accessible
          accessibilityRole="button"
          accessibilityLabel={t('a.start.finishSession')}
          accessibilityHint={t('a.start.finishHint')}
          accessibilityActions={[{ name: 'activate', label: t('a.start.finishSession') }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'activate') onFinish();
          }}
          style={[styles.sliderThumb, { transform: [{ translateX: offset }] }]}>
          <Icon name="chevronRight" size={28} color={colors.bg} />
        </Animated.View>
      </View>
    </View>
  );
}

export default function StartActivity() {
  const { t } = useT();
  const startedAt = useLiveActivity((state) => state.startedAt);
  const typeKey = useLiveActivity((state) => state.typeKey);
  const sets = useLiveActivity((state) => state.sets);
  const routeSamples = useLiveActivity((state) => state.routeSamples);
  const distanceM = useLiveActivity((state) => state.distanceM);
  const chooseType = useLiveActivity((state) => state.chooseType);
  const begin = useLiveActivity((state) => state.begin);
  const setSets = useLiveActivity((state) => state.setSets);
  const finishRun = useLiveActivity((state) => state.finishRun);
  const clear = useLiveActivity((state) => state.clear);
  const pausedAt = useLiveActivity((state) => state.pausedAt);
  const pausedMs = useLiveActivity((state) => state.pausedMs);
  const pause = useLiveActivity((state) => state.pause);
  const resume = useLiveActivity((state) => state.resume);
  const device = useLiveActivity((state) => state.device);
  const watchMetrics = useLiveActivity((state) => state.watchMetrics);
  const watchRoute = useLiveActivity((state) => state.watchRoute);
  const watchEnding = useLiveActivity((state) => state.watchEnding);
  const watchResult = useLiveActivity((state) => state.watchResult);
  const watchImport = useLiveActivity((state) => state.watchImport);
  const [watchAvailability, setWatchAvailability] = useState(() => watch.availability());
  useEffect(() => watch.subscribe((event) => {
    if (event.event === 'availability') setWatchAvailability(event);
  }), []);
  /** Where a new session is recorded; the watch is preferred once its app is installed. */
  const [recordOn, setRecordOn] = useState<'phone' | 'watch'>('watch');
  const [elapsed, setElapsed] = useState(() => activeSeconds({ startedAt, pausedAt, pausedMs }));
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  /** Rest between sets (A12): a template's own, else 90 s. */
  const [restSec, setRestSec] = useState(90);
  const [runError, setRunError] = useState<string | null>(null);
  const units = useUnits();
  const running = startedAt !== null;
  const paused = pausedAt !== null;
  const onWatch = running && device === 'watch';
  const canUseWatch = watchAvailability.installed && isWatchSport(typeKey);
  const startOn = canUseWatch ? recordOn : 'phone';
  useEffect(() => {
    if (running && device === 'phone' && typeKey === 'running' && !paused) void resumeRunTrackingIfPossible().catch(() => undefined);
  }, [running, device, typeKey, paused]);
  // Still running from a launch before the app was closed, likely forgotten.
  const [stale] = useState(() => !!startedAt && Date.now() - startedAt > STALE_SESSION_MS);
  const typeName = ACTIVITY_TYPES.find((type) => type.key === typeKey)?.name ?? t('a.start.activity');
  // The store keeps the distance as fixes arrive (same accuracy rule as the saved run, pauses not bridged).
  const gpsDistanceKm = typeKey === 'running' ? distanceM / 1000 : 0;
  const livePace = typeKey === 'running' ? formatPaceIn(gpsDistanceKm, elapsed, units.distance) : null;
  // Redrawing the outline on every fix is wasted work: refresh it every 10 points, from a simplified track.
  const routeStep = routeSamples.length < 2 ? -1 : Math.floor(routeSamples.length / 10);
  const liveRoute = useMemo(() => {
    if (routeStep < 0) return null;
    return encodePolyline(simplifyRoute(useLiveActivity.getState().routeSamples, 300));
  }, [routeStep]);
  const needle = search.trim().toLowerCase();
  const types = useMemo(() => {
    if (needle) return TIMED_TYPES.filter((t) => `${t.name} ${t.key}`.toLowerCase().includes(needle));
    if (showAll) return TIMED_TYPES;
    const quick = QUICK_TYPES.map((key) => TIMED_TYPES.find((type) => type.key === key)).filter((t) => t !== undefined);
    // Keep a type chosen from the full list visible after collapsing it.
    const chosen = TIMED_TYPES.find((t) => t.key === typeKey);
    return chosen && !quick.includes(chosen) ? [chosen, ...quick] : quick;
  }, [needle, showAll, typeKey]);

  useEffect(() => {
    if (!startedAt) return;
    const update = () => setElapsed(activeSeconds({ startedAt, pausedAt, pausedMs }));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [startedAt, pausedAt, pausedMs]);

  useEffect(() => {
    if (!startedAt) return;
    // The widget counts from a start instant; shift it by the paused time so it shows active time.
    const push = () => void updateLiveActivity({ activityName: paused ? `${tr(typeName)} (${tr('paused')})` : tr(typeName), startedAt: Date.now() - activeSeconds({ startedAt, pausedAt, pausedMs }) * 1000, setCount: sets.length });
    push();
    if (paused) return;
    const timer = setInterval(push, 1000);
    return () => clearInterval(timer);
  }, [sets.length, startedAt, typeName, paused, pausedAt, pausedMs]);

  const discard = () => {
    // The watch saves what it recorded to Health either way; ending it there stops the recording.
    if (onWatch) watch.end();
    endLiveActivity();
    clear();
    void stopRunTracking();
  };

  const togglePause = () => {
    if (onWatch) {
      // The watch confirms the change, which updates this screen.
      if (paused) watch.resume();
      else watch.pause();
      return;
    }
    if (paused) {
      resume();
      if (typeKey === 'running') void startRunTracking().catch(() => useLiveActivity.getState().pause());
    } else {
      pause();
      if (typeKey === 'running') void stopRunTracking();
    }
  };

  const finish = () => {
    if (!startedAt) return;
    if (onWatch) {
      // The watch saves the workout to Health; it is then imported, so there is no log form to fill.
      useLiveActivity.getState().setWatchEnding(true);
      watch.end();
      return;
    }
    const durationSec = Math.max(1, activeSeconds({ startedAt, pausedAt, pausedMs }));
    if (typeKey === 'running') finishRun();
    void stopRunTracking();
    router.replace({ pathname: `/log/${typeKey}`, params: { durationSec: String(durationSec), startedAt: new Date(startedAt).toISOString(), sets: sets.length ? JSON.stringify(sets) : undefined } });
    endLiveActivity();
    if (typeKey !== 'running') clear();
  };

  return (
    <Screen
      title={running ? typeName : t('a.start.title')}
      subtitle={running ? sessionDate(startedAt) : undefined}
      back="close"
      glow={false}
      footer={running ? (
        <View style={{ gap: space.sm }}>
          <SlideToFinish onFinish={finish} />
          <Row gap={space.sm} style={{ justifyContent: 'center' }}>
            <Button label={paused ? t('a.start.resume') : t('a.start.pause')} icon={paused ? 'run' : 'clock'} variant="secondary" small onPress={togglePause} />
            <Button label={t('a.start.finish')} icon="check" variant="secondary" small onPress={finish} />
          </Row>
        </View>
      ) : undefined}>
      {onWatch ? (
        <View style={styles.runConsole}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="label" color={colors.gold}>{WATCH_TEXT.console}</T>
            <T variant="label" color={paused ? colors.textMuted : colors.gold}>{watchEnding ? 'SAVING' : paused ? 'PAUSED' : 'RECORDING'}</T>
          </Row>
          <T variant="label" color={colors.textMuted} style={styles.consoleKicker}>TIME</T>
          <T variant="number" color={colors.text} style={styles.consoleClock}>{clock(elapsed)}</T>
          <View style={styles.consoleRule} />
          {watchMetrics ? (
            <>
            <Row align="stretch" gap={0} style={styles.consoleStats}>
              <View style={styles.consoleStat}><T variant="label" color={colors.textMuted}>HEART RATE</T><T variant="heading" color={colors.text} style={styles.consoleValue}>{watchMetrics.heartRate > 0 ? `${Math.round(watchMetrics.heartRate)} bpm` : '—'}</T></View>
              {watchMetrics.tracksDistance ? (
                <>
                  <View style={styles.consoleStat}><T variant="label" color={colors.textMuted}>DISTANCE</T><T variant="heading" color={colors.text} style={styles.consoleValue}>{formatDistance(watchMetrics.distanceM / 1000, units.distance, 2)}</T></View>
                  <View style={styles.consoleStat}><T variant="label" color={colors.textMuted}>PACE</T><T variant="heading" color={colors.text} style={styles.consoleValue}>{formatPaceIn(watchMetrics.distanceM / 1000, elapsed, units.distance) ?? '—'}</T></View>
                </>
              ) : (
                <View style={styles.consoleStat}><T variant="label" color={colors.textMuted}>CALORIES</T><T variant="heading" color={colors.text} style={styles.consoleValue}>{`${Math.round(watchMetrics.energyKcal)} kcal`}</T></View>
              )}
            </Row>
            {/* The watch sends its route every few seconds; indoor sessions have none. */}
            {watchMetrics.tracksDistance && watchRoute ? <View style={styles.consoleRoute}><RouteOutline route={watchRoute} height={156} label={tr('Live route')} background={colors.surfaceSunken} stroke={colors.gold} /></View> : null}
            </>
          ) : (
            <View style={{ marginTop: space.lg }}>
              <T variant="small" color={colors.textMuted}>{WATCH_TEXT.waiting}</T>
              <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>If the workout does not start, open Ascensis on your watch.</T>
              {/* If this phone lost the session (app closed while the watch finished), let the athlete let go of it. */}
              <Button label={tr(WATCH_TEXT.stopFollowing)} variant="ghost" small onPress={() => { endLiveActivity(); clear(); }} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
            </View>
          )}
        </View>
      ) : running && typeKey === 'running' ? (
        <View style={styles.runConsole}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="label" color={colors.gold}>ASCENSIS / LIVE RUN</T>
            <T variant="label" color={paused ? colors.textMuted : colors.gold}>{paused ? 'PAUSED' : 'RECORDING'}</T>
          </Row>
          <T variant="label" color={colors.textMuted} style={styles.consoleKicker}>TIME</T>
          <T variant="number" color={colors.text} style={styles.consoleClock}>{clock(elapsed)}</T>
          <View style={styles.consoleRule} />
          <Row align="stretch" gap={0} style={styles.consoleStats}>
            <View style={styles.consoleStat}><T variant="label" color={colors.textMuted}>PACE</T><T variant="heading" color={colors.text} style={styles.consoleValue}>{livePace ?? '—'}</T></View>
            <View style={styles.consoleStat}><T variant="label" color={colors.textMuted}>DISTANCE</T><T variant="heading" color={colors.text} style={styles.consoleValue}>{formatDistance(gpsDistanceKm, units.distance, 2)}</T></View>
          </Row>
          {liveRoute ? <View style={styles.consoleRoute}><RouteOutline route={liveRoute} height={156} label={tr('Live route')} background={colors.surfaceSunken} stroke={colors.gold} /></View> : <T variant="small" color={colors.textMuted} style={{ marginTop: space.lg }}>Waiting for a location signal.</T>}
        </View>
      ) : (
        <Card accent={running ? colors.gold : colors.line} style={styles.timerCard}>
          <View style={[styles.timerIcon, running ? { backgroundColor: colors.goldSoft } : null]}>
            <Icon name={activityIcon(typeKey)} size={24} color={running ? colors.gold : colors.textMuted} />
          </View>
          <View style={styles.timerCopy}>
            <T variant="number" color={running ? colors.text : colors.textMuted} style={styles.timer}>{clock(elapsed)}</T>
            <T variant="small" color={colors.textMuted} accessibilityLiveRegion="polite">{running ? (paused ? t('a.start.paused') : t('a.start.inProgress')) : t('a.start.choose')}</T>
          </View>
          {running ? <T variant="label" color={paused ? colors.textMuted : colors.gold}>{paused ? 'PAUSED' : 'LIVE'}</T> : null}
        </Card>
      )}
      {running && stale ? (
        <Notice tone="warning" title={t('a.start.staleTitle')}>
          <View>
            <T variant="small" color={colors.text}>{t('a.start.staleBody', { when: sessionDate(startedAt)?.split(' · ')[0] ?? '' })}</T>
            <Button label={t('a.start.discard')} variant="ghost" small onPress={discard} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
          </View>
        </Notice>
      ) : null}

      {!running && watchResult ? (
        <View style={{ marginTop: space.lg }}>
          <Notice tone={watchResult.saved ? 'success' : 'warning'} title={tr(watchResult.saved ? WATCH_TEXT.saved : WATCH_TEXT.notSaved)}>
            <View>
              <T variant="small" color={colors.text}>
                <Dotted parts={[
                  clock(Math.round(watchResult.durationSec)),
                  watchResult.distanceM > 0 ? formatDistance(watchResult.distanceM / 1000, units.distance, 2) : null,
                  watchResult.averageHeartRate ? `${Math.round(watchResult.averageHeartRate)} bpm` : null,
                ]} />
              </T>
              {watchImport ? <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{WATCH_IMPORT_TEXT[watchImport]}</T> : null}
              <Button label={tr('Done')} variant="ghost" small onPress={() => useLiveActivity.getState().dismissWatchResult()} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
            </View>
          </Notice>
        </View>
      ) : null}

      {!running ? (
        <>
          <Section title={t('a.start.type')} style={{ marginTop: space.xl }}>
            <Field label={t('a.start.search')} value={search} onChangeText={setSearch} placeholder={t('a.start.searchPlaceholder')} autoCorrect={false} returnKeyType="search" />
            <View style={styles.grid}>
              {types.map((type) => <Chip key={type.key} label={type.name} icon={activityIcon(type.key)} selected={type.key === typeKey} onPress={() => chooseType(type.key)} />)}
            </View>
            {types.length === 0 ? <T variant="small" style={{ marginTop: space.sm }}>{t('a.start.noMatch', { search })}</T> : null}
            {!needle ? <Button label={showAll ? t('a.start.showFewer') : t('a.start.showAll', { count: TIMED_TYPES.length })} variant="ghost" small icon={showAll ? 'close' : 'chevronDown'} onPress={() => setShowAll(!showAll)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
          </Section>
          {canUseWatch ? (
            <Section title="Record on" style={{ marginTop: space.lg }}>
              <View style={styles.grid}>
                <Chip label={WATCH_TEXT.watch} icon="heart" selected={startOn === 'watch'} onPress={() => setRecordOn('watch')} />
                <Chip label={WATCH_TEXT.phone} icon={activityIcon(typeKey)} selected={startOn === 'phone'} onPress={() => setRecordOn('phone')} />
              </View>
              <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>
                {startOn === 'watch' ? 'Your watch records heart rate, distance and route; follow it live here.' : WATCH_TEXT.phoneHint}
              </T>
            </Section>
          ) : null}
          {runError ? <View style={{ marginTop: space.md }}><Notice tone="danger">{runError}</Notice></View> : null}
          <Button label={t('a.start.begin', { name: typeName.toLowerCase() })} onPress={() => {
            setRunError(null);
            setElapsed(0);
            if (startOn === 'watch' && isWatchSport(typeKey)) {
              useLiveActivity.getState().beginOnWatch(typeKey);
              // Distance sports start outdoors so the watch records a route; the lock-screen activity starts once the watch answers.
              watch.start(typeKey, WATCH_SPORTS[typeKey].tracksDistance).catch((error: unknown) => {
                setRunError(error instanceof Error ? error.message : tr(WATCH_TEXT.startFailed));
                useLiveActivity.getState().clear();
              });
              return;
            }
            begin();
            void (typeKey === 'running' ? startRunTracking().catch((error: unknown) => {
              setRunError(error instanceof Error ? error.message : tr('Location access could not be started.'));
              useLiveActivity.getState().clear();
            }) : Promise.resolve()).then(() => {
              if (useLiveActivity.getState().startedAt) void startLiveActivity({ activityName: tr(typeName), startedAt: Date.now(), setCount: 0 });
            });
          }} icon="run" style={{ marginTop: space.xl }} />
          <T variant="tiny" color={colors.textMuted} center style={{ marginTop: space.md }}>{t('a.start.beginNote')}</T>
        </>
      ) : onWatch ? (
        <T variant="lore" center style={{ marginTop: space.xl }}>Your watch is recording. Pause, resume or finish from here or on your wrist.</T>
      ) : (
        <>
          {SET_TYPES.has(typeKey) ? (
            <View style={{ marginTop: space.xl }}>
              {sets.length === 0 ? <TemplateBar typeKey={typeKey} sets={sets} onApply={(next, template) => { setSets(next); setRestSec(template.restSec ?? 90); }} /> : null}
              <SetsEditor sets={sets} onChange={setSets} bodyweightOnly={typeKey === 'bodyweight_training'} compactPicker restSec={restSec} />
              <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('a.start.rest', { sec: restSec })}</T>
            </View>
          ) : (
            <T variant="lore" center style={{ marginTop: space.xl }}>{t('a.start.lore')}</T>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  timerAction: { position: 'absolute', right: 8, top: 4 },
  timerCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.lg, paddingHorizontal: space.lg },
  timerIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  timerCopy: { flex: 1, marginLeft: space.md },
  timer: { fontSize: 40, lineHeight: 44, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sliderWrap: { width: '100%', alignItems: 'center' },
  sliderTrack: { width: 230, height: 70, borderRadius: 35, paddingLeft: 60, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.goldDeep, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  sliderLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  sliderThumb: { position: 'absolute', left: 5, width: 60, height: 60, borderRadius: 30, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  runConsole: { padding: space.xl, backgroundColor: colors.bgDeep, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
  consoleKicker: { marginTop: space.xxl, textAlign: 'center' },
  consoleClock: { marginTop: space.xs, fontSize: 58, lineHeight: 64, textAlign: 'center', fontVariant: ['tabular-nums'] },
  consoleRule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginTop: space.xl },
  consoleStats: { marginTop: space.lg },
  consoleStat: { flex: 1, paddingHorizontal: space.md, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.lineStrong },
  consoleValue: { marginTop: space.xs, fontVariant: ['tabular-nums'] },
  consoleRoute: { marginTop: space.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
});
