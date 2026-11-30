import { router } from 'expo-router';
import { Platform, View } from 'react-native';
import { useSavedRoutes } from '@/api/routes';
import { RouteOutline } from '@/components/game/RouteMap';
import { Async, Card, Dotted, EmptyState, Icon, Row, Screen, T } from '@/components/ui';
import { formatClock } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { formatDistance, formatElevation, useUnits } from '@/lib/units';
import { colors, space } from '@/theme';

/** Routes the athlete keeps to run again. Each one goes to the watch too. */
export default function SavedRoutes() {
  const units = useUnits();
  const routes = useSavedRoutes();
  return (
    <Screen title="Your routes" subtitle={Platform.OS === 'android' ? 'Run them again, on your phone or Wear OS watch' : 'Run them again, on your iPhone or Apple Watch'} back refreshing={routes.isRefetching} onRefresh={() => void routes.refetch()}>
      <Async query={routes}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState icon="flag" title="No saved routes yet" body="Open a run with a GPS route, yours or a friend's, and tap Save route. It then shows here and on your watch." />
          ) : (
            <View>
              {items.map((r) => (
                <Card key={r.id} onPress={() => router.push(`/routes/${r.id}`)} label={tr('Open route {name}', { name: r.name })} style={{ marginBottom: space.sm }}>
                  <Row gap={space.md}>
                    <RouteOutline route={r.polyline} width={64} height={64} label={tr('Route of {name}', { name: r.name })} />
                    <View style={{ flex: 1 }}>
                      <T variant="bodyStrong" numberOfLines={1}>{r.name}</T>
                      <T variant="tiny" color={colors.textMuted}>
                        <Dotted parts={[formatDistance(r.distanceM / 1000, units.distance, 2), r.elevationGainM ? `+${formatElevation(r.elevationGainM, units.distance)}` : null, r.fromFriend ? tr("From a friend") : null]} />
                      </T>
                      <T variant="tiny" color={colors.textMuted} style={{ marginTop: 2 }}>
                        {r.attempts === 0 ? tr('Not run yet') : r.attempts === 1 ? tr('1 attempt') : tr('{count} attempts', { count: r.attempts })}
                      </T>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <T variant="label" color={colors.textMuted}>BEST</T>
                      <T variant="bodyStrong" color={r.bestSec ? colors.gold : colors.textFaint}>{r.bestSec ? formatClock(r.bestSec) : '–'}</T>
                    </View>
                    <Icon name="chevronRight" size={16} color={colors.textFaint} />
                  </Row>
                </Card>
              ))}
            </View>
          )
        }
      </Async>
    </Screen>
  );
}
