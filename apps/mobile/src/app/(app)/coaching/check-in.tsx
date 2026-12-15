import { useState } from 'react';
import { router } from 'expo-router';
import { errorMessage } from '@/api/client';
import { useMyCheckIns, useSaveCheckIn, type CoachCheckIn } from '@/api/community';
import { Async, Button, Card, EmptyState, Field, Notice, NumberField, Screen, Section, Segmented, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

const scaleOptions = [1, 2, 3, 4, 5].map((value) => ({ value: String(value), label: String(value) }));

/** The athlete's weekly check-in. Saving again in the same week updates it. */
export default function CheckIn() {
  const history = useMyCheckIns();
  return (
    <Screen title="Weekly check-in" subtitle="Takes under a minute. Your coaches see your answers." back refreshing={history.isRefetching} onRefresh={() => void history.refetch()}>
      <Async query={history}>
        {(data) => data.hasCoach
          ? <Form key={data.currentWeek} weekStart={data.currentWeek} current={data.current} items={data.items} />
          : <EmptyState icon="heart" title="No coach yet" body="Check-ins open once you have a verified coach." />}
      </Async>
    </Screen>
  );
}

/** Mounted once the saved answers are here, so editing starts from them. */
function Form({ weekStart, current, items }: { weekStart: string; current: CoachCheckIn | null; items: CoachCheckIn[] }) {
  const save = useSaveCheckIn(weekStart);
  const [energy, setEnergy] = useState(current?.energy ?? 3);
  const [sleep, setSleep] = useState(current?.sleep ?? 3);
  const [soreness, setSoreness] = useState(current?.soreness ?? 1);
  const [stress, setStress] = useState(current?.stress ?? 3);
  const [adherence, setAdherence] = useState(current?.adherence ?? 3);
  const [weight, setWeight] = useState<number | null>(current?.bodyweightKg ?? null);
  const [win, setWin] = useState(current?.win ?? '');
  const [struggle, setStruggle] = useState(current?.struggle ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const replies = items.filter((item) => item.comments?.length);
  const submit = () => save.mutate(
    { energy, sleep, soreness, stress, adherence, bodyweightKg: weight, win: win || null, struggle: struggle || null, note: note || null },
    { onSuccess: () => dialog.alert('Check-in saved', 'Your coaches can see it now.', [{ text: 'Done', onPress: () => router.back() }]) },
  );

  return (
    <>
      {replies.length > 0 ? (
        <Section title="Replies from your coach" style={{ marginTop: 0 }}>
          {replies.slice(0, 3).map((item) => (
            <Card key={item.id} style={{ marginBottom: space.sm }}>
              <T variant="tiny">{`Week of ${formatDate(item.weekStart, false)}`}</T>
              {item.comments?.map((comment) => <T key={comment.id} variant="small" style={{ marginTop: space.xs }}>{comment.body}</T>)}
            </Card>
          ))}
        </Section>
      ) : null}
      <Section title="How are you?">
        <Rating label="Energy" value={energy} onChange={setEnergy} low="Very low" high="Excellent" />
        <Rating label="Sleep" value={sleep} onChange={setSleep} low="Poor" high="Very good" />
        <Rating label="Muscle soreness" value={soreness} onChange={setSoreness} low="None" high="Very sore" />
        <Rating label="Stress" value={stress} onChange={setStress} low="Calm" high="Very stressed" />
        <Rating label="Followed the plan" value={adherence} onChange={setAdherence} low="Barely" high="Fully" />
      </Section>
      <Section title="Optional details">
        <NumberField label="Weight" unit="kg" value={weight} onChange={setWeight} hint="Only shared with your coaches." />
        <Field label="A win this week" value={win} onChangeText={setWin} maxLength={280} multiline />
        <Field label="What was hardest?" value={struggle} onChangeText={setStruggle} maxLength={280} multiline />
        <Field label="Anything else" value={note} onChangeText={setNote} maxLength={1000} multiline />
      </Section>
      {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
      <Button label="Save check-in" loading={save.isPending} onPress={submit} />
    </>
  );
}

function Rating({ label, value, onChange, low, high }: { label: string; value: number; onChange: (value: number) => void; low: string; high: string }) {
  return (
    <Section title={label} style={{ marginTop: 0, marginBottom: space.md }}>
      <Segmented<string> value={String(value)} onChange={(next) => onChange(Number(next))} options={scaleOptions} />
      <T variant="tiny" color={colors.textMuted} style={{ marginTop: 2 }}>{`1 = ${tr(low)}, 5 = ${tr(high)}`}</T>
    </Section>
  );
}
