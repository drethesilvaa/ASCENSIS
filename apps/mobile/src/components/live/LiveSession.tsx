import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Reanimated, { Extrapolation, interpolate, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { Arc, SessionHeader, type RingProgress } from '@/components/session/SessionKit';
import { T, Text } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';

export { MetricGrid, splitUnit, type RingProgress } from '@/components/session/SessionKit';

const RING = 248;
/** Scroll offsets (below the header) where the ring starts shrinking and the bar takes over. */
const SHRINK_FROM = 120;
const SHRINK_TO = 360;
const BAR_FROM = 270;
const BAR_TO = 350;

export type LiveStatus = 'RECORDING' | 'PAUSED' | 'SAVING';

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
  const [viewHeight, setViewHeight] = useState(0);
  const [topHeight, setTopHeight] = useState(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    const y = event.contentOffset.y;
    // A short page cannot scroll the full fold distance; stretch the fold so it still
    // completes at the bottom instead of stopping half way (clock and bar both see-through).
    const span = event.contentSize.height - event.layoutMeasurement.height;
    scrollY.value = span > 0 && span < BAR_TO ? (y * BAR_TO) / span : y;
  });
  useAnimatedReaction(
    () => scrollY.value > (BAR_FROM + BAR_TO) / 2,
    (active, previous) => {
      if (active !== previous) runOnJS(setBarActive)(active);
    },
  );
  const ringStyle = useAnimatedStyle(() => {
    const shrink = interpolate(scrollY.value, [SHRINK_FROM, SHRINK_TO], [0, 1], Extrapolation.CLAMP);
    // Gone before the bar is fully in, so the two never show at once.
    const fade = interpolate(scrollY.value, [SHRINK_FROM, BAR_TO], [1, 0], Extrapolation.CLAMP);
    return { opacity: fade, transform: [{ scale: 1 - 0.38 * shrink }] };
  });
  const barStyle = useAnimatedStyle(() => {
    const shown = interpolate(scrollY.value, [BAR_FROM, BAR_TO], [0, 1], Extrapolation.CLAMP);
    return { opacity: shown, transform: [{ translateY: (1 - shown) * -14 }] };
  });

  return (
    <View style={styles.root}>
      <Reanimated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        onLayout={(e) => setViewHeight(e.nativeEvent.layout.height)}
        // Tall enough for the body to slide up under the folded bar, whatever the sport shows.
        contentContainerStyle={{ paddingBottom: space.xxl, minHeight: viewHeight > 0 && topHeight > 0 ? viewHeight + topHeight - (68 + insets.top) : undefined }}>
        <View onLayout={(e) => setTopHeight(e.nativeEvent.layout.height)}>
          <SessionHeader typeKey={typeKey} title={title} kicker={kicker} pill={{ label: status, tone: status === 'RECORDING' ? colors.gold : colors.lume }} leadingLabel={tr('Close (the session keeps recording)')} topInset={insets.top} />
          <Reanimated.View style={[styles.ringWrap, ringStyle]}>
            <ClockRing clock={clock} paused={paused} busy={busy} onPause={onPause} onFinish={onFinish} />
            {belowRing}
          </Reanimated.View>
        </View>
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  ringWrap: { alignItems: 'center', paddingTop: 4, transformOrigin: 'top' },
  ringInner: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  clock: { fontSize: 54, lineHeight: 62, fontWeight: '300', letterSpacing: -1.5, color: colors.text, fontVariant: ['tabular-nums'] },
  clockSub: { marginTop: -2, fontVariant: ['tabular-nums'] },
  ringButtons: { flexDirection: 'row', gap: 12, marginTop: 10 },
  body: { paddingHorizontal: space.lg, paddingTop: 18, gap: 12 },
  bar: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  barTime: { fontSize: 24, lineHeight: 28, fontWeight: '300', letterSpacing: -0.5, color: colors.text, fontVariant: ['tabular-nums'] },
  footer: { paddingHorizontal: space.xl, paddingTop: 14, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
