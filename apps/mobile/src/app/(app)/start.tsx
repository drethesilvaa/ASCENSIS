import { ACTIVITY_TYPES, encodePolyline, hasStartCountdown, simplifyRoute, START_COUNTDOWN_SEC } from '@ascensis/engine';
import * as Haptics from 'expo-haptics';
import Reanimated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useT, dateLocale, tr } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { activityIcon, Button, Chip, Dotted, Field, Icon, motion, Notice, Row, Screen, Section, Segmented, T, Text } from '@/components/ui';
import { sportHeader } from '@/components/art/sportHeaders';
import { useGpsReadiness, type GpsReadiness } from '@/lib/gpsReadiness';
import { loadRecordOn, saveRecordOn, type RecordOn } from '@/lib/recordOn';
import { adjustRest, SetsEditor, type RestState } from '@/components/game/SetsEditor';
import { LiveSession, MetricGrid, splitUnit, type LiveStatus, type RingProgress } from '@/components/live/LiveSession';
import { TemplateBar } from '@/components/game/TemplateBar';
import { RouteOutline } from '@/components/game/RouteMap';
import { activeSeconds, SPEED_TYPES, STALE_SESSION_MS, tracksPhoneGps, useLiveActivity, type LiveTarget } from '@/stores/liveActivity';
import { endLiveActivity, startLiveActivity, updateLiveActivity } from '@/services/liveActivity';
import { resumeRunTrackingIfPossible, startRunTracking, stopRunTracking } from '@/services/runTracking';
import { colors, isDark, space } from '@/theme';
import { formatDistance, formatElevation, formatPaceIn, formatSpeedIn, parseDistance, useUnits, type DistanceUnit } from '@/lib/units';
import { useSavedRoutes } from '@/api/routes';
import { useActivities } from '@/api/hooks';
import { lastSessionOf, noRouteLabel, recentFirst, recentSportKeys } from '@/lib/recentSports';
import { isWatchSport, watch, WATCH_SPORTS } from '../../../modules/ascensis-watch';

const QUICK_TYPES = ['strength_training', 'wod', 'bodyweight_training', 'core_training', 'running', 'cycling', 'swimming', 'bjj', 'martial_arts', 'football', 'basketball', 'mobility'];
/** How many sports the start screen shows before "All sports". */
const QUICK_SIZE = 7;
const WATCH_QUIET_MS = 20_000;
const SET_TYPES = new Set(['strength_training', 'wod', 'bodyweight_training', 'core_training', 'seated_strength']);
/** Everything that can be timed live: types with a duration or sets (not sleep, meals, water or habits). */
const TIMED_TYPES = ACTIVITY_TYPES.filter((t) => t.key !== 'sleep' && (t.requiresDuration || t.fields.includes('sets')));

const ANDROID = Platform.OS === 'android';

/** What happens to a finished watch workout on its way into the log. */
const FOOT = ['running', 'walking', 'hiking', 'wheelchair_racing'];
/** A route saved from a hike can be run, and the other way round; other sports keep to their own routes. */
const sameRouteFamily = (a: string, b: string) => a === b || (FOOT.includes(a) && FOOT.includes(b));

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
      phoneHint: 'Your phone keeps the time and, for distance sports, the GPS route.',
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
      phoneHint: 'Your iPhone keeps the time and, for distance sports, the GPS route.',
      startFailed: 'Your Apple Watch could not start the workout.',
    };

/** Targets offered before the start: round numbers in the athlete's own unit, longer for rides. */
function targetChoicesFor(typeKey: string, distanceCapable: boolean, unit: DistanceUnit): LiveTarget[] {
  const times: LiveTarget[] = [30, 45, 60].map((minutes) => ({ kind: 'time', minutes }));
  if (!distanceCapable) return times;
  const rides = SPEED_TYPES.includes(typeKey);
  const steps = unit === 'mi' ? (rides ? [10, 25] : [3, 6]) : rides ? [20, 40] : [5, 10];
  return [...steps.map((value): LiveTarget => ({ kind: 'distance', km: parseDistance(value, unit) })), ...times];
}
const targetKey = (target: LiveTarget) => (target.kind === 'time' ? `t${target.minutes}` : `d${target.km}`);
const targetLabel = (target: LiveTarget, unit: DistanceUnit) =>
  target.kind === 'time' ? tr('{minutes} min', { minutes: target.minutes }) : formatDistance(target.km, unit, 0);

/** The line under the start button: whether GPS (or the watch) is ready to record. */
function readinessText(readiness: GpsReadiness): { text: string; tone: string } | null {
  switch (readiness.state) {
    case 'ready': return { text: tr('GPS ready ±{meters} m', { meters: readiness.accuracyM }), tone: colors.success };
    case 'searching': return { text: tr('Finding GPS…'), tone: colors.gold };
    case 'ask': return { text: tr('Location access is asked when you start'), tone: colors.textMuted };
    case 'denied': return { text: tr('Location is off for Ascensis: no route this time'), tone: colors.danger };
    case 'off': return { text: tr('Location services are off: no route this time'), tone: colors.danger };
    default: return null;
  }
}

/** The readiness dot: breathes while GPS is searching, pops in when its state changes; still with reduce motion. */
function ReadyDot({ tone, searching }: { tone: string; searching: boolean }) {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (searching && !reduceMotion) {
      opacity.set(withRepeat(withSequence(withTiming(0.3, { duration: 700 }), withTiming(1, { duration: 700 })), -1));
    } else {
      cancelAnimation(opacity);
      opacity.set(1);
    }
  }, [searching, reduceMotion, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Reanimated.View key={tone} entering={motion.pop} style={[styles.readyDot, { backgroundColor: tone }, style]} />;
}

/** Progress toward the target set before the start, for the ring and the line under it. */
function targetStatus(target: LiveTarget, elapsed: number, distanceKm: number, unit: DistanceUnit): { share: number; reached: boolean; left: string } {
  const goal = target.kind === 'time' ? target.minutes * 60 : target.km;
  const done = target.kind === 'time' ? elapsed : distanceKm;
  const share = goal > 0 ? Math.min(1, done / goal) : 0;
  const left = target.kind === 'time'
    ? tr('{time} left', { time: clock(Math.max(0, goal - done)) })
    : tr('{distance} to go', { distance: formatDistance(Math.max(0, goal - done), unit, 2) });
  return { share, reached: share >= 1, left };
}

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
  const thumb = 48;
  const max = Math.max(0, trackWidth - thumb - 12);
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
          <Icon name="chevronRight" size={24} color={colors.textInverse} />
        </Animated.View>
      </View>
    </View>
  );
}

/** The route drawn so far, with where it started and where the athlete is. */
function RouteTraceCard({ liveRoute, distanceKm, units }: { liveRoute: string | null; distanceKm: number; units: ReturnType<typeof useUnits> }) {
  return (
    <View style={styles.routeCard}>
      <View style={styles.routeHeader}>
        <T variant="label" color={colors.lume}>ROUTE TRACE</T>
        <T variant="bodyStrong" color={colors.text} style={{ fontVariant: ['tabular-nums'] }}>{formatDistance(distanceKm, units.distance, 2)}</T>
      </View>
      <View style={styles.routeCanvas}>
        {liveRoute ? <RouteOutline route={liveRoute} height={142} label={tr('Live route trace')} background="transparent" stroke={colors.gold} strokeWidth={3} /> : (
          <View style={styles.routeWaiting}><T variant="tiny" color={colors.textMuted}>Waiting for GPS trace</T></View>
        )}
      </View>
      <Row gap={space.lg} style={{ marginTop: space.sm }}>
        <Row gap={6}><View style={[styles.routeMarker, { backgroundColor: colors.success }]} /><T variant="tiny" color={colors.textMuted}>START</T></Row>
        <Row gap={6}><View style={[styles.routeMarker, { backgroundColor: colors.gold }]} /><T variant="tiny" color={colors.textMuted}>CURRENT POSITION</T></Row>
      </Row>
    </View>
  );
}

/** Heart-rate zone from the watch: five segments, the current one in gold. */
function ZoneCard({ heartRate }: { heartRate: number }) {
  const hasHeartRate = heartRate > 0;
  const zone = !hasHeartRate ? 0 : heartRate < 120 ? 1 : heartRate < 140 ? 2 : heartRate < 160 ? 3 : heartRate < 175 ? 4 : 5;
  const zoneDescription = zone === 1 ? 'easy effort' : zone === 2 ? 'steady effort' : zone === 3 ? 'tempo effort' : zone === 4 ? 'hard effort' : zone === 5 ? 'peak effort' : 'waiting for heart rate';
  return (
    <View style={styles.zoneCard} accessible accessibilityLabel={hasHeartRate ? `${tr('Heart-rate zone')} ${zone} / 5` : undefined}>
      <View style={styles.zoneHeader}>
        <View><T variant="label" color={colors.lume}>HEART-RATE ZONE</T><T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{zoneDescription}</T></View>
        <T variant="numberSmall" color={colors.text}>{hasHeartRate ? `${Math.round(heartRate)}` : '—'}<T variant="tiny" color={colors.textMuted}> BPM</T></T>
      </View>
      <View style={styles.zoneSegments}>{[1, 2, 3, 4, 5].map((item) => <View key={item} style={[styles.zoneSegment, { backgroundColor: item === zone ? colors.gold : colors.lumeSoft }]} />)}</View>
      <View style={styles.zoneScale}><T variant="tiny" color={colors.textMuted}>Z1 · EASY</T><T variant="tiny" color={colors.textMuted}>Z5 · PEAK</T></View>
    </View>
  );
}

export default function StartActivity() {
  const { t } = useT();
  const startedAt = useLiveActivity((state) => state.startedAt);
  const liveTarget = useLiveActivity((state) => state.target ?? null);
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
  const watchLiveRoute = useLiveActivity((state) => state.watchLiveRoute);
  const watchEnding = useLiveActivity((state) => state.watchEnding);
  const watchResult = useLiveActivity((state) => state.watchResult);
  const watchImport = useLiveActivity((state) => state.watchImport);
  const [watchAvailability, setWatchAvailability] = useState(() => watch.availability());
  useEffect(() => watch.subscribe((event) => {
    if (event.event === 'availability') setWatchAvailability(event);
  }), []);
  /** Where a new session is recorded; the watch is preferred once its app is installed. */
  // Remembered per sport: a runner may run with the watch and lift with the phone.
  const [recordChoices, setRecordChoices] = useState<Record<string, RecordOn>>(() => loadRecordOn());
  const recordOn: RecordOn = recordChoices[typeKey] ?? 'watch';
  const setRecordOn = (value: RecordOn) => {
    const next = { ...recordChoices, [typeKey]: value };
    setRecordChoices(next);
    saveRecordOn(next);
  };
  const [target, setTarget] = useState<LiveTarget | null>(null);
  const [elapsed, setElapsed] = useState(() => activeSeconds({ startedAt, pausedAt, pausedMs }));
  const [search, setSearch] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  /** Rest between sets (A12): a template's own, else 90 s. */
  const [restSec, setRestSec] = useState(90);
  const [runError, setRunError] = useState<string | null>(null);
  const units = useUnits();
  const running = startedAt !== null;
  const paused = pausedAt !== null;
  const onWatch = running && device === 'watch';
  const canUseWatch = watchAvailability.installed && isWatchSport(typeKey);
  const startOn = canUseWatch ? recordOn : 'phone';
  // Saved routes the session can follow: the watch guides any distance sport, the phone records runs, walks and rides.
  const { route: routeParam, type: typeParam } = useLocalSearchParams<{ route?: string; type?: string }>();
  const [routeId, setRouteId] = useState<string | null>(routeParam ?? null);
  // "Run it again" from a saved route opens here with its sport picked.
  useEffect(() => {
    if (typeParam && !useLiveActivity.getState().startedAt && ACTIVITY_TYPES.some((x) => x.key === typeParam)) useLiveActivity.getState().chooseType(typeParam);
  }, [typeParam]);
  const routeCapable = startOn === 'watch' ? isWatchSport(typeKey) && WATCH_SPORTS[typeKey].tracksDistance : tracksPhoneGps(typeKey);
  const savedRoutes = useSavedRoutes(routeCapable);
  const routeChoices = useMemo(() => (savedRoutes.data?.items ?? []).filter((r) => sameRouteFamily(r.typeKey, typeKey)), [savedRoutes.data, typeKey]);
  const chosenRoute = routeCapable ? routeChoices.find((r) => r.id === routeId) ?? null : null;
  useEffect(() => {
    if (running && device === 'phone' && tracksPhoneGps(typeKey) && !paused) void resumeRunTrackingIfPossible().catch(() => undefined);
  }, [running, device, typeKey, paused]);
  // Still running from a launch before the app was closed, likely forgotten.
  const [stale] = useState(() => !!startedAt && Date.now() - startedAt > STALE_SESSION_MS);
  const typeName = ACTIVITY_TYPES.find((type) => type.key === typeKey)?.name ?? t('a.start.activity');
  // Timed from the first second (runs, rides, intervals…): 3 · 2 · 1 first, so the clock starts on "go".
  const countsDown = hasStartCountdown(typeKey);
  const [countdown, setCountdown] = useState<number | null>(null);
  const startNow = () => {
    const startTarget = target && (target.kind === 'time' || routeCapable) ? target : null;
    setRunError(null);
    setElapsed(0);
    if (startOn === 'watch' && isWatchSport(typeKey)) {
      useLiveActivity.getState().beginOnWatch(typeKey, startTarget);
      // Distance sports start outdoors so the watch records a route; the lock-screen activity starts once the watch answers.
      watch.start(typeKey, WATCH_SPORTS[typeKey].tracksDistance, chosenRoute?.id ?? null).catch((error: unknown) => {
        setRunError(error instanceof Error ? error.message : tr(WATCH_TEXT.startFailed));
        useLiveActivity.getState().clear();
      });
      return;
    }
    begin(chosenRoute?.id ?? null, startTarget);
    void (tracksPhoneGps(typeKey) ? startRunTracking().catch((error: unknown) => {
      setRunError(error instanceof Error ? error.message : tr('Location access could not be started.'));
      useLiveActivity.getState().clear();
    }) : Promise.resolve()).then(() => {
      if (useLiveActivity.getState().startedAt) void startLiveActivity({ activityName: tr(typeName), startedAt: Date.now(), setCount: 0 });
    });
  };
  /** The count reached zero (or the athlete tapped to go now). */
  const go = () => {
    setCountdown(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    startNow();
  };
  useEffect(() => {
    if (countdown === null) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    const timer = setTimeout(() => (countdown <= 1 ? go() : setCountdown(countdown - 1)), 1000);
    return () => clearTimeout(timer);
    // go/startNow read the current choices when the count ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);
  // The store keeps the distance as fixes arrive (same accuracy rule as the saved run, pauses not bridged).
  const gpsDistanceKm = tracksPhoneGps(typeKey) ? distanceM / 1000 : 0;
  // Rides (bike and handbike) read as speed; runs, walks and pushes as pace.
  const rides = SPEED_TYPES.includes(typeKey);
  const rate = (km: number) => (rides ? formatSpeedIn(km, elapsed, units.distance) : formatPaceIn(km, elapsed, units.distance));
  const rateLabel = rides ? 'AVERAGE SPEED' : 'AVERAGE PACE';
  const livePace = tracksPhoneGps(typeKey) ? rate(gpsDistanceKm) : null;
  // Redrawing the outline on every fix is wasted work: refresh it every 10 points, from a simplified track.
  const routeStep = routeSamples.length < 2 ? -1 : Math.floor(routeSamples.length / 10);
  const liveRoute = useMemo(() => {
    if (routeStep < 0) return null;
    return encodePolyline(simplifyRoute(useLiveActivity.getState().routeSamples, 300));
  }, [routeStep]);
  const needle = search.trim().toLowerCase();
  // The sports this athlete practised most recently come first, then the usual picks.
  const log = useActivities();
  const recentKeys = useMemo(() => recentSportKeys(log.data?.items ?? [], (key) => TIMED_TYPES.some((t) => t.key === key)), [log.data]);
  // Open on the sport practised last, unless the athlete already picked one or came with a sport in the link.
  const picked = useRef(false);
  useEffect(() => {
    const last = recentKeys[0];
    if (picked.current || typeParam || !last || useLiveActivity.getState().startedAt) return;
    picked.current = true;
    useLiveActivity.getState().chooseType(last);
  }, [recentKeys, typeParam]);
  // The sheet with every sport: recent first, then the rest; search filters it.
  const sheetTypes = useMemo(() => {
    if (needle) return TIMED_TYPES.filter((t) => `${t.name} ${tr(t.name)} ${t.key}`.toLowerCase().includes(needle));
    const recent = recentKeys.map((key) => TIMED_TYPES.find((type) => type.key === key)).filter((t) => t !== undefined);
    return [...recent, ...TIMED_TYPES.filter((t) => !recentKeys.includes(t.key))];
  }, [needle, recentKeys]);
  const types = useMemo(() => {
    const quick = recentFirst(recentKeys, QUICK_TYPES, QUICK_SIZE).map((key) => TIMED_TYPES.find((type) => type.key === key)).filter((t) => t !== undefined);
    // Keep a type chosen from the full list visible after collapsing it.
    const chosen = TIMED_TYPES.find((t) => t.key === typeKey);
    return chosen && !quick.includes(chosen) ? [chosen, ...quick] : quick;
  }, [typeKey, recentKeys]);
  const lastSession = useMemo(() => lastSessionOf(log.data?.items ?? [], typeKey), [log.data, typeKey]);
  // The note about how live sessions work is for the first one only.
  const firstSession = !!log.data && log.data.items.length === 0;
  const targetChoices = useMemo(() => targetChoicesFor(typeKey, routeCapable, units.distance), [typeKey, routeCapable, units.distance]);
  // A distance target only counts for a sport that records distance; switching to one that doesn't drops it.
  const activeTarget = target && (target.kind === 'time' || routeCapable) ? target : null;
  const gps = useGpsReadiness(!running && startOn === 'phone' && tracksPhoneGps(typeKey));
  const ready = startOn === 'watch' ? { text: tr('{device} paired', { device: tr(WATCH_TEXT.watch) }), tone: colors.success } : readinessText(gps);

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

  // The live screen's own state: the rest between sets (shown in the ring), rounds, the route being followed.
  const [rest, setRest] = useState<RestState>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!rest) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [rest]);
  const restOver = !!rest && now >= rest.until;
  useEffect(() => {
    if (restOver) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }, [restOver]);
  // The watch reports about once a second while recording; 20 s of silence (not paused) means the link dropped.
  const watchSeenAt = useLiveActivity((state) => state.watchSeenAt);
  const [silent, setSilent] = useState(false);
  const watchListening = onWatch && !paused && !watchEnding;
  useEffect(() => {
    if (!watchListening) return;
    const check = () => setSilent(!!watchSeenAt && Date.now() - watchSeenAt > WATCH_QUIET_MS);
    // Checked at once on each new message (so the warning clears straight away), then every 2 s.
    const first = setTimeout(check, 0);
    const timer = setInterval(check, 2000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [watchListening, watchSeenAt]);
  const watchQuiet = watchListening && silent;
  const setSession = !onWatch && SET_TYPES.has(typeKey);
  const roundsSession = !onWatch && typeKey !== 'bjj' && !!ACTIVITY_TYPES.find((type) => type.key === typeKey)?.fields.includes('rounds');
  const rounds = useLiveActivity((state) => state.rounds ?? 0);
  const setRounds = useLiveActivity((state) => state.setRounds);
  const addRound = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    setRounds(rounds + 1);
  };
  const distanceSession = onWatch ? !!watchMetrics?.tracksDistance : tracksPhoneGps(typeKey);
  const liveDistanceKm = onWatch ? (watchMetrics?.distanceM ?? 0) / 1000 : gpsDistanceKm;
  const savedRouteId = useLiveActivity((state) => state.savedRouteId ?? null);
  const followRoutes = useSavedRoutes(running && !!savedRouteId);
  const followed = savedRouteId ? followRoutes.data?.items.find((r) => r.id === savedRouteId) ?? null : null;
  const followShare = followed && followed.distanceM > 0 && distanceSession ? Math.min(1, liveDistanceKm / (followed.distanceM / 1000)) : null;
  const targetNow = liveTarget ? targetStatus(liveTarget, elapsed, liveDistanceKm, units.distance) : null;
  const liveKicker = [
    onWatch ? tr(WATCH_TEXT.watch) : tracksPhoneGps(typeKey) ? `${tr('Outdoor')} · GPS` : null,
    startedAt ? new Date(startedAt).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' }) : null,
    startedAt ? new Date(startedAt).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }) : null,
  ].filter(Boolean).join(' · ').replace(/\./g, '').toUpperCase();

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
      if (tracksPhoneGps(typeKey)) void startRunTracking().catch(() => useLiveActivity.getState().pause());
    } else {
      pause();
      if (tracksPhoneGps(typeKey)) void stopRunTracking();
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
    if (tracksPhoneGps(typeKey)) finishRun();
    void stopRunTracking();
    router.replace({ pathname: `/log/${typeKey}`, params: { durationSec: String(durationSec), startedAt: new Date(startedAt).toISOString(), sets: sets.length ? JSON.stringify(sets) : undefined, rounds: rounds > 0 ? String(rounds) : undefined } });
    endLiveActivity();
    if (!tracksPhoneGps(typeKey)) clear();
  };

  if (running) {
    const status: LiveStatus = watchEnding ? 'SAVING' : paused ? 'PAUSED' : 'RECORDING';
    const restLeft = rest ? Math.max(0, Math.ceil((rest.until - now) / 1000)) : 0;
    const progress: RingProgress = setSession && rest
      ? { share: rest.total > 0 ? restLeft / rest.total : 0, tone: restLeft === 0 ? colors.success : colors.gold }
      : followShare !== null ? { share: followShare, tone: followShare >= 1 ? colors.success : colors.gold }
      : targetNow ? { share: targetNow.share, tone: targetNow.reached ? colors.success : colors.gold }
      : { share: (elapsed % 60) / 60 };
    const clockSub = setSession && rest ? (restLeft === 0 ? tr('Rest done') : tr('Rest {time}', { time: clock(restLeft) })) : null;
    const pace = onWatch && watchMetrics ? rate(liveDistanceKm) : livePace;
    const heartRate = onWatch && watchMetrics ? watchMetrics.heartRate : 0;
    const energyKcal = onWatch && watchMetrics ? watchMetrics.energyKcal : 0;
    const distanceText = formatDistance(liveDistanceKm, units.distance, 2);
    const roundsButton = (size: 'big' | 'small') => (
      <Pressable accessibilityRole="button" accessibilityLabel={tr('Add a round')} onPress={addRound} style={({ pressed }) => [size === 'big' ? styles.roundBig : styles.roundSmall, pressed ? { opacity: 0.8 } : null]}>
        <Text style={size === 'big' ? styles.roundBigText : styles.roundSmallText}>{tr('+1 ROUND')}</Text>
      </Pressable>
    );
    return (
      <LiveSession
        typeKey={typeKey}
        title={tr(typeName)}
        kicker={liveKicker}
        status={status}
        paused={paused}
        busy={watchEnding}
        onPause={togglePause}
        onFinish={finish}
        clock={{ label: setSession ? tr('TIME') : tr('ACTIVE TIME'), value: clock(elapsed), sub: clockSub, subTone: restLeft === 0 ? colors.success : colors.gold, progress }}
        barSub={distanceSession ? (
          <T variant="tiny" color={colors.textMuted} numberOfLines={1}>{distanceText}{pace ? <T variant="tiny" color={colors.gold}>{` · ${pace}`}</T> : null}</T>
        ) : roundsSession ? <T variant="tiny" color={colors.textMuted}>{tr('{count} rounds', { count: rounds })}</T> : undefined}
        barAction={roundsSession ? roundsButton('small') : undefined}
        footer={<SlideToFinish onFinish={finish} />}
        belowRing={
          <View style={styles.belowRing}>
            {followed && followShare !== null ? (
              <T variant="small" color={colors.textMuted} center>
                {`${followed.name} · `}
                <T variant="small" color={followShare >= 1 ? colors.success : colors.gold}>{followShare >= 1 ? tr('Route done') : tr('{distance} to go', { distance: formatDistance(Math.max(0, followed.distanceM / 1000 - liveDistanceKm), units.distance, 1) })}</T>
              </T>
            ) : liveTarget && targetNow ? (
              <T variant="small" color={colors.textMuted} center>
                {`${tr('Target')} · ${targetLabel(liveTarget, units.distance)} · `}
                <T variant="small" color={targetNow.reached ? colors.success : colors.gold}>{targetNow.reached ? tr('Target reached') : targetNow.left}</T>
              </T>
            ) : null}
            {onWatch ? (
              // Whether the watch is still talking to the phone: a green dot while it reports, a warning when it goes quiet.
              <Row gap={6} style={{ justifyContent: 'center' }}>
                <View style={[styles.linkDot, { backgroundColor: watchQuiet ? colors.danger : watchMetrics ? colors.success : colors.textFaint }]} />
                <T variant="tiny" color={watchQuiet ? colors.danger : colors.lume} accessibilityLiveRegion="polite">
                  {watchQuiet ? tr('{device} not responding · keep it near your phone', { device: tr(WATCH_TEXT.watch) }) : watchMetrics ? tr('Live from your {device}', { device: tr(WATCH_TEXT.watch) }) : tr('Connecting to your {device}…', { device: tr(WATCH_TEXT.watch) })}
                </T>
              </Row>
            ) : null}
            {setSession && rest ? (
              <Row gap={space.sm} style={{ justifyContent: 'center', marginTop: space.xs }}>
                <Button label="−15s" variant="ghost" small onPress={() => setRest(adjustRest(rest, -15))} />
                <Button label="+15s" variant="ghost" small onPress={() => setRest(adjustRest(rest, 15))} />
                <Button label={restLeft === 0 ? tr('Dismiss') : tr('Skip rest')} variant="ghost" small onPress={() => setRest(null)} />
              </Row>
            ) : null}
            {roundsSession ? (
              <View style={styles.roundsRow}>
                <View style={{ minWidth: 64 }}>
                  <T variant="label" color={colors.textFaint}>{tr('ROUNDS')}</T>
                  <Text style={styles.roundsCount} accessibilityLiveRegion="polite">{rounds}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={tr('Take back a round')} disabled={rounds === 0} onPress={() => setRounds(rounds - 1)} style={({ pressed }) => [styles.roundMinus, rounds === 0 ? { opacity: 0.4 } : null, pressed ? { opacity: 0.7 } : null]}>
                  <Text style={styles.roundMinusText}>−</Text>
                </Pressable>
                {roundsButton('big')}
              </View>
            ) : null}
          </View>
        }>
        {stale ? (
          <Notice tone="warning" title={t('a.start.staleTitle')}>
            <View>
              <T variant="small" color={colors.text}>{t('a.start.staleBody', { when: sessionDate(startedAt)?.split(' · ')[0] ?? '' })}</T>
              <Button label={t('a.start.discard')} variant="ghost" small onPress={discard} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
            </View>
          </Notice>
        ) : null}
        {onWatch && !watchMetrics ? (
          <View>
            <T variant="small" color={colors.textMuted}>{WATCH_TEXT.waiting}</T>
            <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>If the workout does not start, open Ascensis on your watch.</T>
            {/* If this phone lost the session (app closed while the watch finished), let the athlete let go of it. */}
            <Button label={tr(WATCH_TEXT.stopFollowing)} variant="ghost" small onPress={() => { endLiveActivity(); clear(); }} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
          </View>
        ) : distanceSession ? (
          <>
            <MetricGrid items={[
              { label: tr(rateLabel), ...splitUnit(pace), tone: colors.gold },
              { label: tr('DISTANCE'), ...splitUnit(distanceText) },
              { label: tr('HEART RATE'), ...(heartRate > 0 ? { value: String(Math.round(heartRate)), unit: 'bpm' } : { value: '—' }) },
              { label: tr('ENERGY'), ...(energyKcal > 0 ? { value: String(Math.round(energyKcal)), unit: 'kcal' } : { value: '—' }) },
            ]} />
            <RouteTraceCard liveRoute={onWatch ? watchLiveRoute : liveRoute} distanceKm={liveDistanceKm} units={units} />
            <ZoneCard heartRate={heartRate} />
          </>
        ) : onWatch ? (
          <>
            <MetricGrid items={[
              { label: tr('HEART RATE'), ...(heartRate > 0 ? { value: String(Math.round(heartRate)), unit: 'bpm' } : { value: '—' }) },
              { label: tr('ENERGY'), ...(energyKcal > 0 ? { value: String(Math.round(energyKcal)), unit: 'kcal' } : { value: '—' }) },
            ]} />
            <ZoneCard heartRate={heartRate} />
          </>
        ) : setSession ? (
          <View>
            {sets.length === 0 ? <TemplateBar typeKey={typeKey} sets={sets} onApply={(next, template) => { setSets(next); setRestSec(template.restSec ?? 90); }} /> : null}
            <SetsEditor sets={sets} onChange={setSets} bodyweightOnly={typeKey === 'bodyweight_training'} compactPicker restSec={restSec} rest={rest} onRestChange={setRest} />
            <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('a.start.rest', { sec: restSec })}</T>
          </View>
        ) : (
          <T variant="lore" center style={{ marginTop: space.md }}>{t('a.start.lore')}</T>
        )}
        {onWatch && watchMetrics ? <T variant="tiny" color={colors.textMuted} center style={{ marginTop: space.md }}>Your watch is recording. Pause, resume or finish from here or on your wrist.</T> : null}
      </LiveSession>
    );
  }

  return (
    <Screen
      title={t('a.start.title')}
      back="close"
      glow={false}
      footer={
        // The start button stays at the thumb, with what is ready and what happens next.
        <View style={{ gap: space.sm }}>
          {ready || countsDown ? (
            // One line: what is ready, then what happens on the tap. Each part keeps its own translation.
            <Row gap={space.sm} align="flex-start" style={{ justifyContent: 'center', paddingHorizontal: space.sm }}>
              {ready ? <ReadyDot tone={ready.tone} searching={gps.state === 'searching' && startOn === 'phone'} /> : null}
              <Reanimated.View key={ready?.text ?? 'none'} entering={motion.fade} style={{ flexShrink: 1 }}>
                <T variant="tiny" color={colors.textMuted} accessibilityLiveRegion="polite">
                  <Dotted parts={[ready?.text, countsDown ? tr('{seconds} s countdown', { seconds: START_COUNTDOWN_SEC }) : null]} />
                </T>
              </Reanimated.View>
            </Row>
          ) : null}
          <Button label={t('a.start.begin', { name: tr(typeName).toLowerCase() })} onPress={() => (countsDown ? setCountdown(START_COUNTDOWN_SEC) : startNow())} icon="run" />
        </View>
      }>
      <View style={styles.hero}>
        {/* Keyed by sport: the new photo fades in under the old one as it fades out. */}
        <Reanimated.View key={`art-${typeKey}`} entering={motion.fade} exiting={motion.exit} style={styles.heroImage}>
          <Image source={sportHeader(typeKey, isDark ? 'dark' : 'light')} style={styles.heroImage} resizeMode="cover" accessibilityIgnoresInvertColors />
        </Reanimated.View>
        <Reanimated.View key={`caption-${typeKey}`} entering={motion.enter} style={styles.heroCaption}>
          <T variant="title" color={colors.text}>{tr(typeName)}</T>
          <T variant="small" color={colors.textMuted}>
            {lastSession ? (
              <Dotted parts={[
                tr('Last time'),
                lastSession.metrics.distanceKm ? formatDistance(lastSession.metrics.distanceKm, units.distance, 1) : null,
                lastSession.durationSec ? clock(lastSession.durationSec) : null,
                new Date(lastSession.startedAt).toLocaleDateString(dateLocale(), { weekday: 'long' }),
              ]} />
            ) : tr('Your first {name} session', { name: tr(typeName).toLowerCase() })}
          </T>
        </Reanimated.View>
      </View>
      {watchResult ? (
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


          <Section title={t('a.start.type')} style={{ marginTop: space.xl }}>
            <View style={styles.grid}>
              {types.map((type) => (
                <Reanimated.View key={type.key} entering={motion.fade} exiting={motion.exit} layout={motion.layout}>
                  <Chip label={tr(type.name)} icon={activityIcon(type.key)} selected={type.key === typeKey} onPress={() => { picked.current = true; chooseType(type.key); }} />
                </Reanimated.View>
              ))}
              <Reanimated.View layout={motion.layout}><Chip label={tr('All sports')} icon="search" onPress={() => setSheetOpen(true)} /></Reanimated.View>
            </View>
          </Section>
          {canUseWatch ? (
            <Section title={tr('Record on')} style={{ marginTop: space.lg }}>
              <Segmented options={[{ value: 'watch', label: tr(WATCH_TEXT.watch) }, { value: 'phone', label: tr(WATCH_TEXT.phone) }]} value={startOn} onChange={setRecordOn} />
              <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>
                {startOn === 'watch' ? tr('Your watch records heart rate, distance and route; follow it live here.') : tr(WATCH_TEXT.phoneHint)}
              </T>
            </Section>
          ) : null}
          {routeCapable && routeChoices.length ? (
            <Section title={tr('Route')} style={{ marginTop: space.lg }}>
              <View style={styles.grid}>
                <Chip label={tr(noRouteLabel(typeKey))} icon="compass" selected={!chosenRoute} onPress={() => setRouteId(null)} />
                {routeChoices.slice(0, 8).map((r) => <Chip key={r.id} label={r.name} icon="flag" selected={chosenRoute?.id === r.id} onPress={() => setRouteId(r.id)} />)}
              </View>
              {chosenRoute ? (
                <Row gap={space.md} style={{ marginTop: space.sm }}>
                  <RouteOutline route={chosenRoute.polyline} width={56} height={56} label={tr('Route of {name}', { name: chosenRoute.name })} />
                  <T variant="tiny" color={colors.textMuted} style={{ flex: 1 }}>
                    <Dotted parts={[formatDistance(chosenRoute.distanceM / 1000, units.distance, 1), chosenRoute.elevationGainM ? tr('{climb} climb', { climb: formatElevation(chosenRoute.elevationGainM, units.distance) }) : null, startOn === 'watch' ? tr('Your watch shows the way and buzzes if you leave it.') : tr('Counts as an attempt at this route.')]} />
                  </T>
                </Row>
              ) : null}
            </Section>
          ) : null}
          <Section title={tr('Target')} style={{ marginTop: space.lg }}>
            <View style={styles.grid}>
              <Chip label={tr('No target')} selected={!activeTarget} onPress={() => setTarget(null)} />
              {targetChoices.map((choice) => (
                <Reanimated.View key={targetKey(choice)} entering={motion.fade} exiting={motion.exit} layout={motion.layout}>
                  <Chip label={targetLabel(choice, units.distance)} icon={choice.kind === 'time' ? 'clock' : 'ruler'} selected={!!activeTarget && targetKey(activeTarget) === targetKey(choice)} onPress={() => setTarget(choice)} />
                </Reanimated.View>
              ))}
            </View>
          </Section>
          {runError ? <View style={{ marginTop: space.md }}><Notice tone="danger">{runError}</Notice></View> : null}
          {firstSession ? <T variant="tiny" color={colors.textMuted} center style={{ marginTop: space.lg }}>{t('a.start.beginNote')}</T> : null}
        
      <Modal visible={sheetOpen} animationType="slide" presentationStyle="pageSheet" transparent={false} onRequestClose={() => setSheetOpen(false)}>
        <View style={styles.sheet}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="title" accessibilityRole="header">{tr('All sports')}</T>
            <Button label={tr('Close')} variant="ghost" small icon="close" onPress={() => setSheetOpen(false)} />
          </Row>
          <Field label={t('a.start.search')} value={search} onChangeText={setSearch} placeholder={t('a.start.searchPlaceholder')} autoCorrect={false} returnKeyType="search" />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.grid, { paddingBottom: space.xxxl }]}>
            {sheetTypes.map((type) => (
              <Chip key={type.key} label={tr(type.name)} icon={activityIcon(type.key)} selected={type.key === typeKey} onPress={() => { picked.current = true; chooseType(type.key); setSearch(''); setSheetOpen(false); }} />
            ))}
            {sheetTypes.length === 0 ? <T variant="small">{t('a.start.noMatch', { search })}</T> : null}
          </ScrollView>
        </View>
      </Modal>
      <StartCountdown value={countdown} name={typeName} onSkip={go} onCancel={() => setCountdown(null)} />
    </Screen>
  );
}

/** Full-screen 3 · 2 · 1 over the start screen: a gold ring fills as it counts. Tap to go now. */
function StartCountdown({ value, name, onSkip, onCancel }: { value: number | null; name: string; onSkip: () => void; onCancel: () => void }) {
  const shown = value !== null && value > 0;
  return (
    <Modal visible={shown} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      {/* Cancel sits beside the tap-to-start area, not inside it: two separate controls for screen readers. */}
      <View style={styles.countdownBackdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Start now')} onPress={onSkip} style={styles.countdownTap}>
          <T variant="label" color={colors.gold}>{tr('{name} starts in', { name: tr(name) }).toUpperCase()}</T>
          <View style={styles.countdownRing}>
            <Text style={styles.countdownNumber} accessibilityLiveRegion="assertive">{value ?? ''}</Text>
          </View>
          <T variant="small" color={colors.textMuted}>{tr('Tap to start now')}</T>
        </Pressable>
        <Button label={tr('Cancel')} variant="ghost" small onPress={onCancel} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  hero: { height: 196, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.surface },
  heroImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  heroCaption: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: isDark ? 'rgba(11,13,20,0.72)' : 'rgba(245,243,247,0.86)' },
  // Lined up with the first line of the tiny text next to it.
  readyDot: { width: 8, height: 8, borderRadius: 4, marginTop: 4 },
  sheet: { flex: 1, backgroundColor: colors.bg, padding: space.lg, paddingTop: space.xl, gap: space.md },
  countdownBackdrop: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', paddingBottom: space.xxxl },
  countdownTap: { alignSelf: 'stretch', flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg },
  countdownRing: { width: 220, height: 220, borderRadius: 110, borderWidth: 3, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  countdownNumber: { fontSize: 112, fontWeight: '300', color: colors.gold, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sliderWrap: { width: '100%', alignItems: 'center' },
  sliderTrack: { width: '100%', height: 60, borderRadius: 30, paddingLeft: 56, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  sliderLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '600', letterSpacing: 3 },
  sliderThumb: { position: 'absolute', left: 6, width: 48, height: 48, borderRadius: 24, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  linkDot: { width: 7, height: 7, borderRadius: 4 },
  belowRing: { alignSelf: 'stretch', alignItems: 'center', gap: 4, marginTop: space.md, paddingHorizontal: space.lg },
  roundsRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg, paddingHorizontal: space.sm },
  roundsCount: { fontSize: 40, lineHeight: 46, fontWeight: '300', color: colors.text, fontVariant: ['tabular-nums'] },
  roundMinus: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  roundMinusText: { fontSize: 26, lineHeight: 30, color: colors.textMuted },
  roundBig: { flex: 1, height: 64, borderRadius: 32, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  roundBigText: { fontSize: 18, fontWeight: '700', letterSpacing: 2, color: colors.textInverse },
  roundSmall: { height: 40, paddingHorizontal: space.md, borderRadius: 20, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  roundSmallText: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2, color: colors.textInverse },
  routeCard: { padding: space.lg, backgroundColor: colors.surfaceRaised, borderRadius: 16 },
  routeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  routeCanvas: { height: 142, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface },
  routeWaiting: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  routeMarker: { width: 7, height: 7, borderRadius: 4 },
  zoneCard: { padding: space.lg, backgroundColor: colors.surface, borderRadius: 16 },
  zoneHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  zoneSegments: { flexDirection: 'row', gap: 5, marginTop: space.lg },
  zoneSegment: { flex: 1, height: 7, borderRadius: 4 },
  zoneScale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.sm },
});
