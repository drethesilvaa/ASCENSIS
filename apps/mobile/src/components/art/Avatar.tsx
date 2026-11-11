import { memo, useState } from 'react';
import { Image, View } from 'react-native';
import { API_URL } from '@/api/client';
import type { PortraitProps } from './Portrait';
import { colors } from '@/theme';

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
  male: require('../../../assets/avatar/default/male.png') as number,
  female: require('../../../assets/avatar/default/female.png') as number,
} as const;

function defaultAvatar(sex: AvatarProps['sex']): number {
  return sex === 'female' ? DEFAULT_AVATARS.female : DEFAULT_AVATARS.male;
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
        <Image source={{ uri: photoUri(photoUrl) }} style={{ width: size, height: size }} resizeMode="cover" onError={() => setFailed(photoUrl)} accessibilityLabel={label ?? 'Profile photo'} />
      </View>
    );
  }
  return <Image source={defaultAvatar(sex)} style={{ width: size, height: size, borderRadius: size / 2 }} resizeMode="cover" accessibilityLabel={label ?? 'Default profile avatar'} />;
});

/** A larger editorial photo surface. Without a photo it remains neutral. */
export const ProfilePhoto = memo(function ProfilePhoto({ photoUrl, sex, appearance, raceKey, width, height, label }: AvatarProps & { width: number; height: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (photoUrl && failed !== photoUrl) {
    return <Image source={{ uri: photoUri(photoUrl) }} style={{ width, height }} resizeMode="cover" onError={() => setFailed(photoUrl)} accessibilityLabel={label ?? 'Profile photo'} />;
  }
  return <Image source={defaultAvatar(sex)} style={{ width, height }} resizeMode="cover" accessibilityLabel={label ?? 'Default profile avatar'} />;
});
