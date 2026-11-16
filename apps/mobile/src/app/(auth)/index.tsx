import { router } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { Button, Screen, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

export default function Welcome() {
  return (
    <Screen scroll={false} contentStyle={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View entering={FadeInDown.duration(700)} style={{ alignItems: 'center' }}>
          <AscensisLogo size={112} />
          <T variant="wordmark" center style={{ marginTop: space.xl }}>ASCENSIS</T>
          <T variant="label" color={colors.gold} center style={{ marginTop: space.xs }}>{copy.welcomeTagline}</T>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(350).duration(700)}>
          <T variant="lore" center style={{ marginTop: space.xxl, maxWidth: 320 }}>
            {copy.welcomeBody}
          </T>
        </Animated.View>
      </View>
      <Animated.View entering={FadeInDown.delay(650).duration(600)} style={{ gap: space.md }}>
        <Button label={copy.welcomeAction} onPress={() => router.push('/sign-up')} />
        <Button label="I already have an account" variant="ghost" onPress={() => router.push('/sign-in')} />
      </Animated.View>
    </Screen>
  );
}
