import { getActivityType } from '@ascensis/engine';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useCoachClientActivities } from '@/api/community';
import { activityIcon, Async, Card, EmptyState, Icon, Pill, Row, Screen, T } from '@/components/ui';
import { formatDate, formatDuration } from '@/lib/format';
import { colors, space } from '@/theme';
import { PaidGate } from '@/components/billing/PaidGate';

/** A coach reads the sessions an athlete shared with them. Read only. */
function ClientSessionsScreen() {
  const { clientId, name } = useLocalSearchParams<{ clientId: string; name?: string }>();
  const sessions = useCoachClientActivities(clientId);
  return (
    <Screen title={name ? `${name}’s sessions` : 'Sessions'} subtitle="Shared with you by the athlete. They can stop sharing at any time." back refreshing={sessions.isRefetching} onRefresh={() => void sessions.refetch()}>
      <Async query={sessions}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState icon="run" title="No sessions yet" body="Sessions appear here as the athlete logs them." />
          ) : (
            <Card style={{ paddingVertical: space.xs }}>
              {items.map((a) => {
                const distance = typeof a.metrics?.distanceKm === 'number' ? ` · ${(a.metrics.distanceKm as number).toFixed(1)} km` : '';
                return (
                  <Row key={a.id} align="flex-start" style={{ paddingVertical: space.sm }}>
                    <Icon name={activityIcon(a.typeKey)} size={19} color={colors.textMuted} />
                    <View style={{ flex: 1 }}>
                      <T variant="bodyStrong">{getActivityType(a.typeKey)?.name ?? a.typeKey}</T>
                      <T variant="tiny">{`${formatDate(a.startedAt)} · ${formatDuration(a.durationSec)}${distance}`}</T>
                      {a.notes ? <T variant="small" style={{ marginTop: 2 }}>{a.notes}</T> : null}
                    </View>
                    {a.status === 'flagged' ? <Pill label="Held" color={colors.warning} /> : null}
                  </Row>
                );
              })}
            </Card>
          )
        }
      </Async>
    </Screen>
  );
}

export default function ClientSessions() {
  return <PaidGate feature="coach"><ClientSessionsScreen /></PaidGate>;
}
