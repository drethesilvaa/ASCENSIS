import { getDiscipline, gradeLabel, maxStripesFor, marksFor } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { usePromoteAthlete } from '@/api/belts';
import { usePlayer } from '@/api/hooks';
import { PaidGate } from '@/components/billing/PaidGate';
import { Belt } from '@/components/game/Belt';
import { Button, Card, Chip, DateField, Field, Icon, Notice, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * A verified coach records a belt, stripe or degree for their athlete. It is
 * verified at once. Awarding a belt needs a black belt on record; a stripe or
 * degree must be below the coach's own grade.
 */
function PromoteScreen() {
  const { athleteId, disciplineKey, name } = useLocalSearchParams<{ athleteId: string; disciplineKey: string; name?: string }>();
  const discipline = getDiscipline(disciplineKey);
  const player = usePlayer(athleteId);
  const promote = usePromoteAthlete();
  const current = player.data?.player.belts?.find((b) => b.disciplineKey === disciplineKey);
  const [stepKey, setStepKey] = useState<string>('');
  const [stripes, setStripes] = useState(0);
  const [date, setDate] = useState(today());
  const [details, setDetails] = useState('');
  const step = stepKey || current?.stepKey || '';
  const max = discipline && step ? maxStripesFor(discipline, step) : 0;
  const marks = discipline && step ? marksFor(discipline, step) : 'stripe';
  const steps = discipline?.milestoneLadder?.steps ?? [];
  const valid = !!discipline && !!step && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today();

  if (!discipline?.milestoneLadder) {
    return <Screen title="Record a promotion" back><Notice tone="danger">This discipline has no belts.</Notice></Screen>;
  }

  if (promote.data) {
    return (
      <Screen title="Promotion recorded" back>
        <Card>
          <Icon name="check" size={32} color={colors.success} />
          <T variant="title" style={{ marginTop: space.sm }}>{promote.data.milestone.label}</T>
          <T variant="small" style={{ marginTop: space.xs }}>{`It is on ${name || 'the athlete'}’s belt journey now, verified by you. They have been notified.`}</T>
          <Button label="Done" onPress={() => router.back()} style={{ marginTop: space.lg }} />
        </Card>
      </Screen>
    );
  }

  const send = () => promote.mutate({ athleteId, disciplineKey, stepKey: step, stripes, achievedAt: `${date}T12:00:00.000Z`, details: details.trim() || undefined });

  return (
    <Screen title="Record a promotion" subtitle={`${name || 'Athlete'} · ${discipline.name}`} back footer={<Button label="Record promotion" disabled={!valid} loading={promote.isPending} onPress={send} />}>
      {promote.error ? <Notice tone="danger">{errorMessage(promote.error)}</Notice> : null}
      <Card>
        <T variant="label">Belt now</T>
        {current ? (
          <>
            <Belt disciplineKey={disciplineKey} stepKey={current.stepKey} stripes={current.stripes} width={180} style={{ marginVertical: space.sm }} />
            <T variant="bodyStrong">{current.label}</T>
          </>
        ) : <T variant="small" style={{ marginTop: space.xs }}>No belt on record yet.</T>}
      </Card>
      <Section title="New grade">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
          {steps.map((s) => <Chip key={s.key} label={s.name} selected={step === s.key} onPress={() => { setStepKey(s.key); setStripes(0); }} />)}
        </View>
        {step ? <Belt disciplineKey={disciplineKey} stepKey={step} stripes={stripes} width={220} style={{ alignSelf: 'center', marginVertical: space.md }} /> : null}
        {step && max > 0 ? (
          <>
            <T variant="label" style={{ marginBottom: space.sm }}>{marks === 'degree' ? 'Degrees' : marks === 'dan' ? 'Dan grade' : 'Stripes'}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }}>
              {Array.from({ length: max + 1 }, (_, i) => <Chip key={i} label={marks === 'dan' ? gradeLabel(discipline, step, i).replace(/^.*, /, '') : String(i)} selected={stripes === i} onPress={() => setStripes(i)} />)}
            </View>
          </>
        ) : null}
        {step ? <T variant="heading" style={{ marginBottom: space.md }}>{gradeLabel(discipline, step, stripes)}</T> : null}
        <DateField label="Date of the promotion" value={date} onChange={setDate} />
        {date > today() ? <T variant="tiny" color={colors.danger}>The date cannot be in the future.</T> : null}
        <Field label="Notes (optional)" value={details} onChangeText={setDetails} maxLength={500} multiline placeholder={trMaybe('Promoted at the end-of-term grading.')} style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />
      </Section>
      <Notice>{`Your promotion is verified at once and counts in full. To award a belt you need your own black belt on record in ${discipline.name}; a stripe or degree must be below your own grade.`}</Notice>
    </Screen>
  );
}

export default function Promote() {
  return <PaidGate feature="coach"><PromoteScreen /></PaidGate>;
}
