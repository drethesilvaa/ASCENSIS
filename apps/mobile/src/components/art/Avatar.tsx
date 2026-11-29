import { memo, useState } from 'react';
import { Image, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { API_URL } from '@/api/client';
import type { PortraitProps } from './Portrait';
import { colors } from '@/theme';
import { trMaybe } from '@/lib/i18n';

export function photoUri(photoUrl: string): string {
  return /^(https?:|file:|data:|blob:)/.test(photoUrl) ? photoUrl : `${API_URL}${photoUrl}`;
}

interface AvatarProps {
  /** Path from the API (`/photos/:id`), or a local uri while an upload is in flight. */
  photoUrl?: string | null;
  appearance?: PortraitProps['appearance'];
  raceKey?: string;
  size?: number;
  label?: string;
  sex?: 'male' | 'female' | 'unspecified';
}

const DEFAULT_AVATARS = {
  male: require('../../../assets/avatar/default/male.webp') as number,
  female: require('../../../assets/avatar/default/female.webp') as number,
} as const;

/** Your own picture follows your profile; anyone else's is neutral, so sex is never implied. */
function defaultAvatar(sex: AvatarProps['sex']): number | null {
  if (sex === 'female') return DEFAULT_AVATARS.female;
  if (sex === 'male') return DEFAULT_AVATARS.male;
  return null;
}

/** A plain head-and-shoulders silhouette for people without a photo. */
function NeutralAvatar({ width, height, label }: { width: number; height: number; label: string }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(label)} style={{ width, height, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <Svg width={Math.min(width, height)} height={Math.min(width, height)} viewBox="0 0 100 100">
        <Circle cx={50} cy={40} r={17} fill={colors.textFaint} opacity={0.55} />
        <Path d="M18 96c3-20 16-31 32-31s29 11 32 31z" fill={colors.textFaint} opacity={0.55} />
      </Svg>
    </View>
  );
}

/**
 * A person's round profile picture. Without a user photo, it intentionally
 * renders a neutral placeholder rather than a generated character avatar.
 */
export const Avatar = memo(function Avatar({ photoUrl, sex, appearance, raceKey, size = 40, label }: AvatarProps) {
  const [failed, setFailed] = useState<string | null>(null);
  if (photoUrl && failed !== photoUrl) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
        <Image source={{ uri: photoUri(photoUrl) }} style={{ width: size, height: size }} resizeMode="cover" onError={() => setFailed(photoUrl)} accessibilityLabel={trMaybe(label ?? 'Profile photo')} />
      </View>
    );
  }
  const fallback = defaultAvatar(sex);
  if (fallback == null) return <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}><NeutralAvatar width={size} height={size} label={label ?? 'Default profile avatar'} /></View>;
  return <Image source={fallback} style={{ width: size, height: size, borderRadius: size / 2 }} resizeMode="cover" accessibilityLabel={trMaybe(label ?? 'Default profile avatar')} />;
});

/** A larger editorial photo surface. Without a photo it remains neutral. */
export const ProfilePhoto = memo(function ProfilePhoto({ photoUrl, sex, appearance, raceKey, width, height, label }: AvatarProps & { width: number; height: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (photoUrl && failed !== photoUrl) {
    return <Image source={{ uri: photoUri(photoUrl) }} style={{ width, height }} resizeMode="cover" onError={() => setFailed(photoUrl)} accessibilityLabel={trMaybe(label ?? 'Profile photo')} />;
  }
  const fallback = defaultAvatar(sex);
  if (fallback == null) return <NeutralAvatar width={width} height={height} label={label ?? 'Default profile avatar'} />;
  return <Image source={fallback} style={{ width, height }} resizeMode="cover" accessibilityLabel={trMaybe(label ?? 'Default profile avatar')} />;
});
