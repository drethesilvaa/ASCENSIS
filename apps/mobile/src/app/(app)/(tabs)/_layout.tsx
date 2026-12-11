import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { GlassView } from 'expo-glass-effect';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import Reanimated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FLOATING_BAR_GAP, floatingGlassBar, setTabBarMinimized, TAB_BAR_HEIGHT, tabBarMinimized, TabBarOverlapContext, useTabAttention, type TabRoute } from '@/components/nav/tabBar';
import { Icon, motion, type IconName, Text } from '@/components/ui';
import { colors, scheme, space } from '@/theme';
import { useLiveActivity } from '@/stores/liveActivity';
import { copy } from '@/edition';
import { trMaybe, useT } from '@/lib/i18n';
import { useCycleSettings } from '@/api/cycle';
import { cycleOffered, cycleUsable } from '@/components/cycle/CycleCards';
import { useMe } from '@/api/hooks';
import { cyclePalette } from '@/components/cycle/Blossom';

/** One line of the 10 pt label; it folds to 0 when the bar shrinks. */
const LABEL_HEIGHT = 13;

const TABS: Record<TabRoute, { label: string; icon: IconName }> = {
  index: { label: 'Home', icon: 'home' },
  quests: { label: copy.questsTab, icon: 'scroll' },
  realm: { label: copy.realmTab, icon: 'banner' },
  character: { label: copy.characterTab, icon: 'helm' },
};

/** A tab's icon gives a small springy lift when its tab becomes the current one. */
function TabIcon({ name, focused }: { name: IconName; focused: boolean }) {
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const first = useRef(true);
  useEffect(() => {
    // No bounce for the tab the app opens on.
    if (first.current) { first.current = false; return; }
    if (!focused) return;
    scale.value = withSequence(withSpring(1.18, { damping: 10, stiffness: 420, mass: 0.5 }), withSpring(1, { damping: 12, stiffness: 260 }));
    lift.value = withSequence(withSpring(-3, { damping: 10, stiffness: 420, mass: 0.5 }), withSpring(0, { damping: 12, stiffness: 260 }));
  }, [focused, scale, lift]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }, { scale: scale.value }] }));
  return (
    <Reanimated.View style={style}>
      <Icon name={name} size={22} color={focused ? colors.text : colors.textFaint} />
    </Reanimated.View>
  );
}

/**
 * Four destinations and, in the middle, the one action the app exists for:
 * logging what you just did. It is always one tap away.
 */
function TabBar({ state, navigateToTab, emitter }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const liveActivity = useLiveActivity((s) => s.startedAt !== null);
  const [actionOpen, setActionOpen] = useState(false);
  const { t } = useT();
  // The cycle shortcut appears in the + menu only for athletes who turned the feature on (never for a male profile).
  const cycleSettings = useCycleSettings().data;
  const cycleOn = cycleOffered(useMe().data?.profile.sex) && cycleUsable(cycleSettings);
  const [actionProgress] = useState(() => new Animated.Value(0));
  const attention = useTabAttention();

  // Full size again whenever the tab changes or the + menu opens (the menu is laid out for it).
  useEffect(() => { setTabBarMinimized(false); }, [state.index]);
  useEffect(() => { if (actionOpen) setTabBarMinimized(false); }, [actionOpen]);
  // Scrolling down a tab shrinks the floating bar (iOS 26 style); labels fold away, icons stay.
  const shrinkStyle = useAnimatedStyle(() => {
    const m = tabBarMinimized.value;
    return { transform: [{ translateY: interpolate(m, [0, 1], [0, 7]) }, { scale: interpolate(m, [0, 1], [1, 0.84]) }] };
  });
  const labelStyle = useAnimatedStyle(() => {
    const m = tabBarMinimized.value;
    return { height: interpolate(m, [0, 1], [LABEL_HEIGHT, 0]), marginTop: interpolate(m, [0, 1], [0, -3]), opacity: interpolate(m, [0, 0.5], [1, 0], Extrapolation.CLAMP) };
  });

  useEffect(() => {
    Animated.spring(actionProgress, { toValue: actionOpen ? 1 : 0, useNativeDriver: true, damping: 16, stiffness: 220, mass: 0.7 }).start();
  }, [actionOpen, actionProgress]);
  const item = (routeName: TabRoute) => {
    const index = state.routes.findIndex((r) => r.name === routeName);
    const route = state.routes[index];
    const tab = TABS[routeName];
    if (!route || !tab) return null;
    const focused = state.index === index;
    const needsAttention = attention[routeName];
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityLabel={trMaybe(needsAttention ? `${tab.label}, something waiting` : tab.label)}
        accessibilityState={{ selected: focused }}
        onPress={() => {
          // Announce the press so the screen can react: tapping the tab you are
          // already on scrolls it back to the top (see useScrollToTop in Screen).
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
        style={styles.tab}>
        <View>
          <TabIcon name={tab.icon} focused={focused} />
          {needsAttention ? <Reanimated.View entering={motion.pop} exiting={motion.exit} style={styles.dot} /> : null}
        </View>
        <Reanimated.View style={[styles.labelBox, floatingGlassBar ? labelStyle : null]}>
          <Text numberOfLines={1} style={[styles.label, focused ? { color: colors.text } : null]}>{tab.label}</Text>
        </Reanimated.View>
      </Pressable>
    );
  };

  const barStyle = floatingGlassBar
    ? [styles.floatingBar, { bottom: Math.max(insets.bottom - 12, FLOATING_BAR_GAP) }]
    : [styles.bar, { paddingBottom: insets.bottom, height: TAB_BAR_HEIGHT + insets.bottom }];

  return (
    <Reanimated.View style={[barStyle, floatingGlassBar ? shrinkStyle : null]}>
      {!liveActivity ? (
        <>
        {/* Dims the screen while the sheet is open (on the floating bar also beside and below it, drawn behind the bar so only the bar stays lit); tapping it closes the sheet. */}
        <Animated.View accessibilityElementsHidden={!actionOpen} importantForAccessibility={actionOpen ? 'auto' : 'no-hide-descendants'} pointerEvents={actionOpen ? 'auto' : 'none'} style={[floatingGlassBar ? styles.actionBackdropFloating : styles.actionBackdrop, { opacity: actionProgress }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close activity actions')} onPress={() => setActionOpen(false)} style={StyleSheet.absoluteFill} />
        </Animated.View>
        </>
      ) : null}
      {floatingGlassBar ? <GlassView glassEffectStyle="regular" colorScheme={scheme} isInteractive style={styles.glass} /> : null}
      {!liveActivity ? (
        <>
        <Animated.View accessibilityElementsHidden={!actionOpen} importantForAccessibility={actionOpen ? 'auto' : 'no-hide-descendants'} pointerEvents={actionOpen ? 'auto' : 'none'} style={[styles.actionMenu, { opacity: actionProgress, transform: [{ translateY: actionProgress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}>
          <View style={styles.actionSheet}>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Start a live activity')} onPress={() => { setActionOpen(false); router.push('/start'); }} style={({ pressed }) => [styles.actionChoice, pressed ? styles.actionPressed : null]}>
            <View style={[styles.actionBubble, { backgroundColor: colors.text }]}><Icon name="clock" size={20} color={colors.textInverse} /></View>
            <View style={styles.actionText}>
              <Text numberOfLines={1} style={styles.actionTitle}>Start live</Text>
              <Text numberOfLines={1} style={styles.actionSub}>Timer runs while you train</Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Log a completed activity')} onPress={() => { setActionOpen(false); router.push('/log'); }} style={({ pressed }) => [styles.actionChoice, pressed ? styles.actionPressed : null]}>
            <View style={[styles.actionBubble, { backgroundColor: colors.text }]}><Icon name="check" size={20} color={colors.textInverse} /></View>
            <View style={styles.actionText}>
              <Text numberOfLines={1} style={styles.actionTitle}>Log</Text>
              <Text numberOfLines={1} style={styles.actionSub}>Something you already did</Text>
            </View>
          </Pressable>
          {cycleOn ? (
            // With cycle tracking on, logging a day is one tap from anywhere, beside logging a session.
            <Pressable accessibilityRole="button" accessibilityLabel={t('c.screen.title')} onPress={() => { setActionOpen(false); router.push('/cycle'); }} style={({ pressed }) => [styles.actionChoice, pressed ? styles.actionPressed : null]}>
              <View style={[styles.actionBubble, { backgroundColor: cyclePalette.rose }]}><Icon name="leaf" size={20} color={cyclePalette.onRose} /></View>
              <View style={styles.actionText}>
                <Text numberOfLines={1} style={styles.actionTitle}>{t('c.screen.title')}</Text>
                <Text numberOfLines={1} style={styles.actionSub}>How you feel today</Text>
              </View>
            </Pressable>
          ) : null}
          </View>
        </Animated.View>
        </>
      ) : null}
      {item('index')}
      {item('quests')}
      <View style={styles.tab}>
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(liveActivity ? 'Return to active activity' : actionOpen ? 'Close activity actions' : 'Open activity actions')} onPress={() => liveActivity ? router.push('/start') : setActionOpen((open) => !open)} style={({ pressed }) => [styles.log, liveActivity ? { backgroundColor: colors.gold } : null, pressed ? { transform: [{ scale: 0.95 }] } : null]}>
          <Icon name={liveActivity ? 'clock' : actionOpen ? 'close' : 'plus'} size={26} color={liveActivity ? colors.bg : colors.textInverse} strokeWidth={2.2} />
        </Pressable>
      </View>
      {item('realm')}
      {item('character')}
    </Reanimated.View>
  );
}

export default function TabsLayout() {
  return (
    <TabBarOverlapContext.Provider value={floatingGlassBar ? TAB_BAR_HEIGHT : 0}>
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg }, animation: 'shift', transitionSpec: { animation: 'timing', config: { duration: 180 } } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="quests" />
      <Tabs.Screen name="realm" />
      <Tabs.Screen name="character" />
    </Tabs>
    </TabBarOverlapContext.Provider>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'relative', flexDirection: 'row', backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingHorizontal: space.sm },
  floatingBar: { position: 'absolute', left: space.lg, right: space.lg, height: TAB_BAR_HEIGHT, flexDirection: 'row', paddingHorizontal: space.xs, borderRadius: TAB_BAR_HEIGHT / 2 },
  glass: { ...StyleSheet.absoluteFill, borderRadius: TAB_BAR_HEIGHT / 2 },
  dot: { position: 'absolute', top: -1, right: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 48 },
  labelBox: { height: LABEL_HEIGHT, overflow: 'hidden', justifyContent: 'center' },
  label: { fontSize: 10, fontWeight: '500', letterSpacing: 0.2, color: colors.textFaint },
  log: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', shadowColor: '#3C342A', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 10 },
  actionBackdrop: { position: 'absolute', zIndex: 9, top: -4000, bottom: '100%', left: -200, right: -200, backgroundColor: 'rgba(0,0,0,0.35)' },
  actionBackdropFloating: { position: 'absolute', top: -4000, bottom: -4000, left: -200, right: -200, backgroundColor: 'rgba(0,0,0,0.35)' },
  actionMenu: { position: 'absolute', zIndex: 10, bottom: TAB_BAR_HEIGHT + 10, left: 0, right: 0, paddingHorizontal: space.sm, alignItems: 'center' },
  actionSheet: { width: '100%', maxWidth: 320, backgroundColor: colors.bg, borderRadius: 20, padding: space.xs, shadowColor: '#3C342A', shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12 },
  actionChoice: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.sm, borderRadius: 14 },
  actionPressed: { backgroundColor: colors.line },
  actionBubble: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionText: { flex: 1, gap: 1 },
  actionTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  actionSub: { color: colors.textFaint, fontSize: 12 },
});
