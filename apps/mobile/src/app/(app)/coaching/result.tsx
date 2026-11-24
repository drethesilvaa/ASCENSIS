import { getDiscipline } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { useSubmitCompetitionResult } from '@/api/community';
import { Button, Card, DateField, Field, Icon, Notice, NumberField, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { PaidGate } from '@/components/billing/PaidGate';
import { trMaybe } from '@/lib/i18n';

const today = () => new Date().toISOString().slice(0, 10);

/** A verified coach records a competition result for an athlete. Staff confirm it before it counts as verified. */
function CompetitionResultScreen() {
  const { athleteId, disciplineKey, name } = useLocalSearchParams<{ athleteId: string; disciplineKey: string; name?: string }>();
  const submit = useSubmitCompetitionResult();
  const [eventName, setEventName] = useState('');
  const [label, setLabel] = useState('');
  const [date, setDate] = useState(today());
  const [placing, setPlacing] = useState<number | null>(null);
  const [federation, setFederation] = useState('');
  const [details, setDetails] = useState('');

  const valid = eventName.trim().length > 0 && label.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today();
  const send = () =>
    submit.mutate({
      athleteId,
      disciplineKey,
      key: label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 60) || 'competition',
      label: label.trim(),
      // Noon UTC keeps the chosen day the same in every timezone.
      achievedAt: `${date}T12:00:00.000Z`,
      eventName: eventName.trim(),
      placing: placing ?? undefined,
      federation: federation.trim() || undefined,
      details: details.trim() || undefined,
    });

  if (submit.data) {
    return (
      <Screen title="Result recorded" back>
        <Card>
          <Icon name="check" size={32} color={colors.success} />
          <T variant="title" style={{ marginTop: space.sm }}>Sent for verification</T>
          <T variant="small" style={{ marginTop: space.xs }}>{`It appears in ${name || 'the athlete'}’s milestones now. It counts as verified once Ascensis staff confirm it.`}</T>
          <Button label="Done" onPress={() => router.back()} style={{ marginTop: space.lg }} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      title="Record a result"
      subtitle={`${name || 'Athlete'} · ${getDiscipline(disciplineKey)?.name ?? disciplineKey}`}
      back
      footer={<Button label="Submit result" disabled={!valid} loading={submit.isPending} onPress={send} />}>
      {submit.error ? <Notice tone="danger">{errorMessage(submit.error)}</Notice> : null}
      <Section title="Competition" style={{ marginTop: 0 }}>
        <Field label="Event name" value={eventName} onChangeText={setEventName} maxLength={160} placeholder={trMaybe('Porto Half Marathon 2026')} />
        <Field label="Result" value={label} onChangeText={setLabel} maxLength={120} placeholder={trMaybe('1:24:10, or Gold, under 73 kg')} />
        <DateField label="Date" value={date} onChange={setDate} />
        {date > today() ? <T variant="tiny" color={colors.danger}>The date cannot be in the future.</T> : null}
        <NumberField label="Placing (optional)" value={placing} onChange={setPlacing} decimals={false} placeholder={trMaybe('3')} />
      </Section>
      <Section title="More detail (optional)">
        <Field label="Federation or organiser" value={federation} onChangeText={setFederation} maxLength={120} placeholder={trMaybe('Federação Portuguesa de Atletismo')} />
        <Field label="Notes" value={details} onChangeText={setDetails} maxLength={500} multiline placeholder={trMaybe('Official chip time. Results page: …')} style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />
      </Section>
      <Notice>Only record results you saw or that are published officially. Staff check every result before it counts as verified.</Notice>
    </Screen>
  );
}

export default function CompetitionResult() {
  return <PaidGate feature="coach"><CompetitionResultScreen /></PaidGate>;
}
