import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Button, Icon, motion, Row, T } from '@/components/ui';
import { queryClient } from '@/api/query';
import { useConnectivity } from '@/stores/connectivity';
import { useOutbox } from '@/stores/outbox';
import { useT } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';

/**
 * Offline banner (A13): says plainly that the screen shows the last saved
 * copy, and how many changes are waiting to be sent.
 */
export function OfflineBanner() {
  const offline = useConnectivity((s) => s.offline);
  const waiting = useOutbox((s) => s.items.filter((i) => !i.rejection).length);
  const flush = useOutbox((s) => s.flush);
  const { t } = useT();
  if (!offline && waiting === 0) return null;
  return (
    <Animated.View entering={motion.enter} exiting={motion.exit} accessibilityRole="alert" style={{ borderWidth: 1, borderColor: colors.warning, borderRadius: radius.md, padding: space.sm, marginBottom: space.md, backgroundColor: colors.surface }}>
      <Row align="flex-start">
        <Icon name="link" size={18} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{offline ? t('a.offline.title') : t('a.offline.waitingTitle')}</T>
          <T variant="tiny">
            {waiting > 0 ? `${t('a.offline.waiting', { count: waiting })} ` : ''}
            {offline ? t('a.offline.note') : ''}
          </T>
        </View>
        <Button
          label={t('a.common.retry')}
          variant="ghost"
          small
          onPress={() => {
            void flush();
            void queryClient.refetchQueries({ type: 'active' });
          }}
        />
      </Row>
    </Animated.View>
  );
}
