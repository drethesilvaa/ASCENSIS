import { getActivityType, getAssessmentType, getDiscipline } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { type StaffAssessment, useRejectMilestone, useReviewActivity, useReviewAssessment, useVerificationQueue, useVerifyAssessment, useVerifyMilestone } from '@/api/staff';
import { SnoozeButton } from '@/components/staff/actions';
import { Async, Button, Card, Field, Notice, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe, dateLocale } from '@/lib/i18n';
import { track } from '@/services/monitoring';
import { dialog } from '@/lib/dialog';

const date = (iso: string) => new Date(iso).toLocaleDateString(dateLocale());
const assessmentName = (key: string) => getAssessmentType(key)?.name ?? key;

export default function StaffVerification() {
  const [draft, setDraft] = useState('');
  const [email, setEmail] = useState('');
  const queue = useVerificationQueue(email);
  const verifyAssessment = useVerifyAssessment();
  const reviewAssessment = useReviewAssessment();
  const verifyMilestone = useVerifyMilestone();
  const rejectMilestone = useRejectMilestone();
  const reviewActivity = useReviewActivity();
  const error = verifyAssessment.error ?? reviewAssessment.error ?? verifyMilestone.error ?? rejectMilestone.error ?? reviewActivity.error;
  const confirmReject = (id: string, label: string) =>
    dialog.alert(`Reject ${label}?`, 'It stays on the athlete’s record marked rejected, and the results attached to it stop counting.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reject', style: 'destructive', onPress: () => rejectMilestone.mutate(id) },
    ]);

  const assessmentCard = (a: StaffAssessment, flagged: boolean) => (
    <Card key={a.id} style={{ marginBottom: space.md }}>
      <T variant="heading">{`${assessmentName(a.typeKey)}: ${a.rawValue} ${a.unit}`}</T>
      <T variant="tiny">{`${a.user.email} · ${date(a.measuredAt)} · score ${Math.round(a.score)} · ${a.source.replace(/_/g, ' ')}`}</T>
      {a.note ? <T variant="small" style={{ marginTop: space.xs }}>{`“${a.note}”`}</T> : null}
      <Row style={{ marginTop: space.md }} gap={space.sm}>
        {flagged ? <Button label="Reject" variant="danger" small loading={reviewAssessment.isPending} onPress={() => reviewAssessment.mutate({ id: a.id, decision: 'reject' })} style={{ flex: 1 }} /> : null}
        {flagged ? <SnoozeButton kind="assessment" itemId={a.id} style={{ flex: 1 }} /> : null}
        {flagged ? <Button label="Accept" variant="secondary" small loading={reviewAssessment.isPending} onPress={() => reviewAssessment.mutate({ id: a.id, decision: 'accept' })} style={{ flex: 1 }} /> : null}
        <Button label="Verify" small loading={verifyAssessment.isPending} onPress={() => verifyAssessment.mutate(a.id, { onSuccess: () => track('assessment_coach_verified', { typeKey: a.typeKey }) })} style={{ flex: 1 }} />
      </Row>
    </Card>
  );

  return (
    <Screen title="Result verification" subtitle="Flagged results and unverified milestones" back refreshing={queue.isRefetching} onRefresh={() => void queue.refetch()}>
      <Notice tone="warning">Verify only with third-party evidence (official results, federation records, a timing system). A verified result counts in full and is treated as a competition result.</Notice>
      <View style={{ height: space.lg }} />
      <Field label="Athlete email (optional)" value={draft} onChangeText={setDraft} autoCapitalize="none" keyboardType="email-address" placeholder={trMaybe('Everyone')} hint="Narrow the lists to one athlete and see all of their unverified results." onSubmitEditing={() => setEmail(draft.trim())} returnKeyType="search" />
      <Row gap={space.sm}>
        <Button label="Search" small variant="secondary" onPress={() => setEmail(draft.trim())} style={{ flex: 1 }} />
        {email ? <Button label="Show everyone" small variant="ghost" onPress={() => { setDraft(''); setEmail(''); }} style={{ flex: 1 }} /> : null}
      </Row>
      {error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(error)}</Notice></View> : null}

      <Async query={queue}>
        {(data) => (
          <>
            <Section title={`Flagged results (${data.flaggedAssessments.length})`}>
              {data.flaggedAssessments.length ? data.flaggedAssessments.map((a) => assessmentCard(a, true)) : <Card><T variant="small" center>No flagged results.</T></Card>}
            </Section>

            <Section title={`Flagged activities (${data.flaggedActivities.length})`}>
              {data.flaggedActivities.length ? data.flaggedActivities.map((a) => (
                <Card key={a.id} style={{ marginBottom: space.md }}>
                  <T variant="heading">{getActivityType(a.typeKey)?.name ?? a.typeKey}</T>
                  <T variant="tiny">{`${a.user.email} · ${date(a.startedAt)} · ${Math.round(a.durationSec / 60)} min`}</T>
                  {a.validationIssues?.length ? <T variant="small" color={colors.warning} style={{ marginTop: space.xs }}>{a.validationIssues.map((i) => i.message).filter(Boolean).join(' ')}</T> : null}
                  {a.notes ? <T variant="small" style={{ marginTop: space.xs }}>{`“${a.notes}”`}</T> : null}
                  <Row style={{ marginTop: space.md }} gap={space.sm}>
                    <Button label="Reject" variant="danger" small loading={reviewActivity.isPending} onPress={() => reviewActivity.mutate({ id: a.id, decision: 'reject' })} style={{ flex: 1 }} />
                    <SnoozeButton kind="activity" itemId={a.id} style={{ flex: 1 }} />
                    <Button label="Accept" small loading={reviewActivity.isPending} onPress={() => reviewActivity.mutate({ id: a.id, decision: 'accept' })} style={{ flex: 1 }} />
                  </Row>
                </Card>
              )) : <Card><T variant="small" center>No flagged activities.</T></Card>}
            </Section>

            <Section title={`Milestones to verify (${data.milestones.length})`}>
              {data.milestones.length ? data.milestones.map((m) => (
                <Card key={m.id} style={{ marginBottom: space.md }}>
                  <T variant="heading">{m.label}</T>
                  <T variant="tiny">{`${m.user.email} · ${getDiscipline(m.disciplineKey)?.name ?? m.disciplineKey} · ${m.kind} · ${date(m.achievedAt)} · ${m.verification.replace(/_/g, ' ')}`}</T>
                  <Row style={{ marginTop: space.md }} gap={space.sm}>
                    <Button label="Reject" variant="danger" small loading={rejectMilestone.isPending && rejectMilestone.variables === m.id} onPress={() => confirmReject(m.id, m.label)} style={{ flex: 1 }} />
                    <SnoozeButton kind="milestone" itemId={m.id} style={{ flex: 1 }} />
                    <Button label="Verify" small loading={verifyMilestone.isPending && verifyMilestone.variables === m.id} onPress={() => verifyMilestone.mutate(m.id)} style={{ flex: 1 }} />
                  </Row>
                </Card>
              )) : <Card><T variant="small" center>No milestones waiting.</T></Card>}
            </Section>

            {email ? (
              <Section title={`Unverified results (${data.unverifiedAssessments.length})`}>
                {data.unverifiedAssessments.length ? data.unverifiedAssessments.map((a) => assessmentCard(a, false)) : <Card><T variant="small" center>Nothing left to verify for this athlete.</T></Card>}
              </Section>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
