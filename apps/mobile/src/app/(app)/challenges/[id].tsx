import { router, useLocalSearchParams } from 'expo-router';
import { Alert, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useChallenge } from '@/api/hooks';
import type { ChallengeDetail as Detail } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, Dotted, EmptyState, Icon, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { amount, challengePace, challengeState, objectiveUnit, progressLabel, scopeInfo, timingLabel } from '@/lib/challenges';
import { formatDate } from '@/lib/format';
import { describeObjective, objectiveAction } from '@/lib/objectives';
import { colors, space } from '@/theme';

const MEDALS = [colors.gold, '#C0C6CF', '#C58B5A'];

export default function ChallengeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const challenge = useChallenge(id);
  const join = useApiMutation<void>(() => ({ path: `/challenges/${id}/join`, method: 'POST' }));
  const leave = useApiMutation<void>(() => ({ path: `/challenges/${id}/leave`, method: 'POST' }));
  const scope = scopeInfo(challenge.data?.challenge.scope ?? '');

  const confirmLeave = (invited: boolean) =>
    Alert.alert(
      invited ? 'Decline this invitation?' : 'Leave this challenge?',
      invited ? 'You can only join again if you are invited again.' : 'You drop out of the standings. Your activities stay logged.',
      [{ text: 'Cancel', style: 'cancel' }, { text: invited ? 'Decline' : 'Leave', style: 'destructive', onPress: () => leave.mutate(undefined, { onSuccess: () => router.back() }) }],
    );

  return (
    <Screen title={challenge.data ? scope.title : 'Challenge'} back refreshing={challenge.isRefetching} onRefresh={() => void challenge.refetch()}>
      <Async query={challenge}>
        {(data) => <Body data={data} joining={join.isPending} leaving={leave.isPending} error={join.error ?? leave.error} onJoin={() => join.mutate()} onLeave={confirmLeave} />}
      </Async>
    </Screen>
  );
}

function Body({ data, joining, leaving, error, onJoin, onLeave }: { data: Detail; joining: boolean; leaving: boolean; error: unknown; onJoin: () => void; onLeave: (invited: boolean) => void }) {
  const { challenge: c, myStatus, myProgress, standings } = data;
  const state = data.state ?? challengeState(c.startsOn, c.endsOn);
  const ended = state === 'ended';
  const done = myStatus === 'completed';
  const inIt = !!myStatus && myStatus !== 'invited';
  const unit = objectiveUnit(c.objective);
  const pace = inIt && state === 'running' ? challengePace(c, myProgress) : null;
  const action = inIt && !done && state === 'running' ? objectiveAction(c.objective) : null;
  const me = standings.find((s) => s.isMe);
  const invited = data.invited ?? [];

  return (
    <>
      <Card accent={done ? colors.gold : undefined}>
        <T variant="title">{c.title}</T>
        {c.description ? <T variant="small" style={{ marginTop: space.xs }}>{c.description}</T> : null}
        <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
          <Pill label={describeObjective(c.objective)} color={colors.lume} icon="flag" />
          {c.rewardXp > 0 ? <Pill label={`${c.rewardXp} XP`} color={colors.gold} icon={done ? 'check' : undefined} /> : null}
        </Row>
        <T variant="tiny" style={{ marginTop: space.md }}><Dotted parts={[`${formatDate(c.startsOn, false)} → ${formatDate(c.endsOn, false)}`, timingLabel(state, c.startsOn, c.endsOn)]} /></T>
        {data.creator ? <T variant="tiny">{data.isCreator ? 'Created by you' : `Created by ${data.creator.name}`}</T> : null}
        {inIt ? (
          <View style={{ marginTop: space.md }}>
            <ProgressBar value={Math.min(myProgress, c.target)} max={Math.max(1, c.target)} color={done ? colors.gold : colors.lume} height={8} />
            <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
              <T variant="small">{done ? 'Complete' : progressLabel(myProgress, c.target, unit)}</T>
              {pace ? <T variant="small" color={pace.onTrack ? colors.success : colors.warning}>{pace.status}</T> : null}
            </Row>
            {pace ? <T variant="tiny" style={{ marginTop: 2 }}>{pace.detail}</T> : null}
          </View>
        ) : null}
      </Card>

      {state === 'upcoming' && inIt ? <View style={{ marginTop: space.md }}><Notice>{`Starts ${formatDate(c.startsOn)}. Activities count from that day.`}</Notice></View> : null}
      {error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(error)}</Notice></View> : null}

      {action ? <Button label="Log activity" icon="plus" onPress={() => router.push(action.href as never)} style={{ marginTop: space.md }} /> : null}
      {!ended && !inIt ? <Button label={myStatus === 'invited' ? 'Accept invitation' : 'Join challenge'} onPress={onJoin} loading={joining} style={{ marginTop: space.md }} /> : null}
      {!ended && myStatus === 'invited' ? <Button label="Decline" variant="ghost" onPress={() => onLeave(true)} loading={leaving} style={{ marginTop: space.sm }} /> : null}

      {ended ? <Recap data={data} unit={unit} /> : null}

      <Section title={ended ? 'Final standings' : 'Standings'}>
        {standings.length === 0 ? (
          <EmptyState icon="users" title="Nobody yet" body="Be the first to join." />
        ) : (
          <Card style={{ paddingVertical: space.xs }}>
            {standings.map((s) => (
              <PlayerRow
                key={s.player.userId}
                player={s.player}
                position={s.position}
                highlight={s.isMe}
                right={
                  <Row gap={space.xs}>
                    {s.completed ? <Icon name="check" size={14} color={colors.gold} /> : null}
                    <T variant="bodyStrong" color={s.completed ? colors.gold : colors.text}>{amount(s.progress, unit)}</T>
                  </Row>
                }
              />
            ))}
          </Card>
        )}
        {!ended && me && standings.length > 1 ? <T variant="tiny" center style={{ marginTop: space.sm }}>{`You are ${me.position} of ${standings.length}`}</T> : null}
        <T variant="tiny" center style={{ marginTop: space.sm }}>Progress is counted by the server from accepted activities, with per-session caps, not from numbers anyone types in.</T>
      </Section>

      {invited.length > 0 && !ended ? (
        <Section title="Waiting to answer">
          <Card style={{ paddingVertical: space.xs }}>
            {invited.map((p) => <PlayerRow key={p.userId} player={p} right={<T variant="tiny">Not answered yet</T>} />)}
          </Card>
        </Section>
      ) : null}

      {!ended && myStatus === 'joined' ? <Button label="Leave challenge" variant="ghost" onPress={() => onLeave(false)} loading={leaving} style={{ marginTop: space.lg }} /> : null}
    </>
  );
}

/** How it ended: the podium and where you finished. */
function Recap({ data, unit }: { data: Detail; unit: string }) {
  const { standings, myStatus, challenge: c } = data;
  const me = standings.find((s) => s.isMe);
  const podium = standings.slice(0, 3);
  const finishers = standings.filter((s) => s.completed).length;
  const headline = myStatus === 'completed' ? (c.rewardXp > 0 ? `You completed it · +${c.rewardXp} XP` : 'You completed it') : me ? 'Not finished this time' : null;
  return (
    <Section title="Result">
      <Card accent={myStatus === 'completed' ? colors.gold : undefined}>
        {headline ? <T variant="heading">{headline}</T> : null}
        {me && standings.length > 1 ? <T variant="small">{`You finished ${me.position} of ${standings.length}`}</T> : null}
        <T variant="tiny" style={{ marginTop: space.xs }}>{finishers === 1 ? '1 person reached the target' : `${finishers} people reached the target`}</T>
        {podium.length > 1 ? (
          <Row gap={space.sm} style={{ marginTop: space.md, justifyContent: 'space-between' }} align="flex-start">
            {podium.map((s, i) => (
              <View key={s.player.userId} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                <Icon name="trophy" size={22} color={MEDALS[i]} />
                <T variant="small" numberOfLines={1} color={s.isMe ? colors.gold : colors.text}>{s.player.name}</T>
                <T variant="tiny">{amount(s.progress, unit)}</T>
              </View>
            ))}
          </Row>
        ) : null}
      </Card>
    </Section>
  );
}
