import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Reanimated, { Easing, Extrapolation, interpolate, runOnJS, useAnimatedProps, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop, SvgXml } from 'react-native-svg';
import { monoEmblemXml } from '@/components/art/ascensisMonoXml';
import { sportHeader } from '@/components/art/sportHeaders';
import { T, Text } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { colors, isDark, space } from '@/theme';

const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

const HEADER_HEIGHT = 236;
const RING = 248;
/** Scroll offsets (below the header) where the ring starts shrinking and the bar takes over. */
const SHRINK_FROM = 120;
const SHRINK_TO = 360;
const BAR_FROM = 270;
const BAR_TO = 350;

export type LiveStatus = 'RECORDING' | 'PAUSED' | 'SAVING';

/** What the gold ring around the clock means: route or target progress, the rest draining, or the minute sweeping. */
export type RingProgress = { share: number; tone?: string };

type Clock = {
  label: string;
  value: string;
  /** Under the time: "Rest 1:12", a round count… */
  sub?: string | null;
  subTone?: string;
  progress: RingProgress;
};

/**
 * The live session screen: the sport's header art, a clock inside a gold ring with
 * pause and finish, then the sport's own content. Scrolling shrinks the ring away and
 * a slim bar takes its place, so the time and the controls stay in reach.
 */
export function LiveSession({
  typeKey,
  title,
  kicker,
  status,
  paused,
  busy,
  clock,
  belowRing,
  barSub,
  barAction,
  onPause,
  onFinish,
  footer,
  children,
}: {
  typeKey: string;
  title: string;
  /** Upper-case line above the title: "OUTDOOR · GPS · SUN 29 NOV · 19:17". */
  kicker: string;
  status: LiveStatus;
  paused: boolean;
  /** The watch is saving: the controls wait. */
  busy?: boolean;
  clock: Clock;
  belowRing?: ReactNode;
  /** The bar's second line ("7.80 km · 5:24 /km"); the clock's sub line when absent. */
  barSub?: ReactNode;
  /** Replaces the bar's finish button (WOD: +1 ROUND). */
  barAction?: ReactNode;
  onPause: () => void;
  onFinish: () => void;
  footer: ReactNode;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const [barActive, setBarActive] = useState(false);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  useAnimatedReaction(
    () => scrollY.value > (BAR_FROM + BAR_TO) / 2,
    (active, previous) => {
      if (active !== previous) runOnJS(setBarActive)(active);
    },
  );
  const ringStyle = useAnimatedStyle(() => {
    const shrink = interpolate(scrollY.value, [SHRINK_FROM, SHRINK_TO], [0, 1], Extrapolation.CLAMP);
    return { opacity: 1 - 0.85 * shrink, transform: [{ scale: 1 - 0.38 * shrink }] };
  });
  const barStyle = useAnimatedStyle(() => {
    const shown = interpolate(scrollY.value, [BAR_FROM, BAR_TO], [0, 1], Extrapolation.CLAMP);
    return { opacity: shown, transform: [{ translateY: (1 - shown) * -14 }] };
  });

  return (
    <View style={styles.root}>
      <Reanimated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.xxl }}>
        <LiveHeader typeKey={typeKey} title={title} kicker={kicker} status={status} topInset={insets.top} />
        <Reanimated.View style={[styles.ringWrap, ringStyle]}>
          <ClockRing clock={clock} paused={paused} busy={busy} onPause={onPause} onFinish={onFinish} />
          {belowRing}
        </Reanimated.View>
        <View style={styles.body}>{children}</View>
      </Reanimated.ScrollView>

      <Reanimated.View pointerEvents={barActive ? 'auto' : 'none'} aria-hidden={!barActive} accessibilityElementsHidden={!barActive} importantForAccessibility={barActive ? 'auto' : 'no-hide-descendants'} style={[styles.bar, { paddingTop: insets.top, height: 68 + insets.top }, barStyle]}>
        <MiniRing progress={clock.progress} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.barTime}>{clock.value}</Text>
          {barSub ?? (clock.sub ? <T variant="tiny" color={clock.subTone ?? colors.textMuted} numberOfLines={1}>{clock.sub}</T> : null)}
        </View>
        <RoundButton size={40} filled label={paused ? tr('Resume') : tr('Pause')} onPress={onPause} disabled={busy}>
          {paused ? <PlayGlyph size={16} color={colors.textInverse} /> : <PauseGlyph size={16} color={colors.textInverse} />}
        </RoundButton>
        {barAction ?? (
          <RoundButton size={40} label={tr('Finish')} onPress={onFinish} disabled={busy}>
            <StopGlyph size={14} color={colors.textMuted} />
          </RoundButton>
        )}
      </Reanimated.View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>{footer}</View>
    </View>
  );
}

function LiveHeader({ typeKey, title, kicker, status, topInset }: { typeKey: string; title: string; kicker: string; status: LiveStatus; topInset: number }) {
  const statusTone = status === 'RECORDING' ? colors.gold : colors.lume;
  return (
    <View style={{ height: HEADER_HEIGHT + topInset, overflow: 'hidden' }}>
      <Image source={sportHeader(typeKey, isDark ? 'dark' : 'light')} style={styles.headerArt} resizeMode="cover" accessibilityIgnoresInvertColors />
      {/* Darkens the top for the controls and melts the art into the page at the bottom. */}
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="liveFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.bg} stopOpacity={0.55} />
            <Stop offset="0.35" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="0.6" stopColor={colors.bg} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#liveFade)" />
      </Svg>
      <View style={[styles.headerRow, { marginTop: topInset + 14 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Close (the session keeps recording)')} hitSlop={6} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={styles.closeButton}>
          <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M6 6l12 12M18 6L6 18" stroke={colors.text} strokeWidth={2} strokeLinecap="round" /></Svg>
        </Pressable>
        <View style={styles.brand} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <SvgXml xml={monoEmblemXml(colors.gold)} width={22} height={22} />
          <Text style={styles.brandWord}>ASCENSIS</Text>
        </View>
        <View style={[styles.statusPill, { borderColor: statusTone }]} accessibilityLiveRegion="polite">
          <View style={[styles.statusDot, { backgroundColor: statusTone }]} />
          <T style={[styles.statusText, { color: statusTone }]}>{status}</T>
        </View>
      </View>
      <View style={styles.headerTitle}>
        <Text style={styles.kicker} numberOfLines={1}>{kicker}</Text>
        <T style={styles.title} accessibilityRole="header" numberOfLines={1}>{title}</T>
      </View>
    </View>
  );
}

/** The gold arc: eases to each new share (or jumps, with reduce motion on). */
function Arc({ size, stroke, share, tone }: { size: number; stroke: number; share: number; tone: string }) {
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
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.lumeSoft} strokeWidth={stroke} fill="none" />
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

function ClockRing({ clock, paused, busy, onPause, onFinish }: { clock: Clock; paused: boolean; busy?: boolean; onPause: () => void; onFinish: () => void }) {
  return (
    <View style={{ width: RING, height: RING }}>
      <Arc size={RING} stroke={4} share={clock.progress.share} tone={clock.progress.tone ?? colors.gold} />
      <View style={styles.ringInner}>
        <T variant="label" color={colors.textFaint} style={{ letterSpacing: 3 }}>{clock.label}</T>
        <Text style={styles.clock} accessibilityLiveRegion="polite">{clock.value}</Text>
        {clock.sub ? <T variant="small" color={clock.subTone ?? colors.textMuted} style={styles.clockSub}>{clock.sub}</T> : null}
        <View style={styles.ringButtons}>
          <RoundButton size={56} filled label={paused ? tr('Resume') : tr('Pause')} onPress={onPause} disabled={busy}>
            {paused ? <PlayGlyph size={20} color={colors.textInverse} /> : <PauseGlyph size={20} color={colors.textInverse} />}
          </RoundButton>
          <RoundButton size={56} label={tr('Finish')} onPress={onFinish} disabled={busy}>
            <StopGlyph size={16} color={colors.textMuted} />
          </RoundButton>
        </View>
      </View>
    </View>
  );
}

function MiniRing({ progress }: { progress: RingProgress }) {
  return (
    <View style={{ width: 36, height: 36 }}>
      <Arc size={36} stroke={3} share={progress.share} tone={progress.tone ?? colors.gold} />
    </View>
  );
}

function RoundButton({ size, filled, label, onPress, disabled, children }: { size: number; filled?: boolean; label: string; onPress: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={size < 44 ? (44 - size) / 2 : 0}
      onPress={onPress}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' },
        filled ? { backgroundColor: colors.gold } : { borderWidth: 1, borderColor: colors.lineStrong },
        pressed ? { opacity: 0.75 } : null,
        disabled ? { opacity: 0.45 } : null,
      ]}>
      {children}
    </Pressable>
  );
}

const PauseGlyph = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Rect x="6" y="4" width="4" height="16" rx="1.2" fill={color} /><Rect x="14" y="4" width="4" height="16" rx="1.2" fill={color} /></Svg>
);
const PlayGlyph = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" fill={color} /></Svg>
);
const StopGlyph = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Rect x="4" y="4" width="16" height="16" rx="2.5" fill={color} /></Svg>
);

/** Two columns of numbers on thin lines, no cards: the label, then the value with its unit. */
export function MetricGrid({ items }: { items: { label: string; value: string; unit?: string; tone?: string }[] }) {
  return (
    <View style={styles.grid}>
      {items.map((item, index) => (
        <View key={item.label} style={[styles.gridCell, index % 2 === 0 ? styles.gridLeft : styles.gridRight]}>
          <T variant="label" color={colors.textFaint}>{item.label}</T>
          <Text style={[styles.gridValue, { color: item.tone ?? colors.text }]}>
            {item.value}
            {item.unit ? <Text style={styles.gridUnit}>{` ${item.unit}`}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** "7.80 km" → { value: '7.80', unit: 'km' }; a value without a space stays whole. */
export function splitUnit(text: string | null | undefined): { value: string; unit?: string } {
  if (!text) return { value: '—' };
  const at = text.lastIndexOf(' ');
  return at > 0 ? { value: text.slice(0, at), unit: text.slice(at + 1) } : { value: text };
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headerArt: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  closeButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: isDark ? 'rgba(11,13,20,0.55)' : 'rgba(245,243,247,0.7)', alignItems: 'center', justifyContent: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandWord: { fontSize: 11, fontWeight: '600', letterSpacing: 4, color: colors.gold },
  statusPill: { height: 26, borderRadius: 13, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, backgroundColor: isDark ? 'rgba(11,13,20,0.55)' : 'rgba(245,243,247,0.7)' },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 9, fontWeight: '600', letterSpacing: 1.5 },
  headerTitle: { position: 'absolute', left: space.xl, right: space.xl, bottom: 22 },
  kicker: { fontSize: 11, fontWeight: '500', letterSpacing: 1.8, color: colors.textMuted },
  title: { marginTop: 2, fontSize: 34, lineHeight: 40, fontWeight: '300', letterSpacing: -0.8, color: colors.text },
  ringWrap: { alignItems: 'center', paddingTop: 4, transformOrigin: 'top' },
  ringInner: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  clock: { fontSize: 54, lineHeight: 62, fontWeight: '300', letterSpacing: -1.5, color: colors.text, fontVariant: ['tabular-nums'] },
  clockSub: { marginTop: -2, fontVariant: ['tabular-nums'] },
  ringButtons: { flexDirection: 'row', gap: 12, marginTop: 10 },
  body: { paddingHorizontal: space.lg, paddingTop: 18, gap: 12 },
  bar: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: isDark ? 'rgba(11,13,20,0.94)' : 'rgba(245,243,247,0.94)', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  barTime: { fontSize: 24, lineHeight: 28, fontWeight: '300', letterSpacing: -0.5, color: colors.text, fontVariant: ['tabular-nums'] },
  footer: { paddingHorizontal: space.xl, paddingTop: 14, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, marginHorizontal: space.sm },
  gridCell: { width: '50%', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  gridLeft: { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.line },
  gridRight: { paddingLeft: 18 },
  gridValue: { marginTop: 4, fontSize: 26, fontWeight: '400', fontVariant: ['tabular-nums'] },
  gridUnit: { fontSize: 13, color: colors.textMuted },
});
