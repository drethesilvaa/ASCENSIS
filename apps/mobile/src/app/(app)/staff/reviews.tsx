import { Linking, View } from 'react-native';
import { getDiscipline } from '@ascensis/engine';
import { errorMessage } from '@/api/client';
import { useCoachVerificationQueue, useVerifyCoach } from '@/api/community';
import { useReviewDecision, useReviewQueue } from '@/api/hooks';
import { useRejectCoach, useSnoozed, useUnsnooze } from '@/api/staff';
import { confirmReject, SnoozeButton } from '@/components/staff/actions';
import { Async, Button, Card, EmptyState, Notice, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { dateLocale } from '@/lib/i18n';

export default function StaffReviews() {
  const queue = useReviewQueue();
  const decision = useReviewDecision();
  const busy = (id: string, status: 'approved' | 'rejected') => decision.isPending && decision.variables?.id === id && decision.variables.status === status;
  return <Screen title="Review queue" subtitle="Flagged results awaiting staff" back refreshing={queue.isRefetching} onRefresh={() => void queue.refetch()}>
    {decision.error ? <Notice tone="danger">{errorMessage(decision.error)}</Notice> : null}
    <Async query={queue} empty={<EmptyState icon="check" title="Queue is clear" body="There are no flagged results waiting for review." />}>
      {(items) => <>
        <Notice tone="warning">Approve only when the submitted proof is enough to support the result. Rejected results remain recorded but do not count toward progression.</Notice>
        {items.map((item) => <Card key={item.id} style={{ marginTop: space.md }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}><T variant="heading">{item.reason}</T><T variant="tiny">{item.user.email} · {new Date(item.createdAt).toLocaleString(dateLocale())}</T></View>
            <T variant="label" color={colors.warning}>PENDING</T>
          </Row>
          {item.proofs.length ? <Section title="Submitted proof" style={{ marginTop: space.md }}>{item.proofs.map((proof) => <Card key={proof.id} style={{ marginTop: space.sm }} onPress={() => void Linking.openURL(proof.uri)} label={`Open ${proof.kind} proof`}><T variant="small" color={colors.gold}>{proof.kind}: {proof.uri}</T>{proof.note ? <T variant="tiny">{proof.note}</T> : null}</Card>)}</Section> : <T variant="small" style={{ marginTop: space.md }}>No proof attached yet. Tell the athlete what is still needed before deciding.</T>}
          <Row style={{ marginTop: space.md }} gap={space.sm}>
            <Button label="Reject" variant="danger" small loading={busy(item.id, 'rejected')} onPress={() => confirmReject('Reject this result?', 'It stays on the athlete’s record but does not count.', (note) => decision.mutate({ id: item.id, status: 'rejected', note }))} style={{ flex: 1 }} />
            <SnoozeButton kind="review" itemId={item.id} style={{ flex: 1 }} />
            <Button label="Approve" small loading={busy(item.id, 'approved')} onPress={() => decision.mutate({ id: item.id, status: 'approved' })} style={{ flex: 1 }} />
          </Row>
        </Card>)}
      </>}
    </Async>
    <CoachVerification />
    <Snoozed />
  </Screen>;
}

/** Accepted coach relationships waiting for a staff check before the coach can record results. */
function CoachVerification() {
  const queue = useCoachVerificationQueue(true);
  const verify = useVerifyCoach();
  const reject = useRejectCoach();
  const items = queue.data ?? [];
  const error = verify.error ?? reject.error;
  return (
    <Section title="Coach relationships to verify">
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      {items.length === 0 ? <Card><T variant="small" center>No coach relationships are waiting.</T></Card> : items.map((r) => (
        <Card key={r.id} style={{ marginBottom: space.md }}>
          <T variant="heading">{`${r.coach?.name ?? 'Coach'} coaches ${r.athlete?.name ?? 'an athlete'}`}</T>
          <T variant="tiny">{`${getDiscipline(r.disciplineKey)?.name ?? r.disciplineKey} · accepted by the athlete · ${new Date(r.createdAt).toLocaleDateString(dateLocale())}`}</T>
          {r.note ? <T variant="small" style={{ marginTop: space.xs }}>{`“${r.note}”`}</T> : null}
          <T variant="tiny" style={{ marginTop: space.sm }}>Verify only after confirming the coach is real (club listing, federation licence or similar).</T>
          <Row style={{ marginTop: space.sm }} gap={space.sm}>
            <Button label="Reject" variant="danger" small loading={reject.isPending && reject.variables?.id === r.id} onPress={() => confirmReject('Reject this coach?', 'The coach and the athlete are told it could not be verified. The coach can invite again.', (note) => reject.mutate({ id: r.id, note }))} style={{ flex: 1 }} />
            <SnoozeButton kind="coach" itemId={r.id} style={{ flex: 1 }} />
            <Button label="Verify coach" small loading={verify.isPending && verify.variables === r.id} onPress={() => verify.mutate(r.id)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
    </Section>
  );
}

/** Everything put off for later, across all staff queues, with a way to bring it back now. */
function Snoozed() {
  const snoozed = useSnoozed();
  const unsnooze = useUnsnooze();
  const items = snoozed.data ?? [];
  if (items.length === 0) return null;
  return (
    <Section title={`Snoozed (${items.length})`}>
      {items.map((s) => (
        <Card key={`${s.kind}:${s.itemId}`} style={{ marginBottom: space.md }}>
          <T variant="bodyStrong">{s.title}</T>
          <T variant="tiny">{`${s.detail} · back ${new Date(s.until).toLocaleString(dateLocale())}`}</T>
          {!s.open ? <T variant="tiny" color={colors.textFaint}>Already decided.</T> : null}
          <Button label="Bring back" variant="ghost" small loading={unsnooze.isPending && unsnooze.variables?.itemId === s.itemId} onPress={() => unsnooze.mutate({ kind: s.kind, itemId: s.itemId })} style={{ alignSelf: 'flex-start', marginTop: space.xs }} />
        </Card>
      ))}
    </Section>
  );
}
