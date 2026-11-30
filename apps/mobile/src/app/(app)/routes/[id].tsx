import { getActivityType } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { ROUTE_COMPLETE_SHARE, useDeleteRoute, useRenameRoute, useSavedRoute } from '@/api/routes';
import { RouteMap } from '@/components/game/RouteMap';
import { Async, Button, Card, Dotted, Field, Icon, Notice, Row, Screen, Section, T } from '@/components/ui';
import { formatClock, formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { formatDistance, formatElevation, formatPaceIn, useUnits } from '@/lib/units';
import { colors, space } from '@/theme';
import { watch } from '../../../../modules/ascensis-watch';

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <T variant="label" color={colors.textMuted}>{label}</T>
      <T variant="title" color={accent ? colors.gold : colors.text} style={{ marginTop: 2 }}>{value}</T>
    </View>
  );
}

export default function SavedRouteDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useUnits();
  const route = useSavedRoute(id);
  const rename = useRenameRoute();
  const remove = useDeleteRoute();
  const [name, setName] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const watchReady = watch.availability().installed;
  return (
    <Screen title={route.data?.name ?? tr('Route')} back refreshing={route.isRefetching} onRefresh={() => void route.refetch()}>
      <Async query={route}>
        {(r) => {
          const type = getActivityType(r.typeKey);
          const editing = name !== null;
          return (
            <>
              <RouteMap route={r.polyline} height={280} label={tr('Map of {name}', { name: r.name })} />
              <Card style={{ marginTop: space.md }}>
                <Row>
                  <Stat label="DISTANCE" value={formatDistance(r.distanceM / 1000, units.distance, 2)} />
                  <Stat label="CLIMB" value={r.elevationGainM != null ? formatElevation(r.elevationGainM, units.distance) : '–'} />
                </Row>
                <Row style={{ marginTop: space.lg }}>
                  <Stat label="BEST" value={r.bestSec ? formatClock(r.bestSec) : '–'} accent={!!r.bestSec} />
                  <Stat label="ATTEMPTS" value={String(r.attempts)} />
                </Row>
                <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.md }}>
                  {tr('The best time counts sessions that covered at least {share} % of the route.', { share: Math.round(ROUTE_COMPLETE_SHARE * 100) })}
                </T>
              </Card>

              <Button label={tr('Run it again')} icon="run" onPress={() => router.push({ pathname: '/start', params: { route: r.id, type: r.typeKey } })} style={{ marginTop: space.md }} />
              <T variant="tiny" color={colors.textMuted} center style={{ marginTop: space.sm }}>
                {Platform.OS === 'android'
                  ? watchReady ? tr('Also on your Wear OS watch: Start, then Route.') : tr('Your phone records it as an attempt at this route.')
                  : watchReady ? tr('Also on your Apple Watch: Start, then Route.') : tr('Your iPhone records it as an attempt at this route.')}
              </T>

              {r.fromFriend ? (
                <View style={{ marginTop: space.md }}>
                  <Notice tone="info">{tr("Saved from a friend's run. The first and last 200 m are not included, as with every shared route.")}</Notice>
                </View>
              ) : null}

              <Section title="Attempts">
                {r.recent.length === 0 ? (
                  <T variant="small" color={colors.textMuted}>{tr('No attempts yet. Pick this route when you start a {type}.', { type: tr(type?.name ?? 'run').toLowerCase() })}</T>
                ) : r.recent.map((a) => {
                  const full = a.distanceM != null && a.distanceM >= r.distanceM * ROUTE_COMPLETE_SHARE;
                  const best = r.bestActivityId === a.activityId;
                  return (
                    <Card key={a.activityId} onPress={() => router.push(`/activities/${a.activityId}`)} label={tr('Open attempt {date}', { date: formatDate(a.startedAt, false) })} style={{ marginBottom: space.sm }}>
                      <Row>
                        <Icon name={best ? 'trophy' : 'run'} size={18} color={best ? colors.gold : colors.lume} />
                        <View style={{ flex: 1, marginLeft: space.sm }}>
                          <T variant="bodyStrong">{formatDate(a.startedAt)}</T>
                          <T variant="tiny" color={colors.textMuted}>
                            <Dotted parts={[a.distanceM != null ? formatDistance(a.distanceM / 1000, units.distance, 2) : null, a.distanceM ? formatPaceIn(a.distanceM / 1000, a.durationSec, units.distance) : null, full ? null : tr('Part of the route')]} />
                          </T>
                        </View>
                        <T variant="bodyStrong" color={best ? colors.gold : colors.text}>{formatClock(a.durationSec)}</T>
                      </Row>
                    </Card>
                  );
                })}
              </Section>

              <Section title="Manage">
                {editing ? (
                  <View>
                    <Field label={tr('Route name')} value={name} onChangeText={setName} maxLength={60} autoFocus returnKeyType="done" />
                    {rename.error ? <T variant="small" color={colors.danger}>{errorMessage(rename.error)}</T> : null}
                    <Row gap={space.sm} style={{ marginTop: space.sm }}>
                      <Button label={tr('Save name')} small loading={rename.isPending} disabled={!name.trim()} onPress={() => rename.mutate({ id: r.id, name: name.trim() }, { onSuccess: () => { setName(null); void route.refetch(); } })} style={{ flex: 1 }} />
                      <Button label={tr('Cancel')} small variant="secondary" onPress={() => setName(null)} style={{ flex: 1 }} />
                    </Row>
                  </View>
                ) : (
                  <Button label={tr('Rename')} icon="edit" variant="secondary" small onPress={() => setName(r.name)} style={{ alignSelf: 'flex-start' }} />
                )}
                {confirming ? (
                  <View style={{ marginTop: space.md }}>
                    <T variant="small">{tr('Delete this route? Your sessions stay in your log.')}</T>
                    <Row gap={space.sm} style={{ marginTop: space.sm }}>
                      <Button label={tr('Delete')} variant="danger" small loading={remove.isPending} onPress={() => remove.mutate(r.id, { onSuccess: () => router.back() })} style={{ flex: 1 }} />
                      <Button label={tr('Keep')} variant="secondary" small onPress={() => setConfirming(false)} style={{ flex: 1 }} />
                    </Row>
                  </View>
                ) : (
                  <Button label={tr('Delete route')} icon="trash" variant="ghost" small onPress={() => setConfirming(true)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
                )}
              </Section>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
