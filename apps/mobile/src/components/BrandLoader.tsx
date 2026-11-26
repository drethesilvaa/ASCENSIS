import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { tr } from '@/lib/i18n';
import { SPLASH_BG, SPLASH_IMAGE } from '@/theme/scheme';

/**
 * Full-screen brand cover drawn exactly like the launch splash (same image,
 * size and background), with a gentle pulse. Shown while the app restarts for
 * a language or theme change and while it boots, so there is never a blank
 * screen between the old app, the native reload screen and the new one.
 */
export function BrandLoader() {
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.55, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={styles.cover} accessibilityRole="progressbar" accessibilityLabel={tr('Loading')}>
      <Animated.Image source={SPLASH_IMAGE} style={[styles.logo, { opacity: pulse }]} resizeMode="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: SPLASH_BG, alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
  // Matches `imageWidth: 300` of the expo-splash-screen plugin in app.json.
  logo: { width: 300, height: 300 },
});
