import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useRivalry } from '@/api/hooks';
import { Avatar } from '@/components/art/Avatar';
import { Async, Button, Card, Notice, Pill, ProgressBar, Row, Screen, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

export default function RivalryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const rivalry = useRivalry(id);
  const respond = useApiMutation<'accept' | 'decline'>((action) => ({ path: `/rivalries/${id}/${action}`, method: 'POST' }));

  return (
    <Screen title="Rivalry" back refreshing={rivalry.isRefetching} onRefresh={() => void rivalry.refetch()}>
      <Async query={rivalry}>
        {(r) => {
          const total = Math.max(0.0001, Math.abs(r.myScore) + Math.abs(r.rivalScore));
          const unit = r.unit === '%' ? '%' : ` ${r.unit ?? ''}`;
          const score = (v: number) => `${Math.round(v * 10) / 10}${unit}`;
          const ahead = r.myScore > r.rivalScore;
          return (
            <>
              <Card>
                <Row align="flex-start">
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    {r.me ? <Avatar photoUrl={r.me.photoUrl} appearance={r.me.appearance} raceKey={r.me.raceKey} size={84} /> : null}
                    <T variant="heading" center numberOfLines={1} style={{ marginTop: space.sm }}>{r.me?.name ?? 'You'}</T>
                    <T variant="number" color={ahead || r.myScore === r.rivalScore ? colors.gold : colors.text} style={{ fontSize: 30 }}>{score(r.myScore)}</T>
                  </View>
                  <T variant="label" style={{ marginTop: 34 }}>vs</T>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    {r.rival ? <Avatar photoUrl={r.rival.photoUrl} appearance={r.rival.appearance} raceKey={r.rival.raceKey} size={84} /> : null}
                    <T variant="heading" center numberOfLines={1} style={{ marginTop: space.sm }}>{r.rival?.name ?? 'Rival'}</T>
                    <T variant="number" color={!ahead && r.myScore !== r.rivalScore ? colors.gold : colors.text} style={{ fontSize: 30 }}>{score(r.rivalScore)}</T>
                  </View>
                </Row>
                {r.status === 'active' || r.status === 'completed' ? (
                  <View style={{ marginTop: space.lg }}>
                    <ProgressBar value={Math.max(0, r.myScore)} max={total} color={colors.gold} track={colors.lineStrong} height={8} />
                  </View>
                ) : null}
                <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Pill label={r.metricName} color={colors.lume} icon="swords" />
                  {r.disciplineName ? <Pill label={r.disciplineName} color={colors.textMuted} /> : null}
                  <Pill
                    label={r.status === 'completed' ? (r.outcome === 'won' ? 'You won' : r.outcome === 'lost' ? 'Your rival won' : 'A draw') : r.status === 'active' ? (r.notStarted ? 'Starts tomorrow' : `${r.daysLeft} days left`) : r.status === 'pending' ? 'Awaiting answer' : r.status}
                    color={r.outcome === 'won' ? colors.gold : colors.textMuted}
                  />
                </Row>
              </Card>

              {r.narrative ? <T variant="lore" center style={{ marginVertical: space.lg }}>{r.narrative}</T> : null}
              {r.status === 'pending' && !r.iChallenged ? (
                <View style={{ marginTop: space.md }}>
                  {respond.error ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{errorMessage(respond.error)}</Notice></View> : null}
                  <Row>
                    <Button label="Decline" variant="ghost" disabled={respond.isPending} loading={respond.isPending && respond.variables === 'decline'} onPress={() => respond.mutate('decline', { onSuccess: () => router.back() })} style={{ flex: 1 }} />
                    <Button label="Accept challenge" disabled={respond.isPending} loading={respond.isPending && respond.variables === 'accept'} onPress={() => respond.mutate('accept')} style={{ flex: 1 }} />
                  </Row>
                </View>
              ) : null}
              {r.message ? <Notice title={r.iChallenged ? 'Your challenge' : `${r.rival?.name} wrote`}>{`“${r.message}”`}</Notice> : null}

              <Card>
                <T variant="heading">How it is scored</T>
                <T variant="small" style={{ marginTop: space.xs }}>{r.metricDescription}</T>
                {r.startsOn && r.endsOn ? <T variant="tiny" style={{ marginTop: space.sm }}>{formatDate(r.startsOn, false)} → {formatDate(r.endsOn, false)} · {r.durationDays} days</T> : null}
                <T variant="tiny" style={{ marginTop: space.sm }}>Scores are computed from each athlete&apos;s own accepted records. The result is settled once the last day has ended everywhere, so nobody loses the final hours of their day.</T>
              </Card>
              {r.status === 'completed' && r.outcome === 'lost' ? <T variant="lore" center style={{ marginTop: space.lg }}>The ledger stays open. Ask for a rematch when you are ready.</T> : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
