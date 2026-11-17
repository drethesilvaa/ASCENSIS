import { ActivityIndicator, Image, View } from 'react-native';
import { useActivityPhoto } from '@/api/hooks';
import { colors, radius } from '@/theme';

export function EventPhoto({ photoId, width, height, label, square }: { photoId: string; width: number; height: number; label: string; square?: boolean }) {
  const photo = useActivityPhoto(photoId);
  const uri = photo.data ? `data:${photo.data.mimeType};base64,${photo.data.data}` : null;
  return (
    <View accessible accessibilityLabel={label} style={{ width, height, borderRadius: square ? 2 : radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} resizeMode="cover" style={{ width: '100%', height: '100%' }} /> : <ActivityIndicator color={colors.goldDeep} />}
    </View>
  );
}
