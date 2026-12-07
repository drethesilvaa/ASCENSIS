import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { AuthLink } from '@/components/AuthLink';
import { Button, Icon, Row, T, type IconName } from '@/components/ui';
import { copy } from '@/edition';
import { getLocale, setLanguagePreference } from '@/lib/i18n';
import { useScreenInsets } from '@/lib/screenInsets';
import { colors, space } from '@/theme';

const HERO = require('../../../assets/images/welcome-hero.jpg');

/** Three reasons to sign up, short enough to read in one glance. */
const POINTS: { icon: IconName; text: string }[] = [
  { icon: 'mountain', text: 'Ranks earned from real results, never bought' },
  { icon: 'swords', text: 'Lifting, running, cycling, jiu-jitsu and more' },
  { icon: 'moon', text: 'Sleep and rest days count too' },
];

/** EN | PT switch, so people pick their language before reading anything else. */
function LanguageSwitch() {
  const current = getLocale();
  return (
    <View style={styles.lang} accessibilityRole="tablist">
      {(['en', 'pt'] as const).map((l) => {
        const active = current === l;
        return (
          <Pressable
            key={l}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={l === 'en' ? 'English' : 'Português'}
            hitSlop={6}
            onPress={() => { if (!active) void setLanguagePreference(l); }}
            style={[styles.langOption, active ? styles.langActive : null]}>
            <T variant="small" color={active ? '#0B0D14' : '#FFFFFF'} style={{ fontWeight: '700' }}>{l.toUpperCase()}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function Welcome() {
  const insets = useScreenInsets();
  const { height } = useWindowDimensions();
  const heroHeight = Math.round(height * 0.62);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* The climb: full-bleed art that fades into the page, so the copy below sits on solid colour in both themes. */}
      <View style={[StyleSheet.absoluteFill, { height: heroHeight }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Image source={HERO} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000000" stopOpacity={0.45} />
              <Stop offset="0.25" stopColor="#000000" stopOpacity={0} />
              <Stop offset="0.6" stopColor={colors.bg} stopOpacity={0} />
              <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
        </Svg>
      </View>

      <Row style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, justifyContent: 'space-between' }}>
        <Row gap={space.sm}>
          <AscensisLogo size={32} color="#FFFFFF" />
          <T variant="bodyStrong" color="#FFFFFF" style={{ letterSpacing: 3 }}>ASCENSIS</T>
        </Row>
        <LanguageSwitch />
      </Row>

      <View style={{ flex: 1 }} />

      <View style={{ paddingHorizontal: space.lg, paddingBottom: insets.bottom + space.lg }}>
        <Animated.View entering={FadeInDown.duration(600)}>
          <T variant="display" style={{ fontSize: 38, lineHeight: 44 }}>{`${copy.welcomeTagline}.`}</T>
          <View style={{ marginTop: space.lg, gap: space.sm }}>
            {POINTS.map((p) => (
              <Row key={p.icon} gap={space.sm}>
                <Icon name={p.icon} size={18} color={colors.gold} />
                <T variant="body" color={colors.textMuted} style={{ flex: 1 }}>{p.text}</T>
              </Row>
            ))}
          </View>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(250).duration(600)} style={{ marginTop: space.xl }}>
          <Button label={copy.welcomeAction} onPress={() => router.push('/sign-up')} />
          <AuthLink lead="Already have an account?" action="Sign in" onPress={() => router.push('/sign-in')} />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lang: { flexDirection: 'row', padding: 3, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.25)' },
  langOption: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  langActive: { backgroundColor: '#FFFFFF' },
});
