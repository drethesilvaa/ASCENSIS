import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useDeleteMilestone, useMilestones, useUpdateMilestone } from '@/api/hooks';
import type { CompetitionResult, Milestone } from '@/api/types';
import { Belt } from '@/components/game/Belt';
import { MilestoneStatus } from '@/components/game/MilestoneStatus';
import { Async, Button, Card, Chip, DateField, EmptyState, Field, Icon, ListItem, Notice, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { competitionLabel, dateKey, dayToIso, formatResult, isFlagged, isVerified, kindMeta, MEDALS, RESULT_TYPES, resultComplete, validDay } from '@/lib/milestones';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

function Detail({ m }: { m: Milestone }) {
  const update = useUpdateMilestone(m.id);
  const remove = useDeleteMilestone();
  const verified = isVerified(m);
  const meta = kindMeta(m.kind);
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(dateKey(m.achievedAt));
  const [label, setLabel] = useState(m.label);
  const [event, setEvent] = useState(m.data?.event ?? m.label);
  const [result, setResult] = useState<CompetitionResult>(m.data?.result ?? { type: 'other', value: '' });
  const [federation, setFederation] = useState(m.data?.federation ?? '');
  const structured = m.kind === 'competition' && !!m.data?.result;

  // Each edit starts from what is saved now.
  const startEdit = () => {
    setDay(dateKey(m.achievedAt)); setLabel(m.label); setEvent(m.data?.event ?? m.label);
    setResult(m.data?.result ?? { type: 'other', value: '' }); setFederation(m.data?.federation ?? ''); update.reset(); setEditing(true);
  };

  const valid = validDay(day) && (m.kind === 'competition' && structured ? event.trim().length > 0 && resultComplete(result) : label.trim().length > 0);
  const save = () => {
    const body: Record<string, unknown> = { federation: federation.trim() || null };
    if (!verified) {
      body.achievedAt = dayToIso(day);
      if (m.kind === 'competition' && structured) Object.assign(body, { event: event.trim(), result, label: competitionLabel(event, result) });
      else if (m.kind !== 'belt') body.label = label.trim();
    }
    update.mutate(body, { onSuccess: () => setEditing(false) });
  };

  const confirmRemove = () =>
    dialog.alert(`Remove ${m.label}?`, `${verified ? 'Its verification is lost too. ' : ''}${m.kind === 'belt' ? 'Your belt journey and Technical Mastery are recalculated. ' : ''}Any XP it earned is taken back. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove.mutate(m.id, { onSuccess: () => router.back() }) },
    ]);

  const resultText = formatResult(m.data?.result);

  return (
    <>
      <Card>
        {m.kind === 'belt' ? <Belt disciplineKey={m.disciplineKey} stepKey={m.key} stripes={m.data?.stripes ?? 0} width={240} style={{ alignSelf: 'center', marginVertical: space.md }} /> : null}
        <Row align="flex-start">
          {m.kind !== 'belt' ? <Icon name={meta.icon} color={colors.gold} size={26} /> : null}
          <View style={{ flex: 1 }}>
            <T variant="title">{m.data?.event ?? m.label}</T>
            {resultText ? <T variant="heading" color={colors.gold}>{resultText}</T> : null}
            <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{`${m.disciplineName} · ${formatDate(m.achievedAt, false)}`}</T>
            {m.data?.result?.category ? <T variant="small" color={colors.textMuted}>{m.data.result.category}</T> : null}
            {m.data?.federation ? <T variant="small" color={colors.textMuted}>{m.data.federation}</T> : null}
            <View style={{ marginTop: space.sm, flexDirection: 'row' }}><MilestoneStatus m={m} /></View>
          </View>
        </Row>
      </Card>

      {isFlagged(m) && !verified ? (
        <Notice tone="warning" title="Held for review">{'It breaks a federation minimum, so it counts in part until a coach confirms it. If the date is wrong, edit it and it is checked again.'}</Notice>
      ) : null}
      {!verified ? (
        <Card style={{ marginTop: space.md }}>
          <T variant="heading">Get it verified</T>
          <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{m.kind === 'belt' ? 'A coach you are linked with in the app can confirm it. Verified belts count in full.' : 'A coach you are linked with can confirm your results.'}</T>
          <Button label="Coaching" icon="ruler" variant="secondary" small onPress={() => router.push('/coaching')} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
        </Card>
      ) : null}

      {editing ? (
        <Section title="Edit">
          {update.error ? <Notice tone="danger">{errorMessage(update.error)}</Notice> : null}
          {verified ? <Notice tone="info">Verified entries are locked. You can change the organiser; for anything else, ask your coach.</Notice> : null}
          {!verified && m.kind === 'competition' && structured ? (
            <>
              <Field label="Event" value={event} onChangeText={setEvent} maxLength={100} />
              <T variant="label" style={{ marginBottom: space.sm }}>Result</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
                {RESULT_TYPES.map((r) => <Chip key={r.key} label={r.label} selected={result.type === r.key} onPress={() => setResult({ type: r.key, value: r.key === 'medal' ? 'gold' : '', category: result.category })} />)}
              </View>
              {result.type === 'medal' ? (
                <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.md }}>
                  {MEDALS.map((x) => <Chip key={x.key} label={x.label} icon="trophy" color={x.color} selected={result.value === x.key} onPress={() => setResult({ ...result, value: x.key })} />)}
                </View>
              ) : result.type !== 'finished' ? (
                <Field label="Result" value={result.value ?? ''} onChangeText={(value) => setResult({ ...result, value })} maxLength={40} />
              ) : null}
              <Field label="Category (optional)" value={result.category ?? ''} onChangeText={(category) => setResult({ ...result, category })} maxLength={80} />
            </>
          ) : null}
          {!verified && m.kind !== 'belt' && !structured ? <Field label={m.kind === 'competition' ? 'Event and result' : 'Certification'} value={label} onChangeText={setLabel} maxLength={120} /> : null}
          {!verified ? <DateField label="Date" value={day} onChange={setDay} /> : null}
          {m.kind === 'belt' && !verified ? <T variant="tiny" color={colors.textFaint} style={{ marginBottom: space.md }}>To change the belt itself, remove this entry and record the right one.</T> : null}
          <Field label={m.kind === 'belt' ? 'Academy or federation (optional)' : m.kind === 'competition' ? 'Organiser (optional)' : 'Issued by (optional)'} value={federation} onChangeText={setFederation} maxLength={120} />
          <Row>
            <Button label="Cancel" variant="ghost" onPress={() => setEditing(false)} style={{ flex: 1 }} />
            <Button label="Save" onPress={save} loading={update.isPending} disabled={!valid} style={{ flex: 2 }} />
          </Row>
        </Section>
      ) : (
        <Section title="Manage">
          {update.data?.issues.length ? <Notice tone="warning">{update.data.issues.map((i) => i.message).join('\n')}</Notice> : null}
          {remove.error ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
          <ListItem icon="edit" title="Edit" detail={verified ? 'Organiser only — verified entries are locked' : 'Date, details and organiser'} onPress={startEdit} />
          {m.kind === 'belt' ? <ListItem icon="crest" title="Belt journey" detail={m.disciplineName} onPress={() => router.push({ pathname: '/belt/[discipline]', params: { discipline: m.disciplineKey } })} /> : null}
          <ListItem icon="trash" title="Remove" destructive onPress={confirmRemove} />
        </Section>
      )}
    </>
  );
}

/** One milestone: what it is, its status, how to get it verified, edit and remove. */
export default function MilestoneDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const milestones = useMilestones();
  const m = milestones.data?.items.find((x) => x.id === id);
  return (
    <Screen title={m ? kindMeta(m.kind).title : 'Milestone'} back>
      <Async query={milestones}>
        {() => (m ? <Detail m={m} /> : <EmptyState icon="crest" title="Milestone not found" body="It may have been removed." />)}
      </Async>
    </Screen>
  );
}
