import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeOutUp, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { Icon, Text } from '@/components/ui';
import { useScreenInsets } from '@/lib/screenInsets';
import { useRewards, type Reward } from '@/stores/rewards';
import { colors, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const SHOWN_MS = 1900;

/** Counts from 0 up to the reward in about half a second. */
function useCountUp(target: number, duration = 550) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let frame = 0;
    const start = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

function Toast({ reward }: { reward: Reward }) {
  const clear = useRewards((s) => s.clear);
  const xp = useCountUp(reward.xp);
  const glow = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    glow.value = withSequence(withDelay(120, withTiming(1, { duration: 260 })), withTiming(0, { duration: 700, easing: Easing.out(Easing.quad) }));
    spin.value = withSpring(1, { damping: 8, stiffness: 140 });
    const timer = setTimeout(() => clear(reward.id), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [reward.id, clear, glow, spin]);

  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value * 0.3, transform: [{ scale: 1 + glow.value * 0.18 }] }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${(1 - spin.value) * -90}deg` }, { scale: 0.6 + spin.value * 0.4 }] }));

  return (
    <Animated.View entering={ZoomIn.springify().damping(13).stiffness(240)} exiting={FadeOutUp.duration(260)} style={styles.toast} accessibilityLiveRegion="polite" accessibilityLabel={trMaybe(`${reward.xp} XP claimed. ${reward.label}`)}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, glowStyle]} />
      <Animated.View style={[styles.icon, iconStyle]}>
        <Icon name="sparkle" size={18} color={colors.textInverse} />
      </Animated.View>
      <View style={{ flexShrink: 1 }}>
        <Text style={styles.xp}>+{xp} XP</Text>
        <Text style={styles.label} numberOfLines={1}>{reward.label}</Text>
      </View>
    </Animated.View>
  );
}

/** Mounted once at the root, above every screen. */
export function RewardToastHost() {
  const current = useRewards((s) => s.current);
  const insets = useScreenInsets();
  return (
    <View pointerEvents="none" style={[styles.host, { top: insets.top + space.sm }]}>
      {current ? <Toast key={current.id} reward={current} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 100, elevation: 100 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.sm, paddingRight: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gold, maxWidth: 340, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12 },
  glow: { borderRadius: radius.pill, backgroundColor: colors.gold },
  icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  xp: { color: colors.gold, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { color: colors.textMuted, fontSize: 12 },
});
