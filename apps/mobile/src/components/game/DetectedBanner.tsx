import { router } from 'expo-router';
import { Platform, Pressable, View } from 'react-native';
import { useDetectedActivities } from '@/api/hooks';
import { Icon, Row, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { healthProvider } from '@/services/health/provider';
import { colors, radius, space } from '@/theme';

/** "2 activities waiting for you": watch sessions held for review. Opens the review screen. Renders nothing when none wait. */
export function DetectedBanner() {
  const { t } = useT();
  const count = useDetectedActivities(Platform.OS !== 'web' && !!healthProvider.key).data?.items.length ?? 0;
  if (count === 0) return null;
  const title = count === 1 ? t('a.detected.bannerOne') : t('a.detected.bannerMany', { count });
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => router.push('/activities/detected')} style={({ pressed }) => ({ marginBottom: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.gold, backgroundColor: pressed ? colors.surfaceRaised : colors.surface, padding: space.md })}>
      <Row>
        <Icon name="sparkle" color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{title}</T>
          <T variant="tiny">{t('a.detected.bannerBody')}</T>
        </View>
        <Icon name="chevronRight" color={colors.textMuted} size={18} />
      </Row>
    </Pressable>
  );
}
