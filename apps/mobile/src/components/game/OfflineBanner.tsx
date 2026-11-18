import { View } from 'react-native';
import { Button, Icon, Row, T } from '@/components/ui';
import { queryClient } from '@/api/query';
import { useConnectivity } from '@/stores/connectivity';
import { useOutbox } from '@/stores/outbox';
import { colors, radius, space } from '@/theme';

/**
 * Offline banner (A13): says plainly that the screen shows the last saved
 * copy, and how many changes are waiting to be sent.
 */
export function OfflineBanner() {
  const offline = useConnectivity((s) => s.offline);
  const waiting = useOutbox((s) => s.items.filter((i) => !i.rejection).length);
  const flush = useOutbox((s) => s.flush);
  if (!offline && waiting === 0) return null;
  return (
    <View accessibilityRole="alert" style={{ borderWidth: 1, borderColor: colors.warning, borderRadius: radius.md, padding: space.sm, marginBottom: space.md, backgroundColor: colors.surface }}>
      <Row align="flex-start">
        <Icon name="link" size={18} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{offline ? 'Offline — showing your last saved data' : 'Changes waiting to send'}</T>
          <T variant="tiny">
            {waiting > 0 ? `${waiting} change${waiting === 1 ? '' : 's'} saved on this device will be sent when you reconnect. ` : ''}
            {offline ? 'XP and quests update once the server confirms.' : ''}
          </T>
        </View>
        <Button
          label="Retry"
          variant="ghost"
          small
          onPress={() => {
            void flush();
            void queryClient.refetchQueries({ type: 'active' });
          }}
        />
      </Row>
    </View>
  );
}
