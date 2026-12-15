import { getActivityType, hasMatch } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { addToPathsHref, destinationHref, destinationLabel, useDisciplinesOverview } from '@/api/disciplines';
import { MatchRecordCard } from '@/components/game/MatchRecordCard';
import { Async, Button, Card, EmptyState, ListItem, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tierName } from '@/lib/profileWords';
import { track } from '@/services/monitoring';
import { colors, space } from '@/theme';

/**
 * A modest, data-driven view for a path without a dedicated hub, read from the
 * same overview payload. `history=1` marks a removed path: read-only, with how
 * it comes back.
 */
export default function DisciplineDetailScreen() {
  const { key, history } = useLocalSearchParams<{ key: string; history?: string }>();
  const overview = useDisciplinesOverview();
  useEffect(() => { if (key) track('discipline_detail_viewed', { discipline: key, historical: history === '1' }); }, [key, history]);
  return (
    <Screen title="Path" back refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()}>
      <Async query={overview}>
        {(o) => {
          const d = [...o.active, ...o.other].find((x) => x.discipline === key);
          if (!d) return <EmptyState icon="compass" title="This path is not on your record" body="Choose it in your profile or log a session to start it." action="Back to disciplines" onAction={() => router.replace('/disciplines')} />;
          const lastPracticed = d.lastPracticedAt ? formatDate(d.lastPracticedAt, false) : null;
          return (
            <>
              <Card accent={d.isPrimary ? colors.goldDeep : undefined}>
                <Row>
                  <View style={{ flex: 1 }}>
                    <T variant="title">{d.name}</T>
                    <T variant="small" color={colors.textMuted}>{d.pathName}</T>
                  </View>
                  {d.isPrimary ? <Pill label="Main path" color={colors.gold} icon="star" /> : null}
                </Row>
              </Card>

              {d.isRemoved ? (
                <View style={{ marginTop: space.md }}>
                  <Notice tone="info" title="Not on your paths">Your history here is kept and shown read-only. Logging a session in this sport brings it back to your paths, or you can add it again from your profile.</Notice>
                  <Button label="Add to paths" icon="plus" variant="secondary" small onPress={() => router.push(addToPathsHref(d.discipline))} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
                </View>
              ) : null}

              <Section title="Standing" style={{ marginTop: space.md }}>
                <Card style={{ paddingVertical: space.xs }}>
                  <ListItem icon="bolt" title="Power" detail={d.power !== null ? String(d.power) : 'Not measured yet'} />
                  <ListItem icon="book" title="Mastery" detail={d.masteryHours !== null ? `${Math.round(d.masteryHours)} h · ${tierName(d.masteryTier ?? '')}` : 'No sessions yet'} />
                  <ListItem icon="clock" title="Last practised" detail={lastPracticed ?? 'Not yet'} />
                  {d.isRemoved ? null : <ListItem icon="flame" title="Sessions this week" detail={String(d.sessionsThisWeek)} />}
                </Card>
              </Section>

              {hasMatch(d.discipline) && !d.isRemoved ? <MatchRecordCard discipline={d.discipline} /> : null}

              {d.destination.kind !== 'detail' ? (
                <Button label={destinationLabel(d.destination)} icon="compass" variant="secondary" onPress={() => router.push(destinationHref(d.destination))} style={{ marginTop: space.md }} />
              ) : null}

              <Section title="Attributes" style={{ marginTop: space.md }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {d.attributes.length ? d.attributes.map((a) => (
                    <ListItem key={a.key} title={a.name} detail={a.current !== null ? String(Math.round(a.current)) : 'Not assessed yet'} onPress={() => router.push({ pathname: '/attributes/[key]', params: { key: a.key } })} />
                  )) : <T variant="small" style={{ paddingVertical: space.sm }}>This path has no attributes of its own yet.</T>}
                </Card>
              </Section>

              <Section title="Milestones" action={d.isRemoved ? undefined : 'Record'} onAction={d.isRemoved ? undefined : () => router.push({ pathname: '/milestones/record', params: { discipline: d.discipline } })} style={{ marginTop: space.md }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {d.milestones.length ? d.milestones.slice(0, 10).map((m) => (
                    <ListItem key={m.id} icon="crest" title={m.label} detail={formatDate(m.achievedAt, false)} onPress={() => router.push({ pathname: '/milestones/[id]', params: { id: m.id } })} />
                  )) : <T variant="small" style={{ paddingVertical: space.sm }}>No milestones recorded yet.</T>}
                </Card>
              </Section>

              <Section title="Recent activity" style={{ marginTop: space.md }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {d.recentActivity.length ? d.recentActivity.map((a) => (
                    <ListItem key={a.id} title={getActivityType(a.typeKey)?.name ?? a.typeKey} detail={formatDate(a.localDate, false)} onPress={() => router.push({ pathname: '/activities/[id]', params: { id: a.id } })} />
                  )) : <T variant="small" style={{ paddingVertical: space.sm }}>No sessions in the last 30 days.</T>}
                </Card>
              </Section>
              <Button label="All disciplines" variant="ghost" small onPress={() => router.canGoBack() ? router.back() : router.replace('/disciplines')} style={{ marginTop: space.lg, alignSelf: 'center' }} />
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
