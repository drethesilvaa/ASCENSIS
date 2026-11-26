import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useEditWorkout, useLibrary, useSaveToLibrary, useSendWorkout, useWorkoutResult, type WorkoutInput } from '@/api/coachWorkouts';
import { PaidGate } from '@/components/billing/PaidGate';
import { Recipients, type RecipientChoice } from '@/components/coach/Recipients';
import { draftFrom, toWorkout, WorkoutEditor } from '@/components/coach/WorkoutEditor';
import { KIND_ICON } from '@/components/coach/WorkoutView';
import { Button, Chip, DateField, Loading, Notice, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { space } from '@/theme';

const today = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A coach builds a workout and sends it, or edits one already sent (`id`). `library` starts from a saved one. */
function WorkoutBuilder() {
  const params = useLocalSearchParams<{ athleteIds?: string; id?: string; library?: string }>();
  const existing = useWorkoutResult(params.id);
  const library = useLibrary();
  if (params.id && existing.isLoading) return <Screen title="Edit workout" back><Loading /></Screen>;
  if (params.library && library.isLoading) return <Screen title="Send a workout" back><Loading /></Screen>;
  const fromLibrary = library.data?.find((i) => i.id === params.library && i.kind === 'workout')?.data as WorkoutInput | undefined;
  const editing = params.id ? existing.data?.workout : undefined;
  return <Builder key={editing?.id ?? params.library ?? 'new'} editing={editing} start={editing ?? fromLibrary} preselected={(params.athleteIds ?? '').split(',').filter(Boolean)} />;
}

function Builder({ editing, start, preselected }: { editing?: WorkoutInput & { id: string }; start?: WorkoutInput; preselected: string[] }) {
  const send = useSendWorkout();
  const edit = useEditWorkout();
  const save = useSaveToLibrary();
  const library = useLibrary();
  const [draft, setDraft] = useState(() => draftFrom(start));
  const [dueOn, setDueOn] = useState<string | null>(editing?.dueOn ?? null);
  const [to, setTo] = useState<RecipientChoice>({ athleteIds: preselected, organisationId: null });
  const [keep, setKeep] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const saved = (library.data ?? []).filter((i) => i.kind === 'workout');

  const submit = async () => {
    setLocalError(null);
    const w = toWorkout(draft, dueOn);
    if (typeof w === 'string') return void setLocalError(w);
    try {
      if (editing) {
        await edit.mutateAsync({ id: editing.id, workout: w });
      } else {
        if (to.athleteIds.length === 0 && !to.organisationId) return void setLocalError('Choose who gets it.');
        await send.mutateAsync({ workout: w, ...to });
        if (keep) await save.mutateAsync({ kind: 'workout', name: w.name, data: { ...w, dueOn: null } });
      }
      router.back();
    } catch {
      // Shown below.
    }
  };
  const error = localError ?? [send.error, edit.error, save.error].map((e) => (e ? errorMessage(e) : null)).find(Boolean) ?? null;
  const busy = send.isPending || edit.isPending || save.isPending;

  return (
    <Screen
      title={editing ? 'Edit workout' : 'Send a workout'}
      subtitle={editing ? 'Your athlete is told it changed.' : 'Your athlete gets a notification and starts it in one tap. You see the result when they log it.'}
      back
      footer={
        <View>
          {error ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{error}</Notice></View> : null}
          <Button label={editing ? 'Save changes' : to.athleteIds.length > 1 ? `Send to ${to.athleteIds.length} athletes` : 'Send workout'} icon={editing ? 'check' : 'bolt'} loading={busy} disabled={busy} onPress={() => void submit()} />
        </View>
      }>
      {!editing && saved.length ? (
        <>
          <T variant="label" style={{ marginBottom: space.sm }}>From your library</T>
          <Row style={{ flexWrap: 'wrap', marginBottom: space.lg }} gap={space.sm}>
            {saved.slice(0, 12).map((i) => <Chip key={i.id} label={i.name} icon={KIND_ICON[(i.data as WorkoutInput).kind]} onPress={() => setDraft(draftFrom(i.data as WorkoutInput))} />)}
          </Row>
        </>
      ) : null}

      <WorkoutEditor draft={draft} onChange={setDraft} />

      <Section title="When">
        <Row style={{ flexWrap: 'wrap', marginBottom: space.md }} gap={space.sm}>
          <Chip label="Any day" selected={dueOn === null} onPress={() => setDueOn(null)} />
          <Chip label="Today" selected={dueOn === today()} onPress={() => setDueOn(today())} />
          <Chip label="Tomorrow" selected={dueOn === today(1)} onPress={() => setDueOn(today(1))} />
          <Chip label="Pick a day" selected={dueOn !== null && dueOn !== today() && dueOn !== today(1)} onPress={() => setDueOn(today(2))} />
        </Row>
        {dueOn !== null && dueOn !== today() && dueOn !== today(1) ? <DateField label="Day" value={dueOn} onChange={setDueOn} /> : null}
      </Section>

      {!editing ? (
        <>
          <Recipients value={to} onChange={setTo} />
          <Toggle label="Save to my library" description="Send it again later in two taps." value={keep} onChange={setKeep} />
        </>
      ) : null}
    </Screen>
  );
}

export default function SendWorkoutScreen() {
  return <PaidGate feature="coach"><WorkoutBuilder /></PaidGate>;
}
