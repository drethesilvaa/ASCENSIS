import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useChallenges } from '@/api/hooks';
import type { ChallengeSummary } from '@/api/types';
import { Async, Button, Card, Dotted, EmptyState, Icon, IconButton, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { challengePace, objectiveUnit, progressLabel, scopeInfo, timingLabel } from '@/lib/challenges';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

const PAST_PREVIEW = 5;

export function ChallengeCard({ challenge, onAnswer, answering }: { challenge: ChallengeSummary; onAnswer?: (decision: 'join' | 'leave') => void; answering?: boolean }) {
  const scope = scopeInfo(challenge.scope);
  const done = challenge.myStatus === 'completed';
  const invited = challenge.myStatus === 'invited';
  const inIt = !!challenge.myStatus && !invited;
  const unit = objectiveUnit(challenge.objective);
  const timing = timingLabel(challenge.state, challenge.startsOn, challenge.endsOn);
  const pace = inIt && challenge.state === 'running' ? challengePace(challenge, challenge.myProgress) : null;
  const pastResult = challenge.state === 'ended' && inIt ? (done ? 'Completed' : 'Not finished') : null;
  return (
    <Card onPress={() => router.push(`/challenges/${challenge.id}`)} style={{ marginBottom: space.md }} accent={done ? colors.gold : undefined} label={challenge.title}>
      <Row align="flex-start">
        <View style={{ flex: 1 }}>
          <Row gap={space.xs}><Icon name={scope.icon} size={14} color={colors.lume} /><T variant="label" color={colors.lume}>{`${scope.label} · ${challenge.participants} taking part`}</T></Row>
          <T variant="heading" style={{ marginTop: 2 }}>{challenge.title}</T>
          {challenge.description ? <T variant="small" numberOfLines={2}>{challenge.description}</T> : null}
        </View>
        {challenge.rewardXp > 0 ? <Pill label={`${challenge.rewardXp} XP`} color={colors.gold} icon={done ? 'check' : undefined} /> : null}
      </Row>
      {inIt ? (
        <View style={{ marginTop: space.md }}>
          <ProgressBar value={Math.min(challenge.myProgress, challenge.target)} max={Math.max(1, challenge.target)} color={done ? colors.gold : colors.lume} />
          <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
            <T variant="tiny">{progressLabel(challenge.myProgress, challenge.target, unit)}</T>
            <T variant="tiny" color={pastResult === 'Completed' ? colors.gold : undefined}>{pastResult ?? (done ? 'Completed' : timing)}</T>
          </Row>
          {pace ? <T variant="tiny" color={pace.onTrack ? colors.success : colors.warning} style={{ marginTop: 2 }}>{pace.status}</T> : null}
        </View>
      ) : (
        <T variant="tiny" style={{ marginTop: space.sm }}><Dotted parts={[invited && 'You are invited', timing]} /></T>
      )}
      {invited && onAnswer ? (
        <Row gap={space.sm} style={{ marginTop: space.md }}>
          <Button label="Decline" variant="ghost" small disabled={answering} onPress={() => onAnswer('leave')} style={{ flex: 1 }} />
          <Button label="Accept" small disabled={answering} loading={answering} onPress={() => onAnswer('join')} style={{ flex: 1 }} />
        </Row>
      ) : null}
    </Card>
  );
}

export default function Challenges() {
  const challenges = useChallenges();
  const answer = useApiMutation<{ id: string; decision: 'join' | 'leave' }>(({ id, decision }) => ({ path: `/challenges/${id}/${decision}`, method: 'POST' }));
  const [showAllPast, setShowAllPast] = useState(false);
  const capacity = challenges.data?.capacity;
  const full = !!capacity && capacity.used >= capacity.max;

  return (
    <Screen
      title="Challenges"
      subtitle={copy.challengesSubtitle}
      back
      right={<IconButton name="plus" label="Create a challenge" onPress={() => router.push('/challenges/new')} />}
      refreshing={challenges.isRefetching}
      onRefresh={() => void challenges.refetch()}>
      <Async query={challenges}>
        {(c) => (
          <>
            {capacity ? (
              <Card style={{ marginBottom: space.sm }}>
                <Row>
                  <View style={{ flex: 1 }}>
                    <T variant="bodyStrong">{`${capacity.used} of ${capacity.max} places in use`}</T>
                    <T variant="tiny">{full ? 'A place frees up when one of your challenges ends.' : 'You can take part in three challenges at a time.'}</T>
                  </View>
                  <Button label="Create" icon="plus" small variant="secondary" disabled={full} onPress={() => router.push('/challenges/new')} />
                </Row>
              </Card>
            ) : (
              <Button label="Create a challenge" icon="plus" variant="secondary" onPress={() => router.push('/challenges/new')} />
            )}

            {answer.error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(answer.error)}</Notice></View> : null}

            {c.invitations.length > 0 ? (
              <Section title="Invitations">
                {c.invitations.map((x) => (
                  <ChallengeCard key={x.id} challenge={x} answering={answer.isPending && answer.variables?.id === x.id} onAnswer={(decision) => answer.mutate({ id: x.id, decision })} />
                ))}
              </Section>
            ) : null}

            <Section title="Your challenges">
              {c.active.length === 0 ? <EmptyState icon="flag" title="No active challenge" body="Create one, or join an open challenge below. You can take part in three at a time." /> : c.active.map((x) => <ChallengeCard key={x.id} challenge={x} />)}
            </Section>

            {c.discover.length > 0 ? <Section title="Open to join">{c.discover.map((x) => <ChallengeCard key={x.id} challenge={x} />)}</Section> : null}

            {c.past.length > 0 ? (
              <Section title="Past" action={c.past.length > PAST_PREVIEW ? (showAllPast ? 'Show less' : `See all ${c.past.length}`) : undefined} onAction={() => setShowAllPast((v) => !v)}>
                {(showAllPast ? c.past : c.past.slice(0, PAST_PREVIEW)).map((x) => <ChallengeCard key={x.id} challenge={x} />)}
              </Section>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
