import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { artFor } from './manifest';
import { colors, radius } from '@/theme';

type WorldBannerProps = {
  screen: 'quests' | 'realm' | 'character';
  style?: StyleProp<ViewStyle>;
};

/** Shared-world scene banner. The art is atmospheric; screen copy remains primary. */
export function WorldBanner({ screen, style }: WorldBannerProps) {
  const source = artFor('banner', screen);
  if (!source) return null;
  return (
    <View style={[styles.frame, style]} accessibilityElementsHidden>
      <Image source={source} resizeMode="cover" style={styles.image} />
      <View pointerEvents="none" style={styles.fade} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 132, marginHorizontal: -4, marginBottom: 18, overflow: 'hidden', borderRadius: radius.lg, backgroundColor: colors.surfaceSunken },
  image: { width: '100%', height: '100%' },
  fade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(43, 42, 39, 0.10)' },
});
