import { Linking, View } from 'react-native';
import { useReviewDecision, useReviewQueue } from '@/api/hooks';
import { Async, Button, Card, EmptyState, Notice, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';

export default function StaffReviews() {
  const queue = useReviewQueue();
  const decision = useReviewDecision();
  return <Screen title="Review queue" subtitle="Flagged results awaiting staff" back refreshing={queue.isRefetching} onRefresh={() => void queue.refetch()}>
    <Async query={queue} empty={<EmptyState icon="check" title="Queue is clear" body="There are no flagged results waiting for review." />}>
      {(items) => <>
        <Notice tone="warning">Approve only when the submitted proof is enough to support the result. Rejected results remain recorded but do not count toward progression.</Notice>
        {items.map((item) => <Card key={item.id} style={{ marginTop: space.md }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}><T variant="heading">{item.reason}</T><T variant="tiny">{item.user.email} · {new Date(item.createdAt).toLocaleString()}</T></View>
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
  </Screen>;
}
