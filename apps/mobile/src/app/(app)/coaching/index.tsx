import { getDiscipline } from '@ascensis/engine';
import { router } from 'expo-router';
import { Alert, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useCoaching, useGrantCoachAccess, useRespondToCoach, useRevokeCoachAccess, type CoachRelationship } from '@/api/community';
import { useFeatureAccess } from '@/components/billing/PaidGate';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, EmptyState, ListItem, Notice, Pill, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

const STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: 'Invited', color: colors.warning },
  accepted: { label: 'Waiting for verification', color: colors.lume },
  verified: { label: 'Verified', color: colors.success },
  declined: { label: 'Declined', color: colors.textFaint },
};
const statusOf = (r: CoachRelationship) => (r.expired ? { label: 'Expired', color: colors.textFaint } : STATUS[r.status] ?? { label: r.status, color: colors.textMuted });
const discipline = (key: string) => getDiscipline(key)?.name ?? key;

/**
 * Coaching, both ways: coaches who confirm your competition results (and, if you allow it,
 * read your sessions), and athletes you coach.
 */
export default function Coaching() {
  const coaching = useCoaching();
  const canCoach = useFeatureAccess('coach');
  return (
    <Screen
      title="Coaching"
      subtitle="A verified coach can record your competition results. You choose whether they also see your sessions."
      back
      refreshing={coaching.isRefetching}
      onRefresh={() => void coaching.refetch()}
      footer={<Button label="Invite an athlete I coach" icon={canCoach ? 'plus' : 'lock'} variant="secondary" onPress={() => router.push('/coaching/invite')} />}>
      <Async query={coaching}>
        {(rows) => {
          const myCoaches = rows.filter((r) => r.role === 'athlete' && r.status !== 'declined');
          const myAthletes = rows.filter((r) => r.role === 'coach' && r.status !== 'declined');
          return (
            <>
              <Section title="My coaches" style={{ marginTop: 0 }}>
                {myCoaches.length === 0 ? (
                  <Card><T variant="small" center>No coaches yet. A coach invites you from their own Ascensis account, and the invitation appears here.</T></Card>
                ) : myCoaches.map((r) => <CoachCard key={r.id} relationship={r} />)}
              </Section>

              <Section title="Athletes I coach">
                {myAthletes.length === 0 ? (
                  <EmptyState icon="users" title="No athletes yet" body="Invite an athlete you coach. Once they accept and Ascensis verifies the relationship, you can record their competition results." />
                ) : myAthletes.map((r) => <AthleteCard key={r.id} relationship={r} />)}
              </Section>

              <Section title="How it works">
                <Card>
                  {[
                    ['1. Invite', 'The coach invites the athlete for one discipline. The athlete gets an email and an in-app invitation.'],
                    ['2. Accept', 'The athlete accepts. Ascensis then verifies that the coach is real.'],
                    ['3. Record results', 'A verified coach can submit competition results. Staff confirm them before they count as verified.'],
                    ['4. Session access (optional)', 'Only if the athlete turns it on, the coach can read their recent sessions. It can be turned off at any time.'],
                  ].map(([title, body]) => (
                    <View key={title} style={{ paddingVertical: space.xs }}>
                      <T variant="bodyStrong">{title}</T>
                      <T variant="small">{body}</T>
                    </View>
                  ))}
                </Card>
              </Section>

              <Section title="For coaches">
                <Card style={{ paddingVertical: space.xs }}>
                  <ListItem icon="ruler" title="Coach plan" detail={canCoach ? 'What your plan includes' : 'Coach your athletes in Ascensis'} onPress={() => router.push('/plans')} />
                </Card>
              </Section>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

function CoachCard({ relationship: r }: { relationship: CoachRelationship }) {
  const respond = useRespondToCoach();
  const grant = useGrantCoachAccess();
  const revoke = useRevokeCoachAccess();
  const status = statusOf(r);
  const name = r.coach?.name ?? 'Your coach';
  const error = respond.error ?? grant.error ?? revoke.error;
  return (
    <Card style={{ marginBottom: space.md }}>
      {r.coach ? <PlayerRow player={r.coach} onPress={() => router.push(`/players/${r.coachId}`)} /> : <T variant="bodyStrong">{name}</T>}
      <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
        <T variant="small">{`Coach for ${discipline(r.disciplineKey)}`}</T>
        <Pill label={status.label} color={status.color} />
      </Row>
      {r.note ? <T variant="small" style={{ marginTop: space.xs }}>{`“${r.note}”`}</T> : null}
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}

      {r.status === 'pending' && !r.expired ? (
        <>
          <T variant="tiny" style={{ marginTop: space.sm }}>{`Accept only if ${name} really coaches you. Invitation expires ${r.expiresAt ? formatDate(r.expiresAt, false) : 'soon'}.`}</T>
          <Row style={{ marginTop: space.sm }}>
            <Button label="Decline" variant="ghost" small loading={respond.isPending} onPress={() => respond.mutate({ id: r.id, decision: 'decline' })} style={{ flex: 1 }} />
            <Button label="Accept" small loading={respond.isPending} onPress={() => respond.mutate({ id: r.id, decision: 'accept' })} style={{ flex: 1 }} />
          </Row>
        </>
      ) : null}
      {r.status === 'accepted' ? <T variant="tiny" style={{ marginTop: space.sm }}>Ascensis is verifying this coach. You will be able to share your sessions once it is verified.</T> : null}
      {r.status === 'verified' ? (
        <Toggle
          label="Let them see my sessions"
          description="Your recent activities, with notes. Never your health data, photos or messages. Turn off at any time."
          value={r.sessionAccess}
          onChange={(on) => {
            if (on) {
              Alert.alert(`Share your sessions with ${name}?`, 'They will see your last 100 activities, including notes, until you turn this off.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Share', onPress: () => grant.mutate(r.coachId) },
              ]);
            } else revoke.mutate(r.coachId);
          }}
        />
      ) : null}
    </Card>
  );
}

function AthleteCard({ relationship: r }: { relationship: CoachRelationship }) {
  const status = statusOf(r);
  return (
    <Card style={{ marginBottom: space.md }}>
      {r.athlete ? <PlayerRow player={r.athlete} onPress={() => router.push(`/players/${r.athleteId}`)} /> : <T variant="bodyStrong">An athlete</T>}
      <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
        <T variant="small">{discipline(r.disciplineKey)}</T>
        <Pill label={status.label} color={status.color} />
      </Row>
      {r.status === 'pending' && !r.expired ? <T variant="tiny" style={{ marginTop: space.sm }}>Waiting for the athlete to accept.</T> : null}
      {r.expired ? <T variant="tiny" style={{ marginTop: space.sm }}>This invitation expired. Invite them again if you still coach them.</T> : null}
      {r.status === 'accepted' ? <T variant="tiny" style={{ marginTop: space.sm }}>Accepted. Ascensis is verifying the relationship.</T> : null}
      {r.status === 'verified' ? (
        <Row style={{ marginTop: space.sm }}>
          <Button label="Record a result" icon="trophy" small onPress={() => router.push({ pathname: '/coaching/result', params: { athleteId: r.athleteId, disciplineKey: r.disciplineKey, name: r.athlete?.name ?? '' } })} style={{ flex: 1 }} />
          <Button label="Sessions" variant="secondary" small disabled={!r.sessionAccess} onPress={() => router.push({ pathname: '/coaching/[clientId]', params: { clientId: r.athleteId, name: r.athlete?.name ?? '' } })} style={{ flex: 1 }} />
        </Row>
      ) : null}
      {r.status === 'verified' && !r.sessionAccess ? <T variant="tiny" style={{ marginTop: space.xs }}>The athlete has not shared their sessions with you.</T> : null}
      {r.status === 'verified' && getDiscipline(r.disciplineKey)?.milestoneLadder ? (
        <Button label="Record a promotion" icon="crest" variant="secondary" small onPress={() => router.push({ pathname: '/coaching/promote', params: { athleteId: r.athleteId, disciplineKey: r.disciplineKey, name: r.athlete?.name ?? '' } })} style={{ marginTop: space.sm }} />
      ) : null}
    </Card>
  );
}
