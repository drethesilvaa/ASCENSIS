import { router } from 'expo-router';
import { View } from 'react-native';
import { useChallenges } from '@/api/hooks';
import type { ChallengeSummary } from '@/api/types';
import { useFeatureAccess } from '@/components/billing/PaidGate';
import { Async, Button, Card, EmptyState, Icon, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { daysUntil } from '@/lib/format';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

const SCOPE: Record<string, { label: string; icon: 'helm' | 'users' | 'banner' | 'mountain' }> = {
  individual: { label: 'Personal', icon: 'helm' },
  friends: { label: 'Friends', icon: 'users' },
  guild: { label: 'Guild', icon: 'banner' },
  community: { label: copy.realmScope, icon: 'mountain' },
};

export function ChallengeCard({ challenge }: { challenge: ChallengeSummary }) {
  const scope = SCOPE[challenge.scope]!;
  const done = challenge.myStatus === 'completed';
  const left = daysUntil(challenge.endsOn);
  return (
    <Card onPress={() => router.push(`/challenges/${challenge.id}`)} style={{ marginBottom: space.md }} accent={done ? colors.gold : undefined} label={challenge.title}>
      <Row align="flex-start">
        <View style={{ flex: 1 }}>
          <Row gap={space.xs}><Icon name={scope.icon} size={14} color={colors.lume} /><T variant="label" color={colors.lume}>{scope.label} · {challenge.participants} taking part</T></Row>
          <T variant="heading" style={{ marginTop: 2 }}>{challenge.title}</T>
          {challenge.description ? <T variant="small" numberOfLines={2}>{challenge.description}</T> : null}
        </View>
        {challenge.rewardXp > 0 ? <Pill label={`${challenge.rewardXp} XP`} color={colors.gold} icon={done ? 'check' : undefined} /> : null}
      </Row>
      {challenge.myStatus && challenge.myStatus !== 'invited' ? (
        <View style={{ marginTop: space.md }}>
          <ProgressBar value={challenge.myProgress} max={challenge.target} color={done ? colors.gold : colors.lume} />
          <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
            <T variant="tiny">{Math.round(challenge.myProgress * 10) / 10} / {challenge.target}</T>
            <T variant="tiny">{challenge.state === 'ended' ? 'Ended' : left <= 1 ? 'Ends today' : `${left} days left`}</T>
          </Row>
        </View>
      ) : (
        <T variant="tiny" style={{ marginTop: space.sm }}>{challenge.myStatus === 'invited' ? 'You are invited · ' : ''}{challenge.state === 'ended' ? 'Ended' : `${left} days left`}</T>
      )}
    </Card>
  );
}

export default function Challenges() {
  const challenges = useChallenges();
  const canCreate = useFeatureAccess('challenges');
  return (
    <Screen title="Challenges" subtitle={copy.challengesSubtitle} back refreshing={challenges.isRefetching} onRefresh={() => void challenges.refetch()}>
      <Button label="Create a challenge" icon={canCreate ? 'plus' : 'lock'} variant="secondary" onPress={() => router.push('/challenges/new')} />
      <Async query={challenges}>
        {(c) => (
          <>
            {c.invitations.length > 0 ? <Section title="Invitations">{c.invitations.map((x) => <ChallengeCard key={x.id} challenge={x} />)}</Section> : null}
            <Section title="Your challenges">
              {c.active.length === 0 ? <EmptyState icon="flag" title="No active challenge" body="Create one, or join an open challenge below. You can take part in three at a time." /> : c.active.map((x) => <ChallengeCard key={x.id} challenge={x} />)}
            </Section>
            {c.discover.length > 0 ? <Section title="Open to join">{c.discover.map((x) => <ChallengeCard key={x.id} challenge={x} />)}</Section> : null}
            {c.past.length > 0 ? <Section title="Past">{c.past.slice(0, 10).map((x) => <ChallengeCard key={x.id} challenge={x} />)}</Section> : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
