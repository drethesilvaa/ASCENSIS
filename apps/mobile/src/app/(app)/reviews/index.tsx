import { getActivityType, getAssessmentType } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { PROOF_KINDS, useAddProof, useMyReviews, type MyReview, type ProofKind } from '@/api/community';
import { Async, Button, Card, Chip, EmptyState, Field, Notice, Pill, Row, Screen, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const STATUS: Record<MyReview['status'], { label: string; color: string }> = {
  pending: { label: 'Waiting', color: colors.warning },
  approved: { label: 'Approved', color: colors.success },
  rejected: { label: 'Not approved', color: colors.danger },
};
const kindLabel = (kind: string) => PROOF_KINDS.find((k) => k.value === kind)?.label ?? 'Link';

function subject(r: MyReview): { title: string; onPress?: () => void } {
  if (r.activity) return { title: `${getActivityType(r.activity.typeKey)?.name ?? r.activity.typeKey} · ${formatDate(r.activity.startedAt, false)}`, onPress: () => router.push(`/activities/${r.activity!.id}`) };
  if (r.assessment) return { title: `${getAssessmentType(r.assessment.typeKey)?.name ?? r.assessment.typeKey} · ${formatDate(r.assessment.measuredAt, false)}` };
  return { title: 'A result that has since been removed' };
}

/** Your requests for a staff check of held results, and the proof you sent. */
export default function MyReviews() {
  const reviews = useMyReviews();
  return (
    <Screen title="Result reviews" subtitle="Results held for review, and what you sent to have them checked." back refreshing={reviews.isRefetching} onRefresh={() => void reviews.refetch()}>
      <Async query={reviews}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon="check" title="No reviews" body="When a result is held for review, open it and tap Ask for a review. Your requests appear here." />
          ) : (
            <>{list.map((r) => <ReviewCard key={r.id} review={r} />)}</>
          )
        }
      </Async>
    </Screen>
  );
}

function ReviewCard({ review: r }: { review: MyReview }) {
  const status = STATUS[r.status];
  const about = subject(r);
  const [adding, setAdding] = useState(false);
  return (
    <Card style={{ marginBottom: space.md }} onPress={about.onPress} label={about.title}>
      <Row style={{ justifyContent: 'space-between' }} align="flex-start">
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{about.title}</T>
          <T variant="tiny">{`Sent ${formatDate(r.createdAt, false)}${r.decidedAt ? ` · decided ${formatDate(r.decidedAt, false)}` : ''}`}</T>
        </View>
        <Pill label={status.label} color={status.color} />
      </Row>
      <T variant="small" style={{ marginTop: space.sm }}>{`“${r.reason}”`}</T>
      {r.decisionNote ? <Notice tone={r.status === 'approved' ? 'success' : 'warning'} title="Reviewer’s note">{r.decisionNote}</Notice> : null}
      {r.status === 'approved' ? <T variant="tiny" style={{ marginTop: space.xs }}>The result now counts toward your progress.</T> : null}
      {r.status === 'rejected' ? <T variant="tiny" style={{ marginTop: space.xs }}>The result stays out of your progress. Your other results are not affected.</T> : null}

      {r.proofs.length > 0 ? (
        <View style={{ marginTop: space.md }}>
          <T variant="label" style={{ marginBottom: space.xs }}>Proof</T>
          {r.proofs.map((p) => (
            <T key={p.id} variant="small" color={colors.gold} onPress={() => void Linking.openURL(p.uri)} numberOfLines={1}>{`${kindLabel(p.kind)}: ${p.uri}`}</T>
          ))}
        </View>
      ) : r.status === 'pending' ? (
        <T variant="tiny" style={{ marginTop: space.sm }}>No proof yet. Adding a link makes the check faster.</T>
      ) : null}

      {r.status === 'pending' ? (adding ? <AddProof reviewId={r.id} onDone={() => setAdding(false)} /> : <Button label="Add proof" icon="link" variant="secondary" small onPress={() => setAdding(true)} style={{ alignSelf: 'flex-start', marginTop: space.md }} />) : null}
    </Card>
  );
}

function AddProof({ reviewId, onDone }: { reviewId: string; onDone: () => void }) {
  const add = useAddProof();
  const [kind, setKind] = useState<ProofKind>('race_link');
  const [uri, setUri] = useState('');
  const valid = /^https?:\/\/\S+\.\S+/i.test(uri.trim());
  return (
    <View style={{ marginTop: space.md }}>
      <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.sm }}>
        {PROOF_KINDS.map((k) => <Chip key={k.value} label={k.label} selected={kind === k.value} onPress={() => setKind(k.value)} />)}
      </Row>
      <Field label="Link" value={uri} onChangeText={setUri} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={trMaybe('https://')} error={uri && !valid ? 'Enter a full link starting with https://' : undefined} />
      {add.error ? <Notice tone="danger">{errorMessage(add.error)}</Notice> : null}
      <Row>
        <Button label="Cancel" variant="ghost" small onPress={onDone} style={{ flex: 1 }} />
        <Button label="Add" small disabled={!valid} loading={add.isPending} onPress={() => add.mutate({ reviewId, kind, uri: uri.trim() }, { onSuccess: onDone })} style={{ flex: 1 }} />
      </Row>
    </View>
  );
}
