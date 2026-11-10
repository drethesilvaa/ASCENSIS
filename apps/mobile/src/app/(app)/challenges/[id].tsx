import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useChallenge } from '@/api/hooks';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, EmptyState, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { daysUntil, formatDate } from '@/lib/format';
import { describeObjective } from '@/lib/objectives';
import { colors, space } from '@/theme';

export default function ChallengeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const challenge = useChallenge(id);
  const join = useApiMutation<void>(() => ({ path: `/challenges/${id}/join`, method: 'POST' }));
  const leave = useApiMutation<void>(() => ({ path: `/challenges/${id}/leave`, method: 'POST' }));

  return (
    <Screen title="Challenge" back refreshing={challenge.isRefetching} onRefresh={() => void challenge.refetch()}>
      <Async query={challenge}>
        {({ challenge: c, myStatus, myProgress, standings }) => {
          const ended = daysUntil(c.endsOn) === 0 && c.endsOn < new Date().toISOString().slice(0, 10);
          const done = myStatus === 'completed';
          return (
            <>
              <Card accent={done ? colors.gold : undefined}>
                <T variant="title">{c.title}</T>
                {c.description ? <T variant="small" style={{ marginTop: space.xs }}>{c.description}</T> : null}
                <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                  <Pill label={describeObjective(c.objective)} color={colors.lume} icon="flag" />
                  {c.rewardXp > 0 ? <Pill label={`${c.rewardXp} XP`} color={colors.gold} /> : null}
                </Row>
                <T variant="tiny" style={{ marginTop: space.md }}>{formatDate(c.startsOn, false)} → {formatDate(c.endsOn, false)} · {ended ? 'ended' : `${daysUntil(c.endsOn)} days left`}</T>
                {myStatus && myStatus !== 'invited' ? (
                  <View style={{ marginTop: space.md }}>
                    <ProgressBar value={myProgress} max={c.target} color={done ? colors.gold : colors.lume} height={8} />
                    <T variant="small" style={{ marginTop: space.xs }}>{done ? 'Complete' : `${Math.round(myProgress * 10) / 10} of ${c.target}`}</T>
                  </View>
                ) : null}
              </Card>

              {(join.error ?? leave.error) ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(join.error ?? leave.error)}</Notice></View> : null}
              {!ended && (!myStatus || myStatus === 'invited') ? <Button label={myStatus === 'invited' ? 'Accept invitation' : 'Join challenge'} onPress={() => join.mutate()} loading={join.isPending} style={{ marginTop: space.md }} /> : null}
              {myStatus === 'invited' ? <Button label="Decline" variant="ghost" onPress={() => leave.mutate(undefined, { onSuccess: () => router.back() })} loading={leave.isPending} style={{ marginTop: space.sm }} /> : null}

              <Section title="Standings">
                {standings.length === 0 ? (
                  <EmptyState icon="users" title="Nobody yet" body="Be the first to join." />
                ) : (
                  <Card style={{ paddingVertical: space.xs }}>
                    {standings.map((s) => (
                      <PlayerRow key={s.player.userId} player={s.player} position={s.position} highlight={s.isMe} right={<T variant="bodyStrong" color={s.completed ? colors.gold : colors.text}>{Math.round(s.progress * 10) / 10}</T>} />
                    ))}
                  </Card>
                )}
                <T variant="tiny" center style={{ marginTop: space.sm }}>Progress is counted by the server from accepted activities, with per-session caps — not from numbers anyone types in.</T>
              </Section>

              {myStatus === 'joined' && !ended ? <Button label="Leave challenge" variant="ghost" onPress={() => leave.mutate(undefined, { onSuccess: () => router.back() })} loading={leave.isPending} style={{ marginTop: space.lg }} /> : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
