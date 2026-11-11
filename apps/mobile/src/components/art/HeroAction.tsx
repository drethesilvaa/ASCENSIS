import { Image, type ImageStyle, type StyleProp } from 'react-native';
import { artFor } from './manifest';

type HeroActionProps = {
  heroKey: string;
  size?: number;
  style?: StyleProp<ImageStyle>;
  opacity?: number;
};

/** Contextual fictional-hero art. It is decorative and never replaces a user avatar. */
export function HeroAction({ heroKey, size = 132, style, opacity = 1 }: HeroActionProps) {
  const source = artFor('heroAction', heroKey);
  if (!source) return null;
  return <Image pointerEvents="none" source={source} resizeMode="contain" style={[{ width: size, height: size, opacity }, style]} />;
}
