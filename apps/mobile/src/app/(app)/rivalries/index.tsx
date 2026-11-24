import { router } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useRivalries } from '@/api/hooks';
import type { RivalryView } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { Stat } from '@/components/game';
import { Appear, Async, Button, Card, EmptyState, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';

const fmt = (r: RivalryView, v: number) => `${Math.round(v * 10) / 10}${r.unit === '%' ? '%' : ''}`;

export function RivalryCard({ rivalry, children }: { rivalry: RivalryView; children?: React.ReactNode }) {
  const lead = rivalry.myScore - rivalry.rivalScore;
  const outcomeColor = rivalry.outcome === 'won' ? colors.gold : rivalry.outcome === 'lost' ? colors.textMuted : colors.lume;
  return (
    <Card onPress={() => router.push(`/rivalries/${rivalry.id}`)} style={{ marginBottom: space.md }} label={`Rivalry with ${rivalry.rival?.name}`}>
      <Row>
        {rivalry.rival ? <Avatar photoUrl={rivalry.rival.photoUrl} appearance={rivalry.rival.appearance} raceKey={rivalry.rival.raceKey} size={48} /> : null}
        <View style={{ flex: 1 }}>
          <T variant="heading" numberOfLines={1}>{rivalry.rival?.name ?? 'A rival'}</T>
          <T variant="tiny">{rivalry.metricName}{rivalry.disciplineName ? ` · ${rivalry.disciplineName}` : ''} · {rivalry.durationDays} days</T>
        </View>
        {rivalry.status === 'completed' ? <Pill label={rivalry.outcome === 'won' ? 'Won' : rivalry.outcome === 'lost' ? 'Lost' : 'Drawn'} color={outcomeColor} /> : rivalry.status === 'active' ? <Pill label={rivalry.notStarted ? 'Starts tomorrow' : `${rivalry.daysLeft} days left`} color={colors.lume} /> : <Pill label={rivalry.status === 'declined' ? 'Declined' : 'Awaiting answer'} color={colors.textMuted} />}
      </Row>
      {rivalry.status === 'active' || rivalry.status === 'completed' ? (
        <Row style={{ marginTop: space.md }}>
          <Stat label="You" value={fmt(rivalry, rivalry.myScore)} color={lead >= 0 ? colors.gold : colors.text} />
          <Stat label={rivalry.rival?.name ?? 'Rival'} value={fmt(rivalry, rivalry.rivalScore)} color={lead < 0 ? colors.gold : colors.text} />
        </Row>
      ) : null}
      {rivalry.message && rivalry.status === 'pending' ? <T variant="lore" style={{ marginTop: space.sm, fontSize: 16 }}>“{rivalry.message}”</T> : null}
      {children}
    </Card>
  );
}

export default function Rivalries() {
  const rivalries = useRivalries();
  const respond = useApiMutation<{ id: string; action: 'accept' | 'decline' | 'cancel' }>(({ id, action }) => ({ path: `/rivalries/${id}/${action}`, method: 'POST' }));

  return (
    <Screen title="Rivalries" subtitle="One athlete, one measure, a fixed number of days. A good rival makes you honest." back refreshing={rivalries.isRefetching} onRefresh={() => void rivalries.refetch()}>
      <Button label="Challenge someone" icon="swords" variant="secondary" onPress={() => router.push('/rivalries/new')} />
      {respond.error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(respond.error)}</Notice></View> : null}
      <Async query={rivalries}>
        {(r) => (
          <>
            {r.incoming.length > 0 ? (
              <Section title="Challenges to you">
                {r.incoming.map((x) => (
                  <Appear key={x.id} enter={false}>
                  <RivalryCard rivalry={x}>
                    <T variant="tiny" style={{ marginTop: space.sm }}>{x.metricDescription}</T>
                    <Row style={{ marginTop: space.md }}>
                      <Button label="Decline" variant="ghost" small onPress={() => respond.mutate({ id: x.id, action: 'decline' })} style={{ flex: 1 }} />
                      <Button label="Accept" small loading={respond.isPending && respond.variables?.id === x.id} onPress={() => respond.mutate({ id: x.id, action: 'accept' })} style={{ flex: 1 }} />
                    </Row>
                  </RivalryCard>
                  </Appear>
                ))}
              </Section>
            ) : null}
            <Section title="Active">
              {r.active.length === 0 ? <EmptyState icon="swords" title="No active rivalry" body="Challenge a friend, a guild mate, or anyone you find on a leaderboard." /> : r.active.map((x) => <RivalryCard key={x.id} rivalry={x} />)}
            </Section>
            {r.outgoing.length > 0 ? (
              <Section title="Waiting for an answer">
                {r.outgoing.map((x) => (
                  <Appear key={x.id} enter={false}>
                  <RivalryCard rivalry={x}>
                    <Button label="Withdraw" variant="ghost" small onPress={() => respond.mutate({ id: x.id, action: 'cancel' })} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
                  </RivalryCard>
                  </Appear>
                ))}
              </Section>
            ) : null}
            {r.history.length > 0 ? (
              <Section title={`History · ${r.record.won}W ${r.record.lost}L ${r.record.drawn}D`}>{r.history.map((x) => <RivalryCard key={x.id} rivalry={x} />)}</Section>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
