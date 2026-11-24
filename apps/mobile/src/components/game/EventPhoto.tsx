import { useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { useActivityPhoto } from '@/api/hooks';
import { clampPhotoRatio, PHOTO_RATIO } from '@/services/photo';
import { colors, radius } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/**
 * An activity photo. With a `height` it fills that box (cropping as needed);
 * without one it keeps the photo's own shape within Instagram's bounds
 * (4:5 portrait to 1.91:1 landscape), holding a 4:5 box while it loads.
 */
export function EventPhoto({ photoId, width, height, label, square }: { photoId: string; width: number; height?: number; label: string; square?: boolean }) {
  const photo = useActivityPhoto(photoId);
  const [ratio, setRatio] = useState<number | null>(null);
  const uri = photo.data ? `data:${photo.data.mimeType};base64,${photo.data.data}` : null;
  const boxHeight = height ?? Math.round(width / (ratio ?? PHOTO_RATIO.min));
  return (
    <View accessible accessibilityLabel={trMaybe(label)} style={{ width, height: boxHeight, borderRadius: square ? 2 : radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? (
        <Image
          source={{ uri }}
          resizeMode="cover"
          style={{ width: '100%', height: '100%' }}
          onLoad={height === undefined ? (e) => {
            const { width: w, height: h } = e.nativeEvent.source;
            if (w > 0 && h > 0) setRatio(clampPhotoRatio(w / h));
          } : undefined}
        />
      ) : <ActivityIndicator color={colors.goldDeep} />}
    </View>
  );
}
