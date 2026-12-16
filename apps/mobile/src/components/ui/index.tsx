import { router, useNavigation, usePathname, useScrollToTop } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  type FlatListInstance,
  KeyboardAvoidingView,
  NativeModules,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Switch,
  Text as RNText,
  TextInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  View,
  type ViewStyle,
  Modal,
  TurboModuleRegistry,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, LinearTransition, SlideInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { useScreenInsets } from '@/lib/screenInsets';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ApiError, errorMessage } from '@/api/client';
import { localizeChildren, trMaybe } from '@/lib/i18n';
import { colors, HIT, isDark, radius, readable, space, type as typography, type TypeVariant } from '@/theme';
import { Icon, type IconName } from './Icon';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { createTabBarScrollTracker, useTabBarOverlap } from '@/components/nav/tabBar';
import { getActivityType } from '@ascensis/engine';
import { activeSeconds, useLiveActivity } from '@/stores/liveActivity';

export { Icon, activityIcon, attributeIcon, hasIcon, type IconName } from './Icon';

/**
 * Role for pressable *containers* (cards, rows). On web a role of "button"
 * renders a real <button>, which may not contain another button, and these
 * containers often hold one. Native has no such restriction.
 */
export const containerRole = Platform.OS === 'web' ? undefined : ('button' as const);

const tap = () => {
  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined);
};

// ───────────────────────── Motion ─────────────────────────

/**
 * The app's shared motion vocabulary: short, soft and never in the way.
 * Things arrive with a small rise, leave with a quick fade, and whatever
 * stays slides into the gap instead of jumping.
 */
export const motion = {
  // On web, Reanimated (4.7) pins an element with a *custom* entering animation to `position: absolute`
  // once it ends, so the content below slides under it. The stock preset is left in the layout flow.
  enter: Platform.OS === 'web' ? FadeInDown.duration(260) : FadeInDown.duration(260).easing(Easing.out(Easing.cubic)).withInitialValues({ transform: [{ translateY: 8 }] }),
  fade: FadeIn.duration(240),
  exit: FadeOut.duration(180),
  layout: LinearTransition.duration(240).easing(Easing.out(Easing.cubic)),
  pop: ZoomIn.springify().damping(14).stiffness(220),
} as const;

const PRESS_IN = { damping: 20, stiffness: 420, mass: 0.6 };
const PRESS_OUT = { damping: 14, stiffness: 260, mass: 0.6 };

/** A spring-back press: shrinks slightly under the finger and settles on release. */
function usePressScale(to = 0.97) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return {
    style,
    onPressIn: () => scale.set(withSpring(to, PRESS_IN)),
    onPressOut: () => scale.set(withSpring(1, PRESS_OUT)),
  };
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Keeps the last truthy value for a moment after it turns falsy, so a modal
 * can play its fade-out (Modal `visible={false}`) before it is unmounted.
 */
export function useLinger<V>(value: V, ms = 320): V {
  const [shown, setShown] = useState(value);
  if (value && value !== shown) setShown(value);
  useEffect(() => {
    if (value) return;
    const timer = setTimeout(() => setShown(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return value || shown;
}

/** True on the render where `flag` turns on after mount: animate a change, not a first appearance. */
export function useJustBecame(flag: boolean): boolean {
  const [previous, setPrevious] = useState(flag);
  const [just, setJust] = useState(false);
  if (flag !== previous) {
    setPrevious(flag);
    setJust(flag);
  }
  return just;
}

/**
 * A number that counts to its new value when it changes (XP after a claim,
 * say) instead of jumping. Shows the value as-is on first render.
 */
export function CountUp({ value, format = String, duration = 600 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    let frame = 0;
    const began = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - began) / duration);
      const current = Math.round(start + (value - start) * (1 - Math.pow(1 - t, 3)));
      from.current = current;
      setShown(current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return <>{format(shown)}</>;
}

/** Bottom sheets rise into place. */
// A plain ease-out: the spring's settle read as a hitch on a sheet this short.
const sheetIn = SlideInDown.duration(280).easing(Easing.out(Easing.cubic));

/**
 * Wrapper for something that comes and goes (a banner, a claimed quest, a
 * list row): it rises in, fades out, and its neighbours glide into place.
 */
export function Appear({ children, style, enter = true, index = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; enter?: boolean; /** Position in a list, for a slight stagger. */ index?: number }) {
  return (
    <Animated.View entering={enter ? (index > 0 ? motion.enter.delay(Math.min(index, 6) * 45) : motion.enter) : undefined} exiting={motion.exit} layout={motion.layout} style={style}>
      {children}
    </Animated.View>
  );
}

// ───────────────────────── Text ─────────────────────────

/** Every piece of text in these primitives goes through the dictionary, so screens can pass plain English. */
export function Text({ verbatim, ...props }: TextProps & { /** Words someone typed: shown as written. */ verbatim?: boolean }) {
  return <RNText {...props}>{verbatim ? props.children : localizeChildren(props.children)}</RNText>;
}

/**
 * Parts joined with " · ", each translated on its own. Use inside a `<T>` when
 * a part is itself runtime text ("5 days left"), which a single joined string
 * would let the wrong dictionary template swallow.
 */
export function Dotted({ parts }: { parts: (string | null | undefined | false)[] }) {
  const shown = parts.filter((p): p is string => !!p);
  return <>{shown.flatMap((p, i) => (i === 0 ? [<Text key={i}>{p}</Text>] : [' · ', <Text key={i}>{p}</Text>]))}</>;
}

export function T({ variant = 'body', color, center, style, ...rest }: TextProps & { variant?: TypeVariant; color?: string; center?: boolean; verbatim?: boolean }) {
  return <Text {...rest} style={[typography[variant] as TextStyle, color ? { color: readable(color) } : null, center ? { textAlign: 'center' } : null, style]} />;
}

// ───────────────────────── Screen ─────────────────────────

/** The single atmospheric glow used behind screen headers. */
export function Glow({ color = colors.gold, height = 280, opacity = 0.07 }: { color?: string; height?: number; opacity?: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height }]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="0%" rx="85%" ry="100%" fx="50%" fy="0%">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#glow)" />
      </Svg>
    </View>
  );
}

export interface ScreenProps {
  title?: string;
  subtitle?: string;
  /** Show a back button (pushed screens) or a close button (modals). */
  back?: boolean | 'close';
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  glow?: string | false;
  footer?: ReactNode;
  /** Extra space at the bottom (e.g. above the tab bar). */
  bottomInset?: number;
  contentStyle?: StyleProp<ViewStyle>;
  /** Lets the screen scroll itself, e.g. back to the top after an action. */
  scrollRef?: React.RefObject<ScrollViewInstance | null>;
  /**
   * A bar (usually tabs) that sits after `before` and stays pinned under the status bar once
   * scrolled past, so the athlete always sees where they are. `children` follow it.
   */
  /**
   * For long pages: rows drawn only while near the viewport. `children` scroll above them.
   * Cannot be combined with `pinned` or `scroll={false}`.
   */
  rows?: ScreenRow[];
  pinned?: { before: ReactNode; bar: ReactNode; /** When it changes while the bar is pinned, scroll back to just under the bar (a new tab starts at its top). */ resetKey?: string };
}

const LIVE_BANNER_HEIGHT = 48;

function LiveActivityBanner() {
  const startedAt = useLiveActivity((state) => state.startedAt);
  const typeKey = useLiveActivity((state) => state.typeKey);
  const [elapsed, setElapsed] = useState(0);
  const insets = useScreenInsets();
  const pathname = usePathname();
  const type = getActivityType(typeKey);
  const sets = useLiveActivity((state) => state.sets);
  const pausedAt = useLiveActivity((state) => state.pausedAt);
  const pausedMs = useLiveActivity((state) => state.pausedMs);

  useEffect(() => {
    if (!startedAt) return;
    const update = () => setElapsed(activeSeconds({ startedAt, pausedAt, pausedMs }));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [startedAt, pausedAt, pausedMs]);

  if (!startedAt || pathname === '/start') return null;
  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(pausedAt ? 'Return to paused activity' : 'Return to active activity')} onPress={() => router.push('/start')} style={[styles.liveBanner, { paddingTop: insets.top, height: insets.top + LIVE_BANNER_HEIGHT }]}>
      <AscensisLogo size={24} />
      <Text style={styles.liveLabel}>{pausedAt ? 'PAUSED' : 'ACTIVE'}</Text>
      <Text style={styles.liveType} numberOfLines={1}>{type?.name ?? 'Activity'}</Text>
      <Text style={styles.liveTime}>{minutes}:{String(seconds).padStart(2, '0')}</Text>
      <Text style={styles.liveSets}>{sets.length} SETS</Text>
      <Icon name="chevronRight" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

/**
 * Tab screens stay mounted, so without this a tab would reopen wherever it
 * was left. Once another tab has been chosen, coming back starts at the top.
 * Returning from a screen pushed on top (a detail, a form) keeps the place.
 */
function useResetScrollOnTabReturn(ref: React.RefObject<ScrollViewInstance | null>) {
  const navigation = useNavigation();
  useEffect(() => {
    if (navigation.getState()?.type !== 'tab') return;
    let left = false;
    // The tab navigator's own state changes only when a different tab is chosen (or params change).
    const offState = navigation.addListener('state' as never, () => {
      if (!navigation.isFocused()) left = true;
    });
    const offFocus = navigation.addListener('focus', () => {
      if (!left) return;
      left = false;
      ref.current?.scrollTo({ y: 0, animated: false });
    });
    return () => {
      offState();
      offFocus();
    };
  }, [navigation, ref]);
}

/** One row of a long screen. `render` runs only when the row is about to be shown. */
export type ScreenRow = { key: string; render: () => React.JSX.Element };

export function Screen({ title, subtitle, back, right, children, scroll = true, refreshing, onRefresh, glow = colors.gold, footer, bottomInset = 0, contentStyle, scrollRef: outerRef, pinned, rows }: ScreenProps) {
  const insets = useScreenInsets();
  const hasLiveActivity = useLiveActivity((state) => state.startedAt !== null);
  const pathname = usePathname();
  const showLiveBanner = hasLiveActivity && pathname !== '/start';
  const tabBarOverlap = useTabBarOverlap();
  const innerRef = useRef<ScrollViewInstance>(null);
  const scrollRef = outerRef ?? innerRef;
  const listRef = useRef<FlatListInstance>(null);
  // Tapping the tab you are already on scrolls back to the top.
  useScrollToTop(rows ? listRef : scrollRef);
  useResetScrollOnTabReturn(scrollRef);
  const header =
    title || back || right ? (
      <View style={styles.header}>
        {back ? (
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(back === 'close' ? 'Close' : 'Back')} hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={styles.headerButton}>
            <Icon name={back === 'close' ? 'close' : 'chevronLeft'} color={colors.textMuted} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          {title ? <T variant="title" style={{ flexShrink: 1 }} accessibilityRole="header">{title}</T> : null}
          {subtitle ? <T variant="small" numberOfLines={2}>{subtitle}</T> : null}
        </View>
        {right}
      </View>
    ) : null;

  // The pinned bar: where it sits in the content, and whether it has scrolled under the top edge.
  const [barY, setBarY] = useState<number | null>(null);
  const [stuck, setStuck] = useState(false);
  const pinTop = insets.top + (showLiveBanner ? LIVE_BANNER_HEIGHT : 0);
  // The scroll offset at which the bar in the page lines up with the pinned copy (which sits
  // space.xs under pinTop). From there on the pinned copy shows. `>=` with a 1 pt allowance, so the
  // offset a tab switch scrolls to (exactly this value) counts as pinned.
  const pinAt = barY === null ? null : barY - pinTop - space.xs;
  // Inside the tabs, with the floating iOS bar, scrolling shrinks the bar on the way down.
  const [trackTabBar] = useState(createTabBarScrollTracker);
  const drivesTabBar = tabBarOverlap > 0;
  const tracksScroll = drivesTabBar || (pinned && pinAt !== null);
  const onScroll = tracksScroll
    ? (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      if (drivesTabBar) trackTabBar(contentOffset.y, contentSize.height - layoutMeasurement.height);
      if (pinned && pinAt !== null) {
        const next = contentOffset.y >= pinAt - 1;
        if (next !== stuck) setStuck(next);
      }
    }
    : undefined;

  const resetKey = pinned?.resetKey;
  useEffect(() => {
    if (!stuck || pinAt === null) return;
    scrollRef.current?.scrollTo({ y: pinAt, animated: false });
    // Only a new key moves the page; scrolling or measuring again must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const padding = { paddingTop: insets.top + space.sm + (showLiveBanner ? LIVE_BANNER_HEIGHT : 0), paddingBottom: (footer ? space.lg : insets.bottom + space.xl) + bottomInset + tabBarOverlap };
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {glow ? <Glow color={glow} /> : null}
      <LiveActivityBanner />
      {rows ? (
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={({ item }) => item.render()}
          ListHeaderComponent={<>{header}{children}</>}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={false}
          contentContainerStyle={[styles.content, padding, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={tracksScroll ? 16 : undefined}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.textMuted} /> : undefined}
        />
      ) : scroll ? (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, padding, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={tracksScroll ? 16 : undefined}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.textMuted} /> : undefined}>
          {header}
          {pinned ? (
            <>
              {pinned.before}
              <View onLayout={(e) => setBarY(e.nativeEvent.layout.y)} style={stuck ? { opacity: 0 } : null}>{pinned.bar}</View>
            </>
          ) : null}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, padding, { flex: 1 }, contentStyle]}>
          {header}
          {children}
        </View>
      )}
      {pinned && stuck && scroll ? (
        // Its background reaches the top edge so the page can't scroll visibly behind the status bar
        // above it; the bar itself sits below the status bar. The live-session banner (zIndex 20)
        // still draws on top of it.
        <View style={[styles.pinned, { top: 0, paddingTop: pinTop + space.xs }]}>
          <View style={styles.pinnedInner}>{pinned.bar}</View>
        </View>
      ) : null}
      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

// ───────────────────────── Surfaces ─────────────────────────

export function Card({ children, style, onPress, accent, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accent?: string; label?: string }) {
  const body = [styles.card, accent ? { borderWidth: StyleSheet.hairlineWidth, borderColor: `${accent}55` } : null, style];
  if (!onPress) return <View style={body}>{children}</View>;
  return <PressableCard body={body} onPress={onPress} label={label}>{children}</PressableCard>;
}

function PressableCard({ body, onPress, label, children }: { body: StyleProp<ViewStyle>; onPress: () => void; label?: string; children: ReactNode }) {
  const [pressed, setPressed] = useState(false);
  const press = usePressScale(0.985);
  return (
    <AnimatedPressable
      accessibilityRole={containerRole}
      accessibilityLabel={trMaybe(label)}
      onPressIn={() => { setPressed(true); press.onPressIn(); }}
      onPressOut={() => { setPressed(false); press.onPressOut(); }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={[body, pressed ? { backgroundColor: colors.surfaceRaised } : null, press.style]}>
      {children}
    </AnimatedPressable>
  );
}

/** Section heading: small caps label with a hairline, and an optional action on the right. */
export function Section({ title, action, onAction, children, style }: { title: string; action?: string; onAction?: () => void; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: space.xxl }, style]}>
      <View style={styles.sectionHead}>
        <T variant="label" color={colors.textMuted} style={{ flex: 1 }} accessibilityRole="header">{title}</T>
        {action && onAction ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={onAction}>
            <T variant="small" color={colors.textMuted}>{action}</T>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function Row({ children, style, gap = space.md, align = 'center' }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number; align?: ViewStyle['alignItems'] }) {
  return <View style={[{ flexDirection: 'row', alignItems: align, gap }, style]}>{children}</View>;
}

export const Divider = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: space.md }} />;

// ───────────────────────── Buttons ─────────────────────────

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ label, onPress, variant = 'primary', loading, disabled, icon, style, small }: { label: string; onPress: () => void; variant?: ButtonVariant; loading?: boolean; disabled?: boolean; icon?: IconName; style?: StyleProp<ViewStyle>; small?: boolean }) {
  const inactive = disabled || loading;
  const fg = variant === 'primary' ? colors.textInverse : variant === 'danger' ? colors.danger : variant === 'ghost' ? colors.textMuted : colors.text;
  const [pressed, setPressed] = useState(false);
  const press = usePressScale(0.96);
  // Only a swap between spinner and label fades; a button just appearing on screen does not.
  const [wasLoading, setWasLoading] = useState(!!loading);
  const [swapped, setSwapped] = useState(false);
  if (!!loading !== wasLoading) {
    setWasLoading(!!loading);
    setSwapped(true);
  }
  const swap = swapped ? motion.fade : undefined;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={trMaybe(label)}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPressIn={() => { setPressed(true); press.onPressIn(); }}
      onPressOut={() => { setPressed(false); press.onPressOut(); }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={[
        styles.button,
        small ? { minHeight: 36, paddingHorizontal: space.md } : null,
        variant === 'primary' ? { backgroundColor: colors.text } : null,
        variant === 'secondary' ? { backgroundColor: colors.surfaceRaised } : null,
        variant === 'danger' ? { backgroundColor: colors.dangerSoft } : null,
        pressed ? { opacity: 0.85 } : null,
        inactive ? { opacity: 0.4 } : null,
        style,
        press.style,
      ]}>
      {loading ? (
        <Animated.View key="loading" entering={swap}><ActivityIndicator color={fg} /></Animated.View>
      ) : (
        <Animated.View key="label" entering={swap} style={styles.buttonInner}>
          {icon ? <Icon name={icon} size={18} color={fg} /> : null}
          <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.buttonLabel, small ? { fontSize: 13 } : null, { color: fg }]}>{label}</Text>
        </Animated.View>
      )}
    </AnimatedPressable>
  );
}

export function IconButton({ name, onPress, label, color = colors.textMuted, badge }: { name: IconName; onPress: () => void; label: string; color?: string; badge?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(label)} hitSlop={8} onPress={() => { tap(); onPress(); }} style={styles.headerButton}>
      <Icon name={name} color={color} />
      {badge ? (
        <Animated.View entering={motion.pop} exiting={motion.exit} style={styles.badgeDot}>
          <Text style={styles.badgeDotText}>{badge > 9 ? '9+' : badge}</Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

// ───────────────────────── Inputs ─────────────────────────

export function Field({ label, error, hint, style, accessory, below, ...rest }: TextInputProps & { label: string; error?: string; hint?: string; /** Control inside the field on the right, such as a show-password button. */ accessory?: ReactNode; /** Content under the field in place of the hint, such as live password rules. */ below?: ReactNode }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.xs }}>{label}</T>
      <View>
        <TextInput
          accessibilityLabel={trMaybe(label)}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.gold}
          {...rest}
          placeholder={trMaybe(rest.placeholder)}
          onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }}
          style={[styles.input, rest.multiline ? { textAlignVertical: 'top' } : null, accessory ? { paddingRight: 52 } : null, focused ? { borderColor: colors.goldDeep, borderWidth: 2, backgroundColor: colors.surface } : null, error ? { borderColor: colors.danger } : null, style]}
        />
        {accessory ? <View style={styles.fieldAccessory}>{accessory}</View> : null}
      </View>
      {error ? <T variant="small" color={colors.danger} style={{ marginTop: space.xs }} accessibilityLiveRegion="polite">{error}</T> : below ?? (hint ? <T variant="tiny" style={{ marginTop: space.xs }}>{hint}</T> : null)}
    </View>
  );
}

/** A password field with a show/hide toggle, so people can check what they typed instead of typing it twice. */
export function PasswordField(props: Omit<TextInputProps, 'secureTextEntry'> & { label: string; error?: string; hint?: string; below?: ReactNode }) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      {...props}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      accessory={
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(visible ? 'Hide password' : 'Show password')} hitSlop={10} onPress={() => setVisible((v) => !v)} style={{ padding: space.xs }}>
          <Icon name="eye" size={20} color={visible ? colors.gold : colors.textMuted} />
        </Pressable>
      }
    />
  );
}

const pickerDate = (value: string, mode: 'date' | 'time'): Date => {
  const now = new Date();
  if (mode === 'date') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  } else {
    const match = /^(\d{1,2}):(\d{2})$/.exec(value);
    if (match) return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(match[1]), Number(match[2]));
  }
  return now;
};

const pickerValue = (date: Date, mode: 'date' | 'time'): string => {
  if (mode === 'date') return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

type DatePickerEvent = { type: string };
/** UIDatePicker's spinner height, in points. */
const IOS_SPINNER_HEIGHT = 216;

/** Top of a picker sheet: what kind of value, then which field it fills. */
function SheetTitle({ kind, label }: { kind: string; label: string }) {
  return (
    <View style={{ alignItems: 'center', marginBottom: space.sm }}>
      <T variant="label">{kind}</T>
      <T variant="heading" center style={{ marginTop: space.xxs }}>{label}</T>
    </View>
  );
}

type DatePickerComponent = React.ComponentType<{ value: Date; mode: 'date' | 'time'; display: 'default' | 'spinner'; themeVariant?: 'dark' | 'light'; textColor?: string; onChange: (event: DatePickerEvent, date?: Date) => void }>;

function NativePickerField({ label, value, onChange, mode, placeholder }: { label: string; value: string; onChange: (value: string) => void; mode: 'date' | 'time'; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const mounted = useLinger(open);
  const selected = pickerDate(value, mode);
  const handleChange = (event: DatePickerEvent, next?: Date) => {
    if (event.type === 'dismissed') {
      setOpen(false);
      return;
    }
    if (next) onChange(pickerValue(next, mode));
    if (Platform.OS !== 'ios') setOpen(false);
  };

  if (Platform.OS === 'web') {
    return <Field label={label} value={value} onChangeText={onChange} placeholder={placeholder} />;
  }

  // An OTA refresh cannot add native code to an installed binary, so a build
  // without the picker gets the JS wheel (time) or typed entry (date) instead.
  // On the new architecture the Android picker is a TurboModule (not on
  // NativeModules) and iOS has no module at all, only the RNDateTimePicker view.
  const fallback = mode === 'time'
    ? <TimeWheelField label={label} value={value} onChange={onChange} placeholder={placeholder} />
    : <Field label={label} value={value} onChangeText={onChange} placeholder={placeholder} />;
  if (Platform.OS === 'android' && !(TurboModuleRegistry.get('RNCDatePicker') || NativeModules.RNCDatePicker)) return fallback;

  // Keep older development/preview binaries usable while they are being
  // replaced with a build that contains the native date-picker module.
  let DateTimePicker: DatePickerComponent | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const datePickerModule = require('@react-native-community/datetimepicker') as { default?: DatePickerComponent };
    DateTimePicker = datePickerModule.default ?? null;
  } catch {
    return fallback;
  }
  if (!DateTimePicker) return fallback;

  const Picker = DateTimePicker;
  // The iOS spinner follows the phone's appearance, not the app's theme, so a
  // light app on a dark phone drew white rows on a white sheet. Pin it to ours.
  const picker = <Picker value={selected} mode={mode} display={Platform.OS === 'ios' ? 'spinner' : 'default'} themeVariant={isDark ? 'dark' : 'light'} textColor={colors.text} onChange={handleChange} />;
  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.xs }}>{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(label)} accessibilityHint={trMaybe(`Opens the device ${mode} picker`)} onPress={() => setOpen(true)} style={[styles.input, { justifyContent: 'center' }]}>
        <T variant="body" color={value ? colors.text : colors.textMuted}>{value || placeholder}</T>
      </Pressable>
      {mounted && Platform.OS === 'ios' ? (
        <Modal transparent animationType="fade" visible={open} onRequestClose={() => setOpen(false)}>
          <View style={styles.pickerOverlay}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={trMaybe('Close')} onPress={() => setOpen(false)} />
            <Animated.View entering={sheetIn}>
              <View style={styles.pickerSheet}>
                <SheetTitle kind={mode === 'time' ? 'Time' : 'Date'} label={label} />
                {/* The library always sizes the spinner to its natural width and ignores ours,
                    so a full-width holder centres it. The holder's fixed height means the sheet
                    knows its final size before the spinner measures, so the slide does not stall. */}
                <View style={{ alignSelf: 'stretch', height: IOS_SPINNER_HEIGHT, alignItems: 'center', justifyContent: 'center' }}>{picker}</View>
                <Button label="Done" onPress={() => setOpen(false)} style={{ marginTop: space.md, alignSelf: 'stretch' }} />
              </View>
            </Animated.View>
          </View>
        </Modal>
      ) : open ? picker : null}
    </View>
  );
}

/** Hours and minutes on two wheels, for binaries without the native picker. Reports "HH:MM". */
function TimeWheelField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const mounted = useLinger(open);
  const parse = (v: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
    return m ? { h: Math.min(23, Number(m[1])), m: Math.min(59, Number(m[2])) } : { h: 12, m: 0 };
  };
  const [draft, setDraft] = useState(parse(value));
  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.xs }}>{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(label)} accessibilityValue={{ text: value || trMaybe('Not set') }} accessibilityHint={trMaybe('Opens the time picker')} onPress={() => { tap(); setDraft(parse(value)); setOpen(true); }} style={[styles.input, { justifyContent: 'center' }]}>
        <T variant="body" color={value ? colors.text : colors.textMuted}>{value || placeholder}</T>
      </Pressable>
      {mounted ? (
        <Modal transparent animationType="fade" visible={open} onRequestClose={() => setOpen(false)}>
          <View style={styles.pickerOverlay}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={trMaybe('Close')} onPress={() => setOpen(false)} />
            <View style={styles.pickerSheet}>
              <SheetTitle kind="Time" label={label} />
              <View style={{ alignSelf: 'stretch' }}>
                <View pointerEvents="none" style={styles.wheelBand} />
                <Row gap={space.sm} align="flex-start">
                  <WheelColumn label="hour" count={24} value={draft.h} onChange={(h) => setDraft((d) => ({ ...d, h }))} format={pad2} />
                  <WheelColumn label="min" count={60} value={draft.m} onChange={(m) => setDraft((d) => ({ ...d, m }))} format={pad2} />
                </Row>
              </View>
              <Button label="Done" onPress={() => { onChange(`${pad2(draft.h)}:${pad2(draft.m)}`); setOpen(false); }} style={{ marginTop: space.md, alignSelf: 'stretch' }} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

export function DateField({ label, value, onChange, placeholder = 'Select date' }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <NativePickerField label={label} value={value} onChange={onChange} mode="date" placeholder={placeholder} />;
}

export function TimeField({ label, value, onChange, placeholder = 'Select time' }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <NativePickerField label={label} value={value} onChange={onChange} mode="time" placeholder={placeholder} />;
}

/** Numeric input that reports a number (or null when empty / not a number). */
export function NumberField({ label, value, onChange, unit, error, hint, decimals = true, placeholder, allowNegative = false }: { label: string; value: number | null; onChange: (v: number | null) => void; unit?: string; error?: string; hint?: string; decimals?: boolean; placeholder?: string; allowNegative?: boolean }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  // Keep the box in step when the value is changed from outside (e.g. a preset chip),
  // without clobbering what is being typed ("12." must stay "12.").
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    const parsed = text === '' ? null : Number(text.replace(',', '.'));
    if (parsed !== value && !(Number.isNaN(parsed) && value === null)) setText(value === null ? '' : String(value));
  }
  const apply = (t: string) => {
    let cleaned = t.replace(',', '.').replace(decimals ? /[^0-9.\-]/g : /[^0-9\-]/g, '');
    // A minus is only meaningful at the front, and only where negatives are allowed.
    const negative = allowNegative && cleaned.startsWith('-');
    cleaned = (negative ? '-' : '') + cleaned.replace(/-/g, '');
    setText(cleaned);
    const n = cleaned === '' || cleaned === '-' || cleaned === '.' || cleaned === '-.' ? null : Number(cleaned);
    onChange(n === null || Number.isNaN(n) ? null : n);
  };
  const field = (
    <Field
      label={unit ? `${label} (${unit})` : label}
      value={text}
      error={error}
      hint={hint}
      placeholder={trMaybe(placeholder)}
      keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
      inputMode={decimals ? 'decimal' : 'numeric'}
      onChangeText={apply}
    />
  );
  if (!allowNegative) return field;
  // Phone number pads have no minus key, so negatives get an explicit sign toggle.
  const isNegative = text.startsWith('-');
  return (
    <Row gap={space.sm} align="flex-start">
      <View style={{ flex: 1 }}>{field}</View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={trMaybe(isNegative ? 'Make positive' : 'Make negative')}
        onPress={() => { tap(); apply(isNegative ? text.slice(1) : `-${text}`); }}
        style={[styles.input, styles.signToggle, isNegative ? { borderColor: colors.goldDeep } : null]}>
        <Text style={[styles.signToggleText, isNegative ? { color: colors.gold } : null]}>±</Text>
      </Pressable>
    </Row>
  );
}

const SEGMENT_PAD = 3;

const WHEEL_ROW = 40;
const WHEEL_VISIBLE = 5;

/** One scrolling column of a wheel picker (iOS-style), snapping to a row. */
function WheelColumn({ count, value, onChange, format, label }: { count: number; value: number; onChange: (v: number) => void; format: (v: number) => string; label: string }) {
  const settle = (y: number) => {
    const next = Math.max(0, Math.min(count - 1, Math.round(y / WHEEL_ROW)));
    if (next !== value) { Haptics.selectionAsync().catch(() => undefined); onChange(next); }
  };
  const ref = useRef<{ scrollTo: (o: { y: number; animated: boolean }) => void } | null>(null);
  // Only the starting row is handed to the scroll view. Passing the live value
  // made every change re-apply the offset, which cut a fling short and snapped
  // the wheel back mid-scroll.
  const [startY] = useState(value * WHEEL_ROW);
  // A lift without a flick may send no momentum events, so settle shortly after
  // the drag ends unless a momentum scroll takes over.
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelPending = () => { if (pending.current) { clearTimeout(pending.current); pending.current = null; } };
  useEffect(() => cancelPending, []);
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <ScrollView
        ref={ref as never}
        onLayout={() => ref.current?.scrollTo({ y: startY, animated: false })}
        accessibilityLabel={trMaybe(label)}
        style={{ height: WHEEL_ROW * WHEEL_VISIBLE, alignSelf: 'stretch' }}
        contentContainerStyle={{ paddingVertical: WHEEL_ROW * Math.floor(WHEEL_VISIBLE / 2) }}
        contentOffset={{ x: 0, y: startY }}
        showsVerticalScrollIndicator={false}
        snapToInterval={WHEEL_ROW}
        decelerationRate="fast"
        nestedScrollEnabled
        onScrollBeginDrag={cancelPending}
        onMomentumScrollBegin={cancelPending}
        onMomentumScrollEnd={(e) => { cancelPending(); settle(e.nativeEvent.contentOffset.y); }}
        onScrollEndDrag={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          cancelPending();
          pending.current = setTimeout(() => { pending.current = null; settle(y); }, 120);
        }}>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={{ height: WHEEL_ROW, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={[styles.wheelText, i === value ? { color: colors.text, fontWeight: '600' } : null]}>{format(i)}</Text>
          </View>
        ))}
      </ScrollView>
      <T variant="tiny" center style={{ marginTop: space.xs }}>{label}</T>
    </View>
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Human time string for a duration: 1:02:03, 4:05.20, 9.85 s. */
export function formatDurationEntry(total: number, fraction = false): string {
  const cs = Math.round(total * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const sec = Math.floor((cs % 6000) / 100);
  const frac = fraction ? `.${pad2(cs % 100)}` : '';
  if (h > 0) return `${h}:${pad2(m)}:${pad2(sec)}${frac}`;
  if (m > 0) return `${m}:${pad2(sec)}${frac}`;
  return `${sec}${frac} s`;
}

/**
 * Duration entry through a wheel picker sheet (hours / minutes / seconds, and
 * optionally hundredths for sprints); reports total seconds.
 * Built in JS so it works in OTA updates without a new native module.
 */
export function DurationField({ label, seconds, onChange, error, showHours = true, showSeconds = true, fraction = false, maxSeconds, hint, trigger }: { label: string; seconds: number | null; onChange: (s: number | null) => void; error?: string; showHours?: boolean; showSeconds?: boolean; fraction?: boolean; maxSeconds?: number; hint?: string; /** Draws its own control in place of the field (the session ring); calling `open` shows the picker. */ trigger?: (open: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const mounted = useLinger(open);
  const split = (total: number | null) => {
    const cs = Math.round((total ?? 0) * 100);
    return { h: Math.floor(cs / 360000), m: Math.floor((cs % 360000) / 6000), s: Math.floor((cs % 6000) / 100), c: cs % 100 };
  };
  const [draft, setDraft] = useState(split(seconds));
  const withMinutes = showHours || maxSeconds === undefined || maxSeconds >= 60;
  const hourCount = maxSeconds ? Math.max(1, Math.ceil(maxSeconds / 3600)) + 1 : 24;
  const secondCount = !withMinutes && maxSeconds ? Math.ceil(maxSeconds) + 1 : 60;
  const openSheet = () => { tap(); setDraft(split(seconds)); setOpen(true); };
  const commit = () => {
    const total = (showHours ? draft.h * 3600 : 0) + (withMinutes ? draft.m * 60 : 0) + (showSeconds ? draft.s : 0) + (fraction ? draft.c / 100 : 0);
    onChange(total > 0 ? Math.round(total * 100) / 100 : null);
    setOpen(false);
  };
  const shown = seconds ? (showSeconds ? formatDurationEntry(seconds, fraction) : `${Math.floor(seconds / 3600)} h ${pad2(Math.floor((seconds % 3600) / 60))} min`) : '';
  return (
    <View style={trigger ? null : { marginBottom: space.lg }}>
      {trigger ? trigger(openSheet) : (
        <>
          <T variant="label" style={{ marginBottom: space.xs }}>{label}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(label)} accessibilityValue={{ text: shown || trMaybe('Not set') }} accessibilityHint={trMaybe('Opens the time picker')} onPress={openSheet} style={[styles.input, { justifyContent: 'center' }, error ? { borderColor: colors.danger } : null]}>
            <T variant="body" color={shown ? colors.text : colors.textMuted}>{shown || 'Tap to set'}</T>
          </Pressable>
        </>
      )}
      {error ? <T variant="small" color={colors.danger} style={{ marginTop: space.xs }}>{error}</T> : hint ? <T variant="tiny" style={{ marginTop: space.xs }}>{hint}</T> : null}
      {mounted ? (
        <Modal transparent animationType="fade" visible={open} onRequestClose={() => setOpen(false)}>
          {/* The backdrop is a sibling of the sheet, not its parent: a Pressable
              wrapping the wheels claims the touch before their scroll views can. */}
          <View style={styles.pickerOverlay}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={trMaybe('Close')} onPress={() => setOpen(false)} />
            {/* No Reanimated entering here: a layout animation around scroll views inside a native Modal leaves the wheels dead on some devices. */}
            <View style={styles.pickerSheet}>
              <SheetTitle kind="Duration" label={label} />
              <View style={{ alignSelf: 'stretch' }}>
                <View pointerEvents="none" style={styles.wheelBand} />
                <Row gap={space.sm} align="flex-start">
                  {showHours ? <WheelColumn label="hours" count={hourCount} value={Math.min(draft.h, hourCount - 1)} onChange={(h) => setDraft((d) => ({ ...d, h }))} format={String} /> : null}
                  {withMinutes ? <WheelColumn label="min" count={60} value={draft.m} onChange={(m) => setDraft((d) => ({ ...d, m }))} format={showHours ? pad2 : String} /> : null}
                  {showSeconds ? <WheelColumn label="sec" count={secondCount} value={Math.min(draft.s, secondCount - 1)} onChange={(s) => setDraft((d) => ({ ...d, s }))} format={withMinutes ? pad2 : String} /> : null}
                  {fraction ? <WheelColumn label="1/100 s" count={100} value={draft.c} onChange={(c) => setDraft((d) => ({ ...d, c }))} format={(v) => `.${pad2(v)}`} /> : null}
                </Row>
              </View>
              <Button label="Done" onPress={commit} style={{ marginTop: space.md, alignSelf: 'stretch' }} />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

export function Chip({ label, selected, onPress, color = colors.text, icon, accessibilityLabel, haptic = true }: { label: string; selected?: boolean; onPress?: () => void; color?: string; icon?: IconName; /** Overrides the spoken label, e.g. to say the selected state outright. */ accessibilityLabel?: string; /** false: the caller gives its own feedback (e.g. `removed`). */ haptic?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={trMaybe(accessibilityLabel ?? label)}
      accessibilityState={{ selected: !!selected }}
      disabled={!onPress}
      // 36 pt tall to keep rows compact; the slop brings the touch area to the 44 pt minimum.
      hitSlop={(HIT - 36) / 2}
      onPress={() => { if (haptic) tap(); onPress?.(); }}
      style={[styles.chip, selected ? { borderColor: `${color}AA`, backgroundColor: `${color}14` } : null]}>
      {icon ? <Icon name={icon} size={14} color={selected ? color : colors.textMuted} /> : null}
      <Text style={[styles.chipLabel, selected ? { color: readable(color) } : null]}>{label}</Text>
    </Pressable>
  );
}

/** `dot` marks a segment holding something to act on, the same red dot as the tab bar. */
export function Segmented<V extends string>({ options, value, onChange }: { options: { value: V; label: string; dot?: boolean }[]; value: V; onChange: (v: V) => void }) {
  // Segments are as wide as their label needs, plus an equal share of what is left, so long labels do not
  // run into their neighbours. The highlight slides between them, taking each one's measured place and width.
  const [boxes, setBoxes] = useState<Partial<Record<string, { x: number; width: number }>>>({});
  const box = boxes[value];
  const x = box?.x;
  const width = box?.width;
  const offset = useSharedValue(0);
  const size = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (x === undefined || width === undefined) return;
    // First measure: place it without a slide.
    const to = (target: number) => (placed.current ? withSpring(target, { damping: 20, stiffness: 240, mass: 0.8 }) : target);
    offset.set(to(x));
    size.set(to(width));
    placed.current = true;
  }, [x, width, offset, size]);
  const indicator = useAnimatedStyle(() => ({ width: size.value, transform: [{ translateX: offset.value }] }));
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {box ? <Animated.View pointerEvents="none" style={[styles.segmentIndicator, indicator]} /> : null}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityLabel={trMaybe(o.dot ? `${o.label}, something waiting` : o.label)} accessibilityState={{ selected: active }} onPress={() => { tap(); onChange(o.value); }} style={[styles.segment, active && !box ? styles.segmentActive : null]}
            onLayout={(e) => {
              const next = { x: e.nativeEvent.layout.x, width: e.nativeEvent.layout.width };
              setBoxes((all) => (all[o.value]?.x === next.x && all[o.value]?.width === next.width ? all : { ...all, [o.value]: next }));
            }}
          >
            <View style={styles.segmentInner}>
              <Text style={[styles.segmentLabel, active ? { color: colors.text } : null]} numberOfLines={1}>{o.label}</Text>
              {o.dot ? <Animated.View entering={motion.pop} exiting={motion.exit} style={styles.segmentDot} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ label, description, value, onChange }: { label: string; description?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row style={{ paddingVertical: space.md, minHeight: HIT }}>
      <View style={{ flex: 1 }}>
        <T variant="body">{label}</T>
        {description ? <T variant="small">{description}</T> : null}
      </View>
      <Switch accessibilityLabel={trMaybe(label)} value={value} onValueChange={onChange} trackColor={{ true: colors.gold, false: colors.lineStrong }} thumbColor={value ? colors.text : colors.textMuted} />
    </Row>
  );
}

// ───────────────────────── Progress ─────────────────────────

/** Animated bar. `marker` draws a tick (used for an attribute's peak). */
export function ProgressBar({ value, max = 100, color = colors.gold, height = 4, marker, track = colors.line, from = 0 }: { value: number; max?: number; color?: string; height?: number; marker?: number | null; track?: string; /** Where the fill starts before it animates to `value` (same scale). */ from?: number }) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const progress = useSharedValue(max > 0 ? Math.max(0, Math.min(1, from / max)) : 0);
  useEffect(() => {
    progress.value = withTiming(ratio, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [ratio, progress]);
  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max, now: Math.round(value) }}>
      <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: color }, fill]} />
      {marker != null && max > 0 ? <View style={{ position: 'absolute', left: `${Math.max(0, Math.min(1, marker / max)) * 100}%`, top: 0, width: 2, height, backgroundColor: colors.text, opacity: 0.85 }} /> : null}
    </View>
  );
}

export function Pill({ label, color = colors.textMuted, icon, art }: { label: string; color?: string; icon?: IconName; /** A small picture in place of the icon. */ art?: ReactNode }) {
  return (
    <View style={[styles.pill, { backgroundColor: `${color}1A` }]}>
      {art ?? (icon ? <Icon name={icon} size={12} color={color} /> : null)}
      <Text style={[styles.pillLabel, { color }]}>{label}</Text>
    </View>
  );
}

// ───────────────────────── States ─────────────────────────

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={styles.state} accessibilityRole="progressbar" accessibilityLabel={trMaybe(label)}>
      <ActivityIndicator color={colors.textMuted} />
      <T variant="small" style={{ marginTop: space.md }}>{label}</T>
    </View>
  );
}

export function EmptyState({ icon = 'compass', title, body, action, onAction }: { icon?: IconName; title: string; body?: string; action?: string; onAction?: () => void }) {
  return (
    <Animated.View entering={motion.enter} style={styles.state}>
      <Icon name={icon} size={36} color={colors.textFaint} />
      <T variant="heading" center style={{ marginTop: space.md }}>{title}</T>
      {body ? <T variant="small" center style={{ marginTop: space.xs, maxWidth: 300 }}>{body}</T> : null}
      {action && onAction ? <Button label={action} onPress={onAction} variant="secondary" small style={{ marginTop: space.lg }} /> : null}
    </Animated.View>
  );
}

/** A failed request, shown where the data would have been, never swallowed. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const offline = error instanceof ApiError && error.isNetwork;
  return (
    <Animated.View entering={motion.enter} style={styles.state} accessibilityRole="alert">
      <Icon name={offline ? 'link' : 'warning'} size={36} color={colors.warning} />
      <T variant="heading" center style={{ marginTop: space.md }}>{offline ? 'No connection' : 'That did not load'}</T>
      <T variant="small" center style={{ marginTop: space.xs, maxWidth: 300 }}>{errorMessage(error)}</T>
      {onRetry ? <Button label="Try again" onPress={onRetry} variant="secondary" small icon="refresh" style={{ marginTop: space.lg }} /> : null}
    </Animated.View>
  );
}

/** Inline message block for form-level errors, warnings and notes. */
export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: string; children: ReactNode }) {
  const color = { info: colors.lume, warning: colors.warning, danger: colors.danger, success: colors.success }[tone];
  const icon: IconName = tone === 'success' ? 'check' : tone === 'info' ? 'info' : 'warning';
  return (
    <Animated.View entering={motion.enter} exiting={motion.exit} style={[styles.notice, { backgroundColor: `${color}12` }]} accessibilityRole={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={icon} size={18} color={color} />
      <View style={{ flex: 1 }}>
        {title ? <T variant="bodyStrong" color={color}>{title}</T> : null}
        {typeof children === 'string' ? <T variant="small" color={colors.text}>{children}</T> : children}
      </View>
    </Animated.View>
  );
}

/** Standard wrapper for a query: loading → error → empty → content. */
export function Async<D>({ query, children, empty }: { query: { data: D | undefined; error: unknown; isLoading: boolean; refetch: () => unknown }; children: (data: D) => ReactNode; empty?: ReactNode }) {
  if (query.isLoading) return <Loading />;
  if (query.error && query.data === undefined) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined || query.data === null) return <>{empty ?? null}</>;
  // Content fades in once it arrives instead of popping over the spinner.
  // Grows into spare room but keeps its content height (no zero flex-basis), so two blocks in
  // one scroll view do not split the page evenly and leave a gap under the shorter one.
  return <Animated.View entering={motion.fade} style={{ flexGrow: 1, flexShrink: 1 }}>{children(query.data)}</Animated.View>;
}

/** A tappable list row with an icon, title, detail and chevron. */
export function ListItem({ icon, title, detail, right, onPress, color = colors.textMuted, destructive }: { icon?: IconName; title: string; detail?: string; right?: ReactNode; onPress?: () => void; color?: string; destructive?: boolean }) {
  return (
    <Pressable accessibilityRole={onPress ? containerRole : undefined} disabled={!onPress} onPress={() => { tap(); onPress?.(); }} style={({ pressed }) => [styles.listItem, pressed ? { opacity: 0.7 } : null]}>
      {icon ? <Icon name={icon} size={20} color={destructive ? colors.danger : color} /> : null}
      <View style={{ flex: 1 }}>
        {/* Two lines, not one: Portuguese titles run longer and must not be cut off. */}
        <T variant="body" color={destructive ? colors.danger : colors.text} numberOfLines={2}>{title}</T>
        {detail ? <T variant="small" numberOfLines={2}>{detail}</T> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevronRight" size={16} color={colors.textFaint} /> : null)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  liveBanner: { position: 'absolute', zIndex: 20, top: 0, left: 0, right: 0, paddingHorizontal: space.lg, backgroundColor: colors.surfaceRaised, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.goldDeep, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  liveLabel: { color: colors.gold, fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  liveType: { flex: 1, color: colors.textMuted, fontSize: 12 },
  liveTime: { color: colors.text, fontSize: 16, fontVariant: ['tabular-nums'], fontWeight: '600' },
  liveSets: { color: colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: HIT, marginBottom: space.md },
  headerButton: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center', marginLeft: -space.sm },
  pinned: { position: 'absolute', left: 0, right: 0, paddingTop: space.xs, paddingBottom: space.sm, backgroundColor: colors.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  pinnedInner: { paddingHorizontal: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: colors.bg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg + 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  button: { minHeight: 50, borderRadius: radius.pill, paddingHorizontal: space.lg, paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, flexShrink: 1 },
  buttonLabel: { fontFamily: typography.body.fontFamily, fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: 0.1, textAlign: 'center', flexShrink: 1 },
  fieldAccessory: { position: 'absolute', right: space.sm, top: 0, bottom: 0, justifyContent: 'center' },
  input: { minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.surfaceRaised, paddingHorizontal: space.md, paddingVertical: space.sm, color: colors.text, fontSize: 16, textAlignVertical: 'center' },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.field },
  chipLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '500' },
  segmented: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, padding: SEGMENT_PAD },
  segmentIndicator: { position: 'absolute', top: SEGMENT_PAD, bottom: SEGMENT_PAD, left: 0, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised },
  segment: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, paddingHorizontal: space.xs },
  segmentActive: { backgroundColor: colors.surfaceRaised },
  segmentLabel: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.textMuted },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm + 2, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  pillLabel: { fontSize: 11, fontWeight: '500', letterSpacing: 0.2 },
  state: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.xxxl, paddingHorizontal: space.xl },
  notice: { flexDirection: 'row', gap: space.sm, padding: space.md + 2, borderRadius: radius.md, marginBottom: space.lg },
  pickerOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  signToggle: { width: 56, marginTop: 14 + space.xs, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 0 },
  signToggleText: { fontSize: 22, color: colors.textMuted, fontWeight: '600' },
  wheelBand: { position: 'absolute', left: 0, right: 0, top: WHEEL_ROW * Math.floor(WHEEL_VISIBLE / 2), height: WHEEL_ROW, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  wheelText: { fontSize: 22, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  pickerSheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, alignItems: 'center' },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.sm },
  segmentInner: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  segmentDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.danger },
  badgeDot: { position: 'absolute', top: 6, right: 4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeDotText: { fontSize: 10, fontWeight: '700', color: colors.textInverse },
});
