import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { addDays, DAY_NAMES, mondayOf, useLibrary, useSaveToLibrary, useSendPlan, type PlanInput, type WorkoutInput } from '@/api/coachWorkouts';
import { PaidGate } from '@/components/billing/PaidGate';
import { Recipients, type RecipientChoice } from '@/components/coach/Recipients';
import { draftFrom, toWorkout, WorkoutEditor, type WorkoutDraft } from '@/components/coach/WorkoutEditor';
import { KIND_ICON, KIND_LABEL } from '@/components/coach/WorkoutView';
import { Button, Card, Chip, DateField, Field, Icon, IconButton, Loading, Notice, NumberField, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

interface Item { key: string; week: number; day: number; draft: WorkoutDraft }
let seq = 0;
const newKey = () => `i${++seq}`;
const isMonday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() === 1;

/** A coach builds a plan over several weeks and sends it. `library` starts from a saved plan. */
function PlanBuilder() {
  const params = useLocalSearchParams<{ athleteIds?: string; library?: string }>();
  const library = useLibrary();
  if (params.library && library.isLoading) return <Screen title="Send a plan" back><Loading /></Screen>;
  const start = library.data?.find((i) => i.id === params.library && i.kind === 'plan')?.data as PlanInput | undefined;
  return <Builder key={params.library ?? 'new'} start={start} preselected={(params.athleteIds ?? '').split(',').filter(Boolean)} />;
}

const itemsFrom = (plan?: PlanInput): Item[] => (plan?.items ?? []).map((i) => ({ key: newKey(), week: i.week, day: i.day, draft: draftFrom(i.workout) }));

function Builder({ start, preselected }: { start?: PlanInput; preselected: string[] }) {
  const send = useSendPlan();
  const save = useSaveToLibrary();
  const library = useLibrary();
  const [name, setName] = useState(start?.name ?? '');
  const [note, setNote] = useState(start?.note ?? '');
  const [weeks, setWeeks] = useState(start?.weeks ?? 4);
  const [startsOn, setStartsOn] = useState(mondayOf(1));
  const [items, setItems] = useState<Item[]>(() => itemsFrom(start));
  const [week, setWeek] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [to, setTo] = useState<RecipientChoice>({ athleteIds: preselected, organisationId: null });
  const [keep, setKeep] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const savedPlans = (library.data ?? []).filter((i) => i.kind === 'plan');
  const savedWorkouts = (library.data ?? []).filter((i) => i.kind === 'workout');

  const setDraft = (key: string, draft: WorkoutDraft) => setItems(items.map((i) => (i.key === key ? { ...i, draft } : i)));
  const add = (day: number, from?: WorkoutInput) => {
    const last = items.find((i) => i.key === open)?.draft.kind;
    const item = { key: newKey(), week, day, draft: from ? draftFrom(from) : { ...draftFrom(), kind: last ?? 'run' } };
    setItems([...items, item]);
    setOpen(item.key);
  };
  const copyWeek = () => {
    const these = items.filter((i) => i.week === week);
    const copies = Array.from({ length: weeks }, (_, w) => w + 1).filter((w) => w !== week).flatMap((w) => these.map((i) => ({ ...i, key: newKey(), week: w })));
    setItems([...these, ...copies]);
  };

  const plan = (): PlanInput | null => {
    const out: PlanInput['items'] = [];
    for (const i of items.filter((x) => x.week <= weeks).sort((a, b) => a.week - b.week || a.day - b.day)) {
      const w = toWorkout(i.draft);
      if (typeof w === 'string') { setOpen(i.key); setWeek(i.week); setLocalError(`Week ${i.week}, ${DAY_NAMES[i.day]}: ${w}`); return null; }
      out.push({ week: i.week, day: i.day, workout: w });
    }
    if (!out.length) { setLocalError('Add at least one workout.'); return null; }
    return { name: name.trim() || 'Training plan', note: note.trim() || null, weeks, items: out };
  };

  const submit = async () => {
    setLocalError(null);
    const p = plan();
    if (!p) return;
    const anyone = to.athleteIds.length > 0 || !!to.organisationId;
    if (!anyone && !keep) return void setLocalError('Choose who gets it, or save it to your library.');
    if (!isMonday(startsOn)) return void setLocalError('A plan starts on a Monday.');
    try {
      if (anyone) await send.mutateAsync({ plan: p, startsOn, ...to });
      if (keep) await save.mutateAsync({ kind: 'plan', name: p.name, data: p });
      router.back();
    } catch {
      // Shown below.
    }
  };
  const error = localError ?? [send.error, save.error].map((e) => (e ? errorMessage(e) : null)).find(Boolean) ?? null;
  const busy = send.isPending || save.isPending;
  const sendsToSomeone = to.athleteIds.length > 0 || !!to.organisationId;
  const weekStart = addDays(startsOn, (week - 1) * 7);

  return (
    <Screen
      title="Send a plan"
      subtitle="Workouts on their days, week by week. Your athletes see each day’s workout and get a reminder that morning."
      back
      footer={
        <View>
          {error ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{error}</Notice></View> : null}
          <Button label={sendsToSomeone ? 'Send plan' : 'Save to library'} icon={sendsToSomeone ? 'bolt' : 'book'} loading={busy} disabled={busy} onPress={() => void submit()} />
        </View>
      }>
      {savedPlans.length ? (
        <>
          <T variant="label" style={{ marginBottom: space.sm }}>From your library</T>
          <Row style={{ flexWrap: 'wrap', marginBottom: space.lg }} gap={space.sm}>
            {savedPlans.slice(0, 10).map((i) => (
              <Chip key={i.id} label={i.name} icon="book" onPress={() => { const p = i.data as PlanInput; setName(p.name); setNote(p.note ?? ''); setWeeks(p.weeks); setItems(itemsFrom(p)); setWeek(1); setOpen(null); }} />
            ))}
          </Row>
        </>
      ) : null}

      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. 5K base block" maxLength={60} />
      <Field label="Note for your athletes (optional)" value={note} onChangeText={setNote} placeholder="What this block is for" multiline maxLength={500} />
      <NumberField label="Weeks" value={weeks} onChange={(n) => { const w = Math.max(1, Math.min(16, n ?? 1)); setWeeks(w); if (week > w) setWeek(w); }} decimals={false} />

      <T variant="label" style={{ marginBottom: space.sm }}>Starts</T>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.md }} gap={space.sm}>
        <Chip label="This week" selected={startsOn === mondayOf(0)} onPress={() => setStartsOn(mondayOf(0))} />
        <Chip label="Next week" selected={startsOn === mondayOf(1)} onPress={() => setStartsOn(mondayOf(1))} />
        <Chip label="In 2 weeks" selected={startsOn === mondayOf(2)} onPress={() => setStartsOn(mondayOf(2))} />
      </Row>
      <DateField label="Monday of week 1" value={startsOn} onChange={setStartsOn} />
      {!isMonday(startsOn) ? <Notice tone="warning">Pick a Monday.</Notice> : null}

      <Section title="Weeks">
        <Row style={{ flexWrap: 'wrap', marginBottom: space.md }} gap={space.xs}>
          {Array.from({ length: weeks }, (_, i) => i + 1).map((w) => {
            const n = items.filter((i) => i.week === w).length;
            return <Chip key={w} label={n ? `W${w} · ${n}` : `W${w}`} selected={week === w} onPress={() => { setWeek(w); setOpen(null); }} />;
          })}
        </Row>
        <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
          <T variant="bodyStrong">{`Week ${week} · from ${formatDate(weekStart, false)}`}</T>
          {weeks > 1 && items.some((i) => i.week === week) ? <Button label="Copy to all weeks" icon="copy" variant="ghost" small onPress={copyWeek} /> : null}
        </Row>

        {DAY_NAMES.map((dayName, day) => {
          const dayItems = items.filter((i) => i.week === week && i.day === day);
          return (
            <Card key={day} style={{ marginBottom: space.sm, paddingVertical: space.sm }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View>
                  <T variant="bodyStrong">{dayName}</T>
                  <T variant="tiny">{formatDate(addDays(weekStart, day), false)}</T>
                </View>
                <IconButton name="plus" label={`Add a workout on ${dayName}`} onPress={() => add(day)} />
              </Row>
              {dayItems.length === 0 ? <T variant="tiny" color={colors.textFaint}>Rest</T> : null}
              {dayItems.map((i) => (
                <View key={i.key} style={{ marginTop: space.sm }}>
                  <Row>
                    <Icon name={KIND_ICON[i.draft.kind]} size={18} color={colors.gold} />
                    <T variant="small" color={colors.text} style={{ flex: 1 }} onPress={() => setOpen(open === i.key ? null : i.key)}>{i.draft.name.trim() || KIND_LABEL[i.draft.kind]}</T>
                    <IconButton name={open === i.key ? 'chevronDown' : 'edit'} label="Edit" onPress={() => setOpen(open === i.key ? null : i.key)} />
                    <IconButton name="trash" label="Remove" onPress={() => { setItems(items.filter((x) => x.key !== i.key)); if (open === i.key) setOpen(null); }} />
                  </Row>
                  {open === i.key ? (
                    <View style={{ marginTop: space.sm }}>
                      {savedWorkouts.length ? (
                        <Row style={{ flexWrap: 'wrap', marginBottom: space.md }} gap={space.xs}>
                          {savedWorkouts.slice(0, 8).map((s) => <Chip key={s.id} label={s.name} icon="book" onPress={() => setDraft(i.key, draftFrom(s.data as WorkoutInput))} />)}
                        </Row>
                      ) : null}
                      <WorkoutEditor draft={i.draft} onChange={(d) => setDraft(i.key, d)} />
                      <Button label="Done" icon="check" variant="secondary" small onPress={() => setOpen(null)} style={{ alignSelf: 'flex-start' }} />
                    </View>
                  ) : null}
                </View>
              ))}
            </Card>
          );
        })}
      </Section>

      <Recipients value={to} onChange={setTo} />
      <Toggle label="Save to my library" description="Reuse this plan for other athletes later." value={keep} onChange={setKeep} />
    </Screen>
  );
}

export default function SendPlanScreen() {
  return <PaidGate feature="coach"><PlanBuilder /></PaidGate>;
}
