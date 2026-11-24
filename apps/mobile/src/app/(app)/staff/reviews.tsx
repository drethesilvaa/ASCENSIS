import { Linking, View } from 'react-native';
import { getDiscipline } from '@ascensis/engine';
import { errorMessage } from '@/api/client';
import { useCoachVerificationQueue, useVerifyCoach } from '@/api/community';
import { useReviewDecision, useReviewQueue } from '@/api/hooks';
import { Async, Button, Card, EmptyState, Notice, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { dateLocale } from '@/lib/i18n';

export default function StaffReviews() {
  const queue = useReviewQueue();
  const decision = useReviewDecision();
  return <Screen title="Review queue" subtitle="Flagged results awaiting staff" back refreshing={queue.isRefetching} onRefresh={() => void queue.refetch()}>
    <Async query={queue} empty={<EmptyState icon="check" title="Queue is clear" body="There are no flagged results waiting for review." />}>
      {(items) => <>
        <Notice tone="warning">Approve only when the submitted proof is enough to support the result. Rejected results remain recorded but do not count toward progression.</Notice>
        {items.map((item) => <Card key={item.id} style={{ marginTop: space.md }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}><T variant="heading">{item.reason}</T><T variant="tiny">{item.user.email} · {new Date(item.createdAt).toLocaleString(dateLocale())}</T></View>
            <T variant="label" color={colors.warning}>PENDING</T>
          </Row>
          {item.proofs.length ? <Section title="Submitted proof" style={{ marginTop: space.md }}>{item.proofs.map((proof) => <Card key={proof.id} style={{ marginTop: space.sm }} onPress={() => void Linking.openURL(proof.uri)} label={`Open ${proof.kind} proof`}><T variant="small" color={colors.gold}>{proof.kind}: {proof.uri}</T>{proof.note ? <T variant="tiny">{proof.note}</T> : null}</Card>)}</Section> : <T variant="small" style={{ marginTop: space.md }}>No proof attached yet. Tell the athlete what is still needed before deciding.</T>}
          <Row style={{ marginTop: space.md }}>
            <Button label="Reject" variant="danger" small loading={decision.isPending} onPress={() => decision.mutate({ id: item.id, status: 'rejected' })} style={{ flex: 1 }} />
            <Button label="Approve" small loading={decision.isPending} onPress={() => decision.mutate({ id: item.id, status: 'approved' })} style={{ flex: 1 }} />
          </Row>
        </Card>)}
      </>}
    </Async>
    <CoachVerification />
  </Screen>;
}

/** Accepted coach relationships waiting for a staff check before the coach can record results. */
function CoachVerification() {
  const queue = useCoachVerificationQueue(true);
  const verify = useVerifyCoach();
  const items = queue.data ?? [];
  return (
    <Section title="Coach relationships to verify">
      {verify.error ? <Notice tone="danger">{errorMessage(verify.error)}</Notice> : null}
      {items.length === 0 ? <Card><T variant="small" center>No coach relationships are waiting.</T></Card> : items.map((r) => (
        <Card key={r.id} style={{ marginBottom: space.md }}>
          <T variant="heading">{`${r.coach?.name ?? 'Coach'} coaches ${r.athlete?.name ?? 'an athlete'}`}</T>
          <T variant="tiny">{`${getDiscipline(r.disciplineKey)?.name ?? r.disciplineKey} · accepted by the athlete · ${new Date(r.createdAt).toLocaleDateString(dateLocale())}`}</T>
          {r.note ? <T variant="small" style={{ marginTop: space.xs }}>{`“${r.note}”`}</T> : null}
          <T variant="tiny" style={{ marginTop: space.sm }}>Verify only after confirming the coach is real (club listing, federation licence or similar).</T>
          <Button label="Verify coach" small loading={verify.isPending} onPress={() => verify.mutate(r.id)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        </Card>
      ))}
    </Section>
  );
}
