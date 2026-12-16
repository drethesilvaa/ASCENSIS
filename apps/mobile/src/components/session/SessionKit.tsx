import { heartRateZoneOf, KM_PER_MI, timeInHeartRateZones } from '@ascensis/engine';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Image, type ImageSourcePropType, KeyboardAvoidingView, PanResponder, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Reanimated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHeaderEndPadding } from '@/lib/screenInsets';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop, SvgXml } from 'react-native-svg';
import { monoEmblemXml } from '@/components/art/ascensisMonoXml';
import { sportHeader } from '@/components/art/sportHeaders';
import { RouteOutline } from '@/components/game/RouteMap';
import { rowSplit, showsRate } from '@/components/share/logic';
import { Button, Icon, Row, T, Text } from '@/components/ui';
import { LineChart } from '@/components/ui/Chart';
import { formatClock } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { formatDistance, formatPaceIn, formatSpeedIn, formatSwim, type UnitPrefs } from '@/lib/units';
import { SPEED_TYPES } from '@/stores/liveActivity';
import { colors, isDark, space } from '@/theme';

/**
 * One look for a session wherever it shows: live, just finished, saved, or typed in by hand.
 * The live screen (components/live/LiveSession) and the log and activity screens are all
 * built from these parts: the sport's header art, the gold ring, the metric grid on thin
 * lines, and the route, splits and heart-rate cards.
 */

export const HEADER_HEIGHT = 236;
const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

// ───────────────────────── header ─────────────────────────

export type HeaderPill = { label: string; tone: string };

/** The sport's art fading into the page, the Ascensis mark, a status pill, then the kicker and title. */
export function SessionHeader({
  typeKey,
  title,
  verbatimTitle,
  kicker,
  pill,
  leading = 'close',
  leadingLabel,
  onLeading,
  right,
  topInset,
  art,
  background,
  compact = false,
}: {
  typeKey: string;
  /** Art in place of the sport's photo (the rivalry screen has its own). */
  art?: { dark: ImageSourcePropType; light: ImageSourcePropType };
  title: string;
  /** The title is what someone typed: don’t translate it. */
  verbatimTitle?: boolean;
  /** Upper-case line above the title: "OUTDOOR · GPS · SUN 29 NOV · 19:17". */
  kicker: string;
  pill?: HeaderPill | null;
  leading?: 'close' | 'back';
  leadingLabel?: string;
  onLeading?: () => void;
  /** Beside the pill (share). */
  right?: ReactNode;
  topInset: number;
  /** In place of any art: the session's own photo, filling the header. */
  background?: ReactNode;
  /** Compact control-only version used while the detail content is scrolled. */
  compact?: boolean;
}) {
  const endPadding = useHeaderEndPadding(space.lg);
  const goBack = onLeading ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={{ height: compact ? topInset + 68 : HEADER_HEIGHT + topInset, overflow: 'hidden', backgroundColor: colors.bg }}>
      {!compact && (background ? <View style={styles.headerArt}>{background}</View> : <Image source={art ? art[isDark ? 'dark' : 'light'] : sportHeader(typeKey, isDark ? 'dark' : 'light')} style={styles.headerArt} resizeMode="cover" accessibilityIgnoresInvertColors />)}
      {/* Darkens the top for the controls and melts the art into the page at the bottom. */}
      {!compact ? <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="sessionFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.bg} stopOpacity={0.55} />
            <Stop offset="0.35" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="0.6" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#sessionFade)" />
      </Svg> : null}
      <View style={[styles.headerRow, { marginTop: topInset + 14, paddingRight: endPadding }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={leadingLabel ?? tr(leading === 'back' ? 'Back' : 'Close')} hitSlop={6} onPress={goBack} style={styles.roundGlass}>
          {leading === 'back' ? (
            <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M15 5l-7 7 7 7" stroke={colors.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
          ) : (
            <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M6 6l12 12M18 6L6 18" stroke={colors.text} strokeWidth={2} strokeLinecap="round" /></Svg>
          )}
        </Pressable>
        <View style={styles.brand} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <SvgXml xml={monoEmblemXml(colors.text)} width={22} height={22} />
          <Text style={styles.brandWord}>ASCENSIS</Text>
        </View>
        <View style={styles.headerEnd}>
          {pill ? (
            <View style={[styles.statusPill, { borderColor: pill.tone }]} accessibilityLiveRegion="polite">
              <View style={[styles.statusDot, { backgroundColor: pill.tone }]} />
              <T style={[styles.statusText, { color: pill.tone }]}>{pill.label}</T>
            </View>
          ) : null}
          {right}
        </View>
      </View>
      {!compact ? <View style={styles.headerTitle}>
        <Text style={styles.kicker} numberOfLines={1}>{kicker}</Text>
        <T style={styles.title} verbatim={verbatimTitle} accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{title}</T>
      </View> : null}
    </View>
  );
}

/** A round glass button for the header's right side (share). */
export function HeaderButton({ icon, label, onPress }: { icon: 'share' | 'edit'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={styles.roundGlass}>
      <Icon name={icon} size={18} color={colors.text} />
    </Pressable>
  );
}

/** "OUTDOOR · GPS · MON, 30 NOV · 18:37": the header kicker, upper case, without the dots some locales add. */
export function sessionKicker(parts: (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).join(' · ').replace(/\./g, '').toUpperCase();
}

// ───────────────────────── page ─────────────────────────

/**
 * A session page that is not live: the header, then the body on the page colour, and an
 * optional footer pinned at the thumb (the same footer the live screen has).
 */
export function SessionPage({
  header,
  children,
  footer,
  refreshing,
  onRefresh,
}: {
  header: Omit<Parameters<typeof SessionHeader>[0], 'topInset'>;
  children: ReactNode;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [scrolled, setScrolled] = useState(false);
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.sessionScroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={(event) => setScrolled(event.nativeEvent.contentOffset.y > HEADER_HEIGHT - 24)}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: footer ? space.xl : insets.bottom + space.xxl }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.textMuted} progressViewOffset={insets.top} /> : undefined}>
        <SessionHeader {...header} topInset={insets.top} />
        <View style={styles.body}>{children}</View>
      </ScrollView>
      <View pointerEvents="box-none" style={[styles.stickySessionControls, !scrolled && styles.hiddenStickySessionControls]}>
        <SessionHeader {...header} topInset={insets.top} compact />
      </View>
      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

/** A labelled block of the page body: the label in the lume caps the live cards use, then its content. */
export function SessionSection({ label, right, children, style }: { label: string; right?: ReactNode; children: ReactNode; style?: object }) {
  return (
    <View style={[{ marginTop: space.md }, style]}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm, paddingHorizontal: space.sm }}>
        <T variant="label" color={colors.lume} accessibilityRole="header">{label.toUpperCase()}</T>
        {right}
      </Row>
      {children}
    </View>
  );
}

/** The raised card the live route and zone cards sit on. */
export function SessionCard({ children, tone = 'raised', style }: { children: ReactNode; tone?: 'raised' | 'plain'; style?: object }) {
  return <View style={[styles.card, { backgroundColor: tone === 'raised' ? colors.surfaceRaised : colors.surface }, style]}>{children}</View>;
}

// ───────────────────────── ring ─────────────────────────

/** What the gold ring means: route or target progress, the rest draining, the minute sweeping, or a closed ring when done. */
export type RingProgress = { share: number; tone?: string };

/** The gold arc: eases to each new share (or jumps, with reduce motion on). */
export function Arc({ size, stroke, share, tone, track = colors.lumeSoft }: { size: number; stroke: number; share: number; tone: string; /** The unfilled ring's colour. */ track?: string }) {
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const reduced = useReducedMotion();
  const progress = useSharedValue(share);
  useEffect(() => {
    // A big step back (the minute sweep starting over, a new rest) jumps rather than unwinding.
    progress.value = reduced || share < progress.value - 0.5 ? share : withTiming(share, { duration: 900, easing: Easing.out(Easing.quad) });
  }, [share, reduced, progress]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - Math.max(0, Math.min(1, progress.value))) }));
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
      <AnimatedCircle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={tone}
        strokeWidth={stroke}
        strokeLinecap="round"
        fill="none"
        strokeDasharray={`${circumference} ${circumference}`}
        animatedProps={animatedProps}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}

/**
 * The ring value's font size: the usual 54 (44 in a small ring), smaller when the text would
 * not fit the space inside the ring. Digits in the light face are about 0.56 em wide, colons
 * and dots about 0.3.
 */
export function ringFontSize(value: string, size: number): number {
  const base = size < 200 ? 44 : 54;
  const ems = [...value].reduce((sum, c) => sum + (/[:.,\s]/.test(c) ? 0.3 : 0.56), 0);
  const room = size * 0.68 - 8;
  return ems > 0 ? Math.max(28, Math.min(base, Math.floor(room / ems))) : base;
}

/**
 * The live clock's ring at rest: the time a session took inside a closed ring (filling in once
 * on arrival), with a line under it for what it earned.
 */
export function SummaryRing({ label, value, sub, subTone, tone = colors.gold, size = 220, onPressValue, progress }: {
  label: string; value: string; sub?: string | null; subTone?: string; tone?: string; size?: number; onPressValue?: () => void;
  /** 0–1: how far round the ring fills (Home: today's XP against the daily caps). Without it the ring closes. */
  progress?: number;
}) {
  const target = progress === undefined ? 1 : Math.max(0, Math.min(1, progress));
  const [share, setShare] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setShare(target), 60);
    return () => clearTimeout(timer);
  }, [target]);
  // Sized to fit inside the ring, so "1:42:00" is never cut to "1:42…" (adjustsFontSizeToFit does nothing on web).
  const fontSize = ringFontSize(value, size);
  const time = <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.clock, { fontSize, lineHeight: Math.round(fontSize * 1.15) }]}>{value}</Text>;
  return (
    <View style={{ alignItems: 'center', paddingTop: 4 }}>
      <View style={{ width: size, height: size }}>
        <Arc size={size} stroke={4} share={share} tone={tone} />
        {/* Keeps the words clear of the ring at every size. */}
        <View style={[styles.ringInner, { paddingHorizontal: Math.round(size * 0.16) }]}>
          <T variant="label" color={colors.textFaint} style={{ letterSpacing: 3 }}>{label}</T>
          {onPressValue ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${value}`} accessibilityHint={tr('Change it')} onPress={onPressValue} hitSlop={8}>{time}</Pressable>
          ) : time}
          {sub ? <T variant="small" color={subTone ?? colors.textMuted} style={styles.clockSub} center numberOfLines={2}>{sub}</T> : null}
        </View>
      </View>
    </View>
  );
}

// ───────────────────────── metrics ─────────────────────────

export type MetricItem = {
  key: string;
  label: string;
  value: string;
  unit?: string;
  tone?: string;
  /** Tapping the tile changes it (the log-by-hand screen). */
  onPress?: () => void;
};

/** Two columns of numbers on thin lines, no cards: the label, then the value with its unit. */
export function MetricGrid({ items }: { items: (Omit<MetricItem, 'key'> & { key?: string })[] }) {
  return (
    <View style={styles.grid}>
      {items.map((item, index) => {
        const content = (
          <>
            <Row gap={6}>
              <T variant="label" color={colors.textFaint} style={{ flexShrink: 1 }}>{item.label}</T>
              {item.onPress ? <Icon name="edit" size={12} color={colors.textFaint} /> : null}
            </Row>
            <Text style={[styles.gridValue, { color: item.value === '—' && item.onPress ? colors.textFaint : item.tone ?? colors.text }]}>
              {item.value}
              {item.unit ? <Text style={styles.gridUnit}>{` ${item.unit}`}</Text> : null}
            </Text>
          </>
        );
        const cellStyle = [styles.gridCell, index % 2 === 0 ? styles.gridLeft : styles.gridRight];
        return item.onPress ? (
          <Pressable key={item.key ?? item.label} accessibilityRole="button" accessibilityLabel={`${item.label}: ${item.value === '—' ? tr('not set') : `${item.value}${item.unit ? ` ${item.unit}` : ''}`}`} accessibilityHint={tr('Change it')} onPress={item.onPress} style={({ pressed }) => [...cellStyle, pressed ? { backgroundColor: colors.surfaceRaised } : null]}>
            {content}
          </Pressable>
        ) : (
          <View key={item.key ?? item.label} style={cellStyle}>{content}</View>
        );
      })}
    </View>
  );
}

/** "7.80 km" → { value: '7.80', unit: 'km' }; a value without a space stays whole. */
export function splitUnit(text: string | null | undefined): { value: string; unit?: string } {
  if (!text) return { value: '—' };
  const at = text.lastIndexOf(' ');
  return at > 0 ? { value: text.slice(0, at), unit: text.slice(at + 1) } : { value: text };
}

/** The rate tile of a distance session: speed for rides, time per 500 m for rows, else pace. */
export function sessionRate(typeKey: string, km: number, seconds: number, units: UnitPrefs): { value: string; unit?: string } {
  if (!(km > 0 && seconds > 0)) return splitUnit(null);
  if (typeKey === 'rowing') return { value: rowSplit(km, seconds), unit: '/500 m' };
  return splitUnit(SPEED_TYPES.includes(typeKey) ? formatSpeedIn(km, seconds, units.distance) : formatPaceIn(km, seconds, units.distance));
}

export type SessionNumbers = {
  typeKey: string;
  durationSec?: number | null;
  distanceKm?: number | null;
  elevationGainM?: number | null;
  avgHeartRate?: number | null;
  maxHeartRate?: number | null;
  energyKcal?: number | null;
  rounds?: number | null;
  setCount?: number | null;
  volumeKg?: number | null;
  rpe?: number | null;
  avgPowerW?: number | null;
  steps?: number | null;
};

/**
 * The grid for a session, the same on every screen: distance sports lead with pace (or speed)
 * and distance, others with what they count. `extra` adds the sport's own tiles.
 */
export function sessionMetrics(n: SessionNumbers, units: UnitPrefs, opts: { distanceSport: boolean; always?: string[] } = { distanceSport: false }): MetricItem[] {
  const items: MetricItem[] = [];
  const always = new Set(opts.always ?? []);
  const show = (key: string, has: boolean) => has || always.has(key);
  const duration = n.durationSec ?? 0;
  const km = n.distanceKm ?? 0;
  if (opts.distanceSport) {
    const swim = n.typeKey === 'swimming' || n.typeKey === 'para_swimming';
    if (showsRate(n.typeKey)) items.push({ key: 'rate', label: tr(SPEED_TYPES.includes(n.typeKey) ? 'AVERAGE SPEED' : 'AVERAGE PACE'), ...sessionRate(n.typeKey, km, duration, units), tone: colors.gold });
    items.push({ key: 'distance', label: tr('DISTANCE'), ...splitUnit(km > 0 ? (swim ? formatSwim(km * 1000, units.swim) : formatDistance(km, units.distance, 2)) : null) });
    if (show('elevation', !!n.elevationGainM)) items.push({ key: 'elevation', label: tr('CLIMB'), ...(n.elevationGainM ? { value: String(Math.round(n.elevationGainM)), unit: 'm' } : { value: '—' }) });
  }
  // Other sports (football, a hike logged as something else) show the climb they have, with or without distance.
  if (!opts.distanceSport && n.elevationGainM) items.push({ key: 'elevation', label: tr('CLIMB'), value: String(Math.round(n.elevationGainM)), unit: 'm' });
  if (show('rounds', !!n.rounds)) items.push({ key: 'rounds', label: tr('ROUNDS'), value: n.rounds ? String(n.rounds) : '—' });
  if (n.setCount) items.push({ key: 'sets', label: tr('SETS'), value: String(n.setCount) });
  if (n.volumeKg) items.push({ key: 'volume', label: tr('VOLUME'), value: String(Math.round(n.volumeKg)), unit: 'kg' });
  if (show('heartRate', !!n.avgHeartRate)) items.push({ key: 'heartRate', label: tr('HEART RATE'), ...(n.avgHeartRate ? { value: String(Math.round(n.avgHeartRate)), unit: 'bpm' } : { value: '—' }) });
  if (show('maxHeartRate', !!n.maxHeartRate)) items.push({ key: 'maxHeartRate', label: tr('MAX HEART RATE'), ...(n.maxHeartRate ? { value: String(Math.round(n.maxHeartRate)), unit: 'bpm' } : { value: '—' }) });
  if (show('power', !!n.avgPowerW)) items.push({ key: 'power', label: tr('POWER'), ...(n.avgPowerW ? { value: String(Math.round(n.avgPowerW)), unit: 'W' } : { value: '—' }) });
  if (show('steps', !!n.steps)) items.push({ key: 'steps', label: tr('STEPS'), value: n.steps ? String(Math.round(n.steps)) : '—' });
  if (n.energyKcal) items.push({ key: 'energy', label: tr('ENERGY'), value: String(Math.round(n.energyKcal)), unit: 'kcal' });
  if (show('rpe', !!n.rpe)) items.push({ key: 'rpe', label: tr('EFFORT'), ...(n.rpe ? { value: String(n.rpe), unit: '/ 10' } : { value: '—' }) });
  return items;
}

// ───────────────────────── cards ─────────────────────────

/** The route drawn as an outline: live it ends where the athlete is, afterwards at the finish. */
export function RouteTraceCard({ route, distanceKm, units, finished = false }: { route: string | null; distanceKm: number; units: UnitPrefs; finished?: boolean }) {
  return (
    <SessionCard>
      <View style={styles.cardHeader}>
        <T variant="label" color={colors.lume}>{tr('ROUTE TRACE')}</T>
        <T variant="bodyStrong" color={colors.text} style={{ fontVariant: ['tabular-nums'] }}>{formatDistance(distanceKm, units.distance, 2)}</T>
      </View>
      <View style={styles.routeCanvas}>
        {route ? <RouteOutline route={route} height={142} label={tr(finished ? 'Route trace' : 'Live route trace')} background="transparent" stroke={colors.gold} strokeWidth={3} /> : (
          <View style={styles.routeWaiting}><T variant="tiny" color={colors.textMuted}>{tr(finished ? 'No GPS trace this time' : 'Waiting for GPS trace')}</T></View>
        )}
      </View>
      <Row gap={space.lg} style={{ marginTop: space.sm }}>
        <Row gap={6}><View style={[styles.routeMarker, { backgroundColor: colors.success }]} /><T variant="tiny" color={colors.textMuted}>{tr('START')}</T></Row>
        <Row gap={6}><View style={[styles.routeMarker, { backgroundColor: colors.danger }]} /><T variant="tiny" color={colors.textMuted}>{tr(finished ? 'FINISH' : 'CURRENT POSITION')}</T></Row>
      </Row>
    </SessionCard>
  );
}

/** Zones as a share of max heart rate, the same bands as the watch (50/60/70/80/90 %). */
const zoneOf = (bpm: number, maxHeartRate: number) => heartRateZoneOf(bpm, maxHeartRate);
const ZONE_WORDS = ['waiting for heart rate', 'easy effort', 'steady effort', 'tempo effort', 'hard effort', 'peak effort'] as const;

/** Heart-rate zone: five segments, the current (or average) one in gold. */
export function ZoneCard({ heartRate, max, caption, zoneMax = 190 }: { heartRate: number; max?: number | null; caption?: string; /** Max heart rate the zones are read against (220 − age). */ zoneMax?: number }) {
  const zone = zoneOf(heartRate, zoneMax);
  const words = tr(ZONE_WORDS[zone]);
  return (
    <SessionCard tone="plain" style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line }}>
      <View accessible accessibilityLabel={zone ? `${tr('Heart-rate zone')} ${zone} / 5, ${words}` : words}>
        <View style={styles.cardHeaderTight}>
          <View style={{ flex: 1 }}>
            <T variant="label" color={colors.lume}>{tr('HEART-RATE ZONE')}</T>
            <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{caption ? `${caption} · ${words}` : words}</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T variant="numberSmall" color={colors.text}>{heartRate > 0 ? `${Math.round(heartRate)}` : '—'}<T variant="tiny" color={colors.textMuted}> BPM</T></T>
            {max ? <T variant="tiny" color={colors.textMuted}>{tr('max {bpm}', { bpm: Math.round(max) })}</T> : null}
          </View>
        </View>
        <View style={styles.zoneSegments}>{[1, 2, 3, 4, 5].map((item) => <View key={item} style={[styles.zoneSegment, { backgroundColor: item === zone ? colors.gold : colors.lumeSoft }]} />)}</View>
        <View style={styles.zoneScale}><T variant="tiny" color={colors.textMuted}>{tr('Z1 · EASY')}</T><T variant="tiny" color={colors.textMuted}>{tr('Z5 · PEAK')}</T></View>
      </View>
    </SessionCard>
  );
}

const ZONE_TONES = [colors.lumeSoft, colors.lume, colors.gold, colors.warning, colors.danger];

/**
 * Heart rate through the session: the curve, then how long was spent in each zone
 * (zones are shares of the athlete's max heart rate, 220 − age).
 */
export function HeartRateCurveCard({ series, avg, max, maxHeartRate }: { series: ReadonlyArray<readonly [number, number]>; avg?: number | null; max?: number | null; maxHeartRate: number }) {
  const seconds = useMemo(() => timeInHeartRateZones(series, maxHeartRate), [series, maxHeartRate]);
  if (series.length < 3) return null;
  const total = seconds.slice(1).reduce((a, b) => a + b, 0);
  const values = series.map((p) => p[1]);
  const lo = Math.floor((Math.min(...values) - 5) / 5) * 5;
  const hi = Math.ceil((Math.max(...values) + 5) / 5) * 5;
  const length = series[series.length - 1]![0];
  const minutes = (s: number) => Math.round(s / 60);
  return (
    <SessionCard tone="plain" style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line }}>
      <View style={styles.cardHeader}>
        <T variant="label" color={colors.lume}>{tr('HEART RATE OVER TIME')}</T>
        <T variant="tiny" color={colors.textMuted}>{[avg ? tr('avg {bpm}', { bpm: Math.round(avg) }) : null, max ? tr('max {bpm}', { bpm: Math.round(max) }) : null].filter(Boolean).join(' · ')}</T>
      </View>
      <LineChart series={[{ values, color: colors.danger }]} height={110} min={lo} max={hi} label={tr('Heart rate over the session')} />
      <View style={styles.zoneScale}>
        <T variant="tiny" color={colors.textMuted}>{`${lo} bpm`}</T>
        <T variant="tiny" color={colors.textMuted}>{`${formatClock(length)}`}</T>
        <T variant="tiny" color={colors.textMuted}>{`${hi} bpm`}</T>
      </View>
      {total > 0 ? (
        <View style={{ marginTop: space.lg }} accessible accessibilityLabel={[1, 2, 3, 4, 5].map((z) => `${tr('Zone')} ${z}: ${minutes(seconds[z]!)} min`).join(', ')}>
          <T variant="label" color={colors.lume}>{tr('TIME IN ZONES')}</T>
          <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', marginTop: space.sm, gap: 2 }}>
            {[1, 2, 3, 4, 5].map((z) => (seconds[z]! > 0 ? <View key={z} style={{ flex: seconds[z]!, backgroundColor: ZONE_TONES[z - 1] }} /> : null))}
          </View>
          <View style={[styles.zoneScale, { marginTop: space.sm }]}>
            {[1, 2, 3, 4, 5].map((z) => (
              <View key={z} style={{ alignItems: 'center' }}>
                <T variant="tiny" color={colors.textMuted}>{`Z${z}`}</T>
                <T variant="small" color={colors.text}>{seconds[z]! > 0 && seconds[z]! < 60 ? '<1' : String(minutes(seconds[z]!))}</T>
              </View>
            ))}
          </View>
          <T variant="tiny" color={colors.textFaint} style={{ marginTop: space.xs }}>{tr('Minutes per zone, from a max heart rate of {bpm}', { bpm: maxHeartRate })}</T>
        </View>
      ) : null}
    </SessionCard>
  );
}

/**
 * Each kilometre's time as a bar: the fastest in gold and longest. Miles athletes read each
 * kilometre as a pace per mile (the splits themselves are per kilometre).
 */
export function SplitsCard({ splitsSecPerKm, units, live = false }: { splitsSecPerKm: number[]; units: UnitPrefs; live?: boolean }) {
  if (splitsSecPerKm.length === 0) return null;
  const miles = units.distance === 'mi';
  const shown = splitsSecPerKm.map((s) => (miles ? Math.round(s * KM_PER_MI) : s));
  const fastest = Math.min(...shown);
  const slowest = Math.max(...shown);
  // Bars from 55% (slowest) to 100% (fastest), so even close splits read apart.
  const width = (s: number) => (slowest === fastest ? 1 : 0.55 + (0.45 * (slowest - s)) / (slowest - fastest));
  const unit = miles ? '/mi' : '/km';
  return (
    <SessionCard>
      <View style={styles.cardHeader}>
        <T variant="label" color={colors.lume}>{tr('SPLITS')}</T>
        <T variant="tiny" color={colors.textMuted}>{live ? tr('Last km {time}', { time: `${formatClock(shown[shown.length - 1]!)} ${unit}` }) : miles ? tr('Each km, as pace per mile') : tr('Each km')}</T>
      </View>
      {shown.map((s, i) => (
        <View key={i} style={styles.splitRow} accessible accessibilityLabel={tr('Kilometre {n}: {time}', { n: i + 1, time: `${formatClock(s)} ${unit}` })}>
          <T variant="tiny" color={colors.textMuted} style={styles.splitIndex}>{`KM ${i + 1}`}</T>
          <View style={styles.splitTrack}>
            <View style={[styles.splitBar, { width: `${Math.round(width(s) * 100)}%`, backgroundColor: s === fastest && shown.length > 1 ? colors.gold : colors.lume }]} />
          </View>
          <T variant="small" color={s === fastest && shown.length > 1 ? colors.gold : colors.text} style={styles.splitTime}>{`${formatClock(s)}`}<T variant="tiny" color={colors.textMuted}>{` ${unit}`}</T></T>
        </View>
      ))}
    </SessionCard>
  );
}

// ───────────────────────── sheet ─────────────────────────

/** A small sheet from the bottom with one field: how a tile of the grid is changed by hand. */
export function ValueSheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  // Drag the handle or title down to close, like a native sheet; a short drag springs back.
  const [dragY] = useState(() => new Animated.Value(0));
  // A drag past the threshold counts up; the effect below closes with the current onClose.
  const [dragClosed, setDragClosed] = useState(0);
  useEffect(() => { if (dragClosed > 0) onClose(); }, [dragClosed]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new drag closes
  useEffect(() => { if (visible) dragY.setValue(0); }, [visible, dragY]);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => dragY.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 120 || g.vy > 0.8) setDragClosed((n) => n + 1);
      else Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(),
  }), [dragY]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingTop: insets.top + space.lg, backgroundColor: colors.overlay }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Close')} onPress={onClose} style={[styles.sheetBackdrop, { backgroundColor: 'transparent' }]} />
        {/* Capped below the status bar, with the content scrolling: a long list (every activity) must never cover the backdrop or push Done off screen. */}
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg, maxHeight: '88%', flexShrink: 1, transform: [{ translateY: dragY }] }]}>
          <View {...pan.panHandlers} style={{ paddingTop: space.sm, marginTop: -space.sm }}>
            <View style={styles.sheetHandle} />
            <T variant="heading" accessibilityRole="header" style={{ marginBottom: space.md }}>{title}</T>
          </View>
          {/* Long contents (every sport for a brick leg) scroll inside the sheet instead of pushing it under the status bar. */}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
          </ScrollView>
          <Button label={tr('Done')} onPress={onClose} style={{ marginTop: space.sm }} />
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  sessionScroll: { zIndex: 0 },
  headerArt: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  headerEnd: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 44, justifyContent: 'flex-end' },
  roundGlass: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: isDark ? 'rgba(11,13,20,0.55)' : 'rgba(245,243,247,0.7)', alignItems: 'center', justifyContent: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandWord: { fontSize: 11, fontWeight: '600', letterSpacing: 4, color: colors.text },
  statusPill: { height: 26, borderRadius: 13, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, backgroundColor: isDark ? 'rgba(11,13,20,0.55)' : 'rgba(245,243,247,0.7)' },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 9, fontWeight: '600', letterSpacing: 1.5 },
  headerTitle: { position: 'absolute', left: space.xl, right: space.xl, bottom: 22 },
  kicker: { fontSize: 11, fontWeight: '500', letterSpacing: 1.8, color: colors.textMuted },
  title: { marginTop: 2, fontSize: 34, lineHeight: 40, fontWeight: '300', letterSpacing: -0.8, color: colors.text },
  body: { paddingHorizontal: space.lg, paddingTop: 18, gap: 12 },
  stickySessionControls: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 100, elevation: 100, backgroundColor: colors.bg },
  hiddenStickySessionControls: { opacity: 0 },
  footer: { paddingHorizontal: space.xl, paddingTop: 14, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  ringInner: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  clock: { fontSize: 54, lineHeight: 62, fontWeight: '300', letterSpacing: -1.5, color: colors.text, fontVariant: ['tabular-nums'] },
  clockSub: { marginTop: -2, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, marginHorizontal: space.sm },
  gridCell: { width: '50%', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  gridLeft: { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.line, paddingRight: 12 },
  gridRight: { paddingLeft: 18 },
  gridValue: { marginTop: 4, fontSize: 26, fontWeight: '400', fontVariant: ['tabular-nums'] },
  gridUnit: { fontSize: 13, color: colors.textMuted },
  card: { padding: space.lg, borderRadius: 16 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  cardHeaderTight: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  routeCanvas: { height: 142, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.surface },
  routeWaiting: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  routeMarker: { width: 7, height: 7, borderRadius: 4 },
  zoneSegments: { flexDirection: 'row', gap: 5, marginTop: space.lg },
  zoneSegment: { flex: 1, height: 7, borderRadius: 4 },
  zoneScale: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.sm },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 5 },
  splitIndex: { width: 40, fontVariant: ['tabular-nums'] },
  splitTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surface, overflow: 'hidden' },
  splitBar: { height: 8, borderRadius: 4 },
  splitTime: { minWidth: 76, textAlign: 'right', fontVariant: ['tabular-nums'] },
  sheetBackdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: space.lg, paddingTop: space.sm },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginBottom: space.md },
});
