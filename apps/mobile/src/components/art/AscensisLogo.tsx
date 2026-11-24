import { memo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { ASCENSIS_LOGO_XML } from './ascensisLogoXml';
import { trMaybe } from '@/lib/i18n';

/** Bundled brand mark, inlined as XML so it renders offline and in Expo Go. */
export const AscensisLogo = memo(function AscensisLogo({ size = 112 }: { size?: number }) {
  return (
    <View accessible accessibilityLabel={trMaybe('Ascensis logo')} style={{ width: size, height: size }}>
      <SvgXml xml={ASCENSIS_LOGO_XML} width={size} height={size} />
    </View>
  );
});
