import { memo, useState } from 'react';
import { Image, View } from 'react-native';
import { API_URL } from '@/api/client';
import type { PortraitProps } from './Portrait';
import { colors } from '@/theme';
import { Portrait } from './Portrait';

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
}

/**
 * A person's round profile picture: their photo when they have set one,
 * otherwise their character's portrait. If the photo fails to load, the
 * portrait takes its place rather than an empty circle.
 */
export const Avatar = memo(function Avatar({ photoUrl, appearance, raceKey, size = 40, label }: AvatarProps) {
  const [failed, setFailed] = useState<string | null>(null);
  if (photoUrl && failed !== photoUrl) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
        <Image source={{ uri: photoUri(photoUrl) }} style={{ width: size, height: size }} resizeMode="cover" onError={() => setFailed(photoUrl)} accessibilityLabel={label ?? 'Profile photo'} />
      </View>
    );
  }
  return <Portrait appearance={appearance} raceKey={raceKey} size={size} round />;
});
