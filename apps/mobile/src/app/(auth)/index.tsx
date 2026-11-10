import { router } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { RankCrest } from '@/components/art/Crest';
import { Button, Screen, T } from '@/components/ui';
import { colors, space } from '@/theme';

export default function Welcome() {
  return (
    <Screen scroll={false} contentStyle={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View entering={FadeInDown.duration(700)} style={{ alignItems: 'center' }}>
          <RankCrest rankKey="apex_ascendant" size={112} />
          <T variant="display" center style={{ marginTop: space.xl, fontSize: 40, lineHeight: 48, letterSpacing: 6 }}>ASCENSIS</T>
          <T variant="label" color={colors.gold} center style={{ marginTop: space.xs }}>The real world is the climb</T>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(350).duration(700)}>
          <T variant="lore" center style={{ marginTop: space.xxl, maxWidth: 320 }}>
            Every run, every lift, every honest night of sleep wakes the Lume a little further. Your training is the story. You are the one it is about.
          </T>
        </Animated.View>
      </View>
      <Animated.View entering={FadeInDown.delay(650).duration(600)} style={{ gap: space.md }}>
        <Button label="Begin your Ascent" onPress={() => router.push('/sign-up')} />
        <Button label="I already have an account" variant="ghost" onPress={() => router.push('/sign-in')} />
      </Animated.View>
    </Screen>
  );
}
