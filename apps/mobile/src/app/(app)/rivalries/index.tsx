import { router } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useRivalries } from '@/api/hooks';
import type { RivalryView } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { Stat } from '@/components/game';
import { formatRivalryScore, leadLine, RIVAL_COLORS, rivalryStatusColor, rivalryStatusLabel, TugBar } from '@/components/game/Rivalry';
import { Appear, Async, Button, Card, EmptyState, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

export function RivalryCard({ rivalry, children }: { rivalry: RivalryView; children?: React.ReactNode }) {
  const scored = (rivalry.status === 'active' && !rivalry.notStarted) || rivalry.status === 'completed';
  const lead = leadLine(rivalry);
  return (
    <Card onPress={() => router.push(`/rivalries/${rivalry.id}`)} style={{ marginBottom: space.md }} label={rivalry.rival ? `Rivalry with ${rivalry.rival.name}` : 'Rivalry'}>
      <Row>
        {rivalry.rival ? <Avatar photoUrl={rivalry.rival.photoUrl} appearance={rivalry.rival.appearance} raceKey={rivalry.rival.raceKey} size={48} /> : null}
        <View style={{ flex: 1 }}>
          <T variant="heading" numberOfLines={1}>{rivalry.rival?.name ?? 'A rival'}</T>
          <T variant="tiny">{rivalry.metricName}{rivalry.testName ? ` · ${rivalry.testName}` : ''}{rivalry.disciplineName ? ` · ${rivalry.disciplineName}` : ''} · {rivalry.durationDays} days</T>
        </View>
        <Pill label={rivalryStatusLabel(rivalry)} color={rivalryStatusColor(rivalry)} />
      </Row>
      {scored ? (
        <View style={{ marginTop: space.md }}>
          <Row style={{ marginBottom: space.sm }}>
            <Stat label="You" value={formatRivalryScore(rivalry, rivalry.myScore)} color={rivalry.myScore >= rivalry.rivalScore ? RIVAL_COLORS.me : colors.textMuted} />
            <Stat label={rivalry.rival?.name ?? 'Rival'} value={formatRivalryScore(rivalry, rivalry.rivalScore)} color={rivalry.rivalScore >= rivalry.myScore ? RIVAL_COLORS.rival : colors.textMuted} />
          </Row>
          <TugBar me={rivalry.myScore} rival={rivalry.rivalScore} height={6} />
          {lead ? <T variant="tiny" center style={{ marginTop: space.xs }}>{lead}</T> : null}
        </View>
      ) : null}
      {rivalry.message && rivalry.status === 'pending' ? <T variant="lore" style={{ marginTop: space.sm, fontSize: 16 }}>“{rivalry.message}”</T> : null}
      {children}
    </Card>
  );
}

export default function Rivalries() {
  const rivalries = useRivalries();
  const respond = useApiMutation<{ id: string; action: 'accept' | 'decline' | 'cancel' }>(({ id, action }) => ({ path: `/rivalries/${id}/${action}`, method: 'POST' }));

  const decline = (x: RivalryView) => dialog.alert('Decline this challenge?', 'This cannot be undone. You can always challenge them yourself later.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Decline', style: 'destructive', onPress: () => respond.mutate({ id: x.id, action: 'decline' }) },
  ]);
  const withdraw = (x: RivalryView) => dialog.alert('Withdraw your challenge?', `${x.rival?.name ?? 'Your rival'} will no longer be able to accept it.`, [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Withdraw', style: 'destructive', onPress: () => respond.mutate({ id: x.id, action: 'cancel' }) },
  ]);

  return (
    <Screen title="Rivalries" subtitle="One athlete, one measure, a fixed number of days. A good rival makes you honest." back refreshing={rivalries.isRefetching} onRefresh={() => void rivalries.refetch()}>
      <Async query={rivalries}>
        {(r) => {
          const full = r.slots.used >= r.slots.max;
          const played = r.record.won + r.record.lost + r.record.drawn;
          return (
            <>
              {played > 0 ? (
                <Card style={{ marginBottom: space.md }} label="Your record">
                  <T variant="label" center style={{ marginBottom: space.sm }}>Your record</T>
                  <Row>
                    <Stat label="Won" value={r.record.won} color={colors.gold} />
                    <Stat label="Lost" value={r.record.lost} />
                    <Stat label="Drawn" value={r.record.drawn} />
                  </Row>
                </Card>
              ) : null}
              <Button label="Challenge someone" icon="swords" variant="secondary" disabled={full} onPress={() => router.push('/rivalries/new')} />
              <T variant="tiny" center style={{ marginTop: space.xs }}>{full ? `${r.slots.max} of ${r.slots.max} rivalries running. Finish one to start another.` : `${r.slots.used} of ${r.slots.max} rivalries running`}</T>
              {respond.error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(respond.error)}</Notice></View> : null}

              {r.incoming.length > 0 ? (
                <Section title="Challenges to you">
                  {r.incoming.map((x) => (
                    <Appear key={x.id} enter={false}>
                      <RivalryCard rivalry={x}>
                        <T variant="tiny" style={{ marginTop: space.sm }}>{x.metricDescription}</T>
                        <Row style={{ marginTop: space.md }}>
                          <Button label="Decline" variant="ghost" small disabled={respond.isPending} onPress={() => decline(x)} style={{ flex: 1 }} />
                          <Button label="Accept" small disabled={respond.isPending} loading={respond.isPending && respond.variables?.id === x.id && respond.variables.action === 'accept'} onPress={() => (x.shareValues ? router.push(`/rivalries/${x.id}`) : respond.mutate({ id: x.id, action: 'accept' }))} style={{ flex: 1 }} />
                        </Row>
                      </RivalryCard>
                    </Appear>
                  ))}
                </Section>
              ) : null}
              <Section title="Active">
                {r.active.length === 0
                  ? <EmptyState icon="swords" title="No active rivalry" body="Challenge a friend, a guild mate, or anyone you find on a leaderboard." action={full ? undefined : 'Challenge someone'} onAction={() => router.push('/rivalries/new')} />
                  : r.active.map((x) => <RivalryCard key={x.id} rivalry={x} />)}
              </Section>
              {r.outgoing.length > 0 ? (
                <Section title="Waiting for an answer">
                  {r.outgoing.map((x) => (
                    <Appear key={x.id} enter={false}>
                      <RivalryCard rivalry={x}>
                        <Button label="Withdraw" variant="ghost" small loading={respond.isPending && respond.variables?.id === x.id} onPress={() => withdraw(x)} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
                      </RivalryCard>
                    </Appear>
                  ))}
                </Section>
              ) : null}
              {r.history.length > 0 ? (
                <Section title="History">{r.history.map((x) => <RivalryCard key={x.id} rivalry={x} />)}</Section>
              ) : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
