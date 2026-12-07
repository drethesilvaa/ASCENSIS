import { memo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { monoEmblemXml } from './ascensisMonoXml';
import { trMaybe } from '@/lib/i18n';
import { colors } from '@/theme';

/** Bundled brand mark, inlined as XML so it renders offline and in Expo Go. Pass white on photos and share cards. */
export const AscensisLogo = memo(function AscensisLogo({ size = 112, color = colors.text }: { size?: number; color?: string }) {
  return (
    <View accessible accessibilityLabel={trMaybe('Ascensis logo')} style={{ width: size, height: size }}>
      <SvgXml xml={monoEmblemXml(color)} width={size} height={size} />
    </View>
  );
});
