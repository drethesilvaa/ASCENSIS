import type { StrengthSet } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import type { BjjPayload, EnduranceKind, HybridBlock, HybridFormat, HybridPayload, RunEffort, RunPayload, RunRepeat, RunStep, WorkoutInput, WorkoutKind } from '@/api/coachWorkouts';
import { SetsEditor } from '@/components/game/SetsEditor';
import { payloadFrom, setsFromTemplate } from '@/components/game/TemplateBar';
import { Button, Card, Chip, DurationField, Field, IconButton, NumberField, Row, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { EFFORT_LABEL, FORMAT_LABEL, KIND_ICON, KIND_LABEL, STEP_LABEL } from './WorkoutView';

/** What the editor holds while a coach builds a workout: every kind's draft, so switching kind loses nothing. */
export interface WorkoutDraft {
  kind: WorkoutKind;
  name: string;
  note: string;
  restSec: number | null;
  sets: StrengthSet[];
  steps: Record<EnduranceKind, RunPayload>;
  hybrid: HybridPayload;
  bjj: BjjPayload;
}

export const KINDS: WorkoutKind[] = ['strength', 'run', 'ride', 'swim', 'hybrid', 'bjj'];
export const defaultName = (kind: WorkoutKind) => ({ strength: 'Strength session', run: 'Run', ride: 'Ride', swim: 'Swim', hybrid: 'Hybrid session', bjj: 'BJJ class' })[kind];

const PRESETS: Record<EnduranceKind, { label: string; name: string; payload: RunPayload }[]> = {
  run: [
    { label: 'Easy run', name: 'Easy run', payload: { steps: [{ kind: 'run', durationSec: 40 * 60, effort: 'easy' }] } },
    { label: 'Intervals', name: 'Intervals', payload: { steps: [{ kind: 'warmup', durationSec: 600, effort: 'easy' }, { kind: 'repeat', times: 6, steps: [{ kind: 'run', distanceM: 800, effort: 'interval' }, { kind: 'recovery', distanceM: 400, effort: 'easy' }] }, { kind: 'cooldown', durationSec: 600, effort: 'easy' }] } },
    { label: 'Tempo', name: 'Tempo run', payload: { steps: [{ kind: 'warmup', durationSec: 600, effort: 'easy' }, { kind: 'run', durationSec: 20 * 60, effort: 'tempo' }, { kind: 'cooldown', durationSec: 600, effort: 'easy' }] } },
    { label: 'Long run', name: 'Long run', payload: { steps: [{ kind: 'run', distanceM: 16000, effort: 'easy' }] } },
  ],
  ride: [
    { label: 'Endurance ride', name: 'Endurance ride', payload: { steps: [{ kind: 'run', durationSec: 90 * 60, effort: 'easy' }] } },
    { label: 'Sweet spot', name: 'Sweet spot', payload: { steps: [{ kind: 'warmup', durationSec: 600, effort: 'easy' }, { kind: 'repeat', times: 3, steps: [{ kind: 'run', durationSec: 600, effort: 'threshold' }, { kind: 'recovery', durationSec: 300, effort: 'easy' }] }, { kind: 'cooldown', durationSec: 600, effort: 'easy' }] } },
    { label: 'VO2 max', name: 'VO2 max', payload: { steps: [{ kind: 'warmup', durationSec: 900, effort: 'easy' }, { kind: 'repeat', times: 5, steps: [{ kind: 'run', durationSec: 180, effort: 'interval' }, { kind: 'recovery', durationSec: 180, effort: 'easy' }] }, { kind: 'cooldown', durationSec: 600, effort: 'easy' }] } },
  ],
  swim: [
    { label: 'Easy swim', name: 'Easy swim', payload: { steps: [{ kind: 'run', distanceM: 1500, effort: 'easy' }] } },
    { label: '10 × 100', name: '10 × 100', payload: { steps: [{ kind: 'warmup', distanceM: 300, effort: 'easy' }, { kind: 'repeat', times: 10, steps: [{ kind: 'run', distanceM: 100, effort: 'threshold' }, { kind: 'recovery', durationSec: 20 }] }, { kind: 'cooldown', distanceM: 200, effort: 'easy' }] } },
    { label: 'Pyramid', name: 'Pyramid', payload: { steps: [{ kind: 'warmup', distanceM: 300, effort: 'easy' }, { kind: 'run', distanceM: 100, effort: 'tempo' }, { kind: 'run', distanceM: 200, effort: 'tempo' }, { kind: 'run', distanceM: 300, effort: 'tempo' }, { kind: 'run', distanceM: 200, effort: 'tempo' }, { kind: 'run', distanceM: 100, effort: 'tempo' }, { kind: 'cooldown', distanceM: 200, effort: 'easy' }] } },
  ],
};
const HYBRID_PRESETS: { label: string; name: string; payload: HybridPayload }[] = [
  { label: 'Run + stations', name: 'Run and stations', payload: { format: 'rounds', rounds: 4, blocks: [{ kind: 'run', distanceM: 1000 }, { kind: 'station', name: 'Wall balls', reps: 20, weightKg: 6 }, { kind: 'station', name: 'Burpee broad jumps', reps: 10 }] } },
  { label: 'AMRAP 20', name: 'AMRAP 20', payload: { format: 'amrap', timeCapSec: 1200, blocks: [{ kind: 'station', name: 'Pull-ups', reps: 5 }, { kind: 'station', name: 'Push-ups', reps: 10 }, { kind: 'station', name: 'Air squats', reps: 15 }] } },
  { label: 'EMOM 12', name: 'EMOM 12', payload: { format: 'emom', timeCapSec: 720, blocks: [{ kind: 'station', name: 'Kettlebell swings', reps: 15, weightKg: 24 }, { kind: 'station', name: 'Row', calories: 12 }] } },
];

export function draftFrom(w?: WorkoutInput): WorkoutDraft {
  return {
    kind: w?.kind ?? 'strength',
    name: w?.name ?? '',
    note: w?.note ?? '',
    restSec: w?.restSec ?? 120,
    sets: w?.kind === 'strength' ? setsFromTemplate({ payload: w.payload } as never) : [],
    steps: {
      run: w?.kind === 'run' ? w.payload : PRESETS.run[0]!.payload,
      ride: w?.kind === 'ride' ? w.payload : PRESETS.ride[0]!.payload,
      swim: w?.kind === 'swim' ? w.payload : PRESETS.swim[0]!.payload,
    },
    hybrid: w?.kind === 'hybrid' ? w.payload : HYBRID_PRESETS[0]!.payload,
    bjj: w?.kind === 'bjj' ? w.payload : { focus: '', gi: 'gi', drillMin: 20, rounds: 5, roundSec: 300 },
  };
}

/** The workout to send, or a sentence saying what is missing. */
export function toWorkout(d: WorkoutDraft, dueOn: string | null = null): WorkoutInput | string {
  const common = { name: d.name.trim() || defaultName(d.kind), note: d.note.trim() || null, dueOn };
  switch (d.kind) {
    case 'strength': {
      const payload = payloadFrom(d.sets);
      return payload.exercises.length ? { kind: 'strength', ...common, restSec: d.restSec, payload } : 'Add at least one exercise with a set.';
    }
    case 'run':
    case 'ride':
    case 'swim':
      return d.steps[d.kind].steps.length ? { kind: d.kind, ...common, payload: d.steps[d.kind] } : 'Add at least one step.';
    case 'hybrid':
      return d.hybrid.blocks.length ? { kind: 'hybrid', ...common, payload: d.hybrid } : 'Add at least one block.';
    case 'bjj':
      return d.bjj.focus.trim() ? { kind: 'bjj', ...common, payload: { ...d.bjj, focus: d.bjj.focus.trim(), techniques: d.bjj.techniques?.filter(Boolean) } } : 'Say what the class focuses on.';
  }
}

/** Kind, name, the workout itself and the note. Shared by the send screen and the plan builder. */
export function WorkoutEditor({ draft, onChange }: { draft: WorkoutDraft; onChange: (d: WorkoutDraft) => void }) {
  const set = (patch: Partial<WorkoutDraft>) => onChange({ ...draft, ...patch });
  const endurance = draft.kind === 'run' || draft.kind === 'ride' || draft.kind === 'swim' ? draft.kind : null;
  return (
    <View>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.lg }} gap={space.xs}>
        {KINDS.map((k) => <Chip key={k} label={KIND_LABEL[k]} icon={KIND_ICON[k]} selected={draft.kind === k} onPress={() => set({ kind: k })} />)}
      </Row>
      <Field label="Name" value={draft.name} onChangeText={(name) => set({ name })} placeholder={defaultName(draft.kind)} maxLength={60} />

      {draft.kind === 'strength' ? (
        <>
          <SetsEditor sets={draft.sets} onChange={(sets) => set({ sets })} />
          <NumberField label="Rest between sets" unit="s" value={draft.restSec} onChange={(restSec) => set({ restSec })} decimals={false} />
        </>
      ) : null}
      {endurance ? (
        <EnduranceEditor
          sport={endurance}
          value={draft.steps[endurance]}
          onChange={(p) => set({ steps: { ...draft.steps, [endurance]: p } })}
          onPreset={(p) => set({ steps: { ...draft.steps, [endurance]: p.payload }, name: draft.name.trim() ? draft.name : p.name })}
        />
      ) : null}
      {draft.kind === 'hybrid' ? <HybridEditor value={draft.hybrid} onChange={(hybrid) => set({ hybrid })} onPreset={(p) => set({ hybrid: p.payload, name: draft.name.trim() ? draft.name : p.name })} /> : null}
      {draft.kind === 'bjj' ? <BjjEditor value={draft.bjj} onChange={(bjj) => set({ bjj })} /> : null}

      <Field label="Note for your athlete (optional)" value={draft.note} onChangeText={(note) => set({ note })} placeholder="e.g. Keep the easy parts truly easy." multiline maxLength={500} />
    </View>
  );
}

// ───────────── Run, ride, swim ─────────────

/** "4:30" → 270 seconds. */
const parseClock = (text: string): number | undefined => {
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(text.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};
const clock = (sec?: number) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '');

function EnduranceEditor({ sport, value, onChange, onPreset }: { sport: EnduranceKind; value: RunPayload; onChange: (p: RunPayload) => void; onPreset: (p: { name: string; payload: RunPayload }) => void }) {
  const set = (i: number, step: RunStep | RunRepeat | null) => onChange({ steps: step ? value.steps.map((s, k) => (k === i ? step : s)) : value.steps.filter((_, k) => k !== i) });
  const defaultStep: RunStep = sport === 'swim' ? { kind: 'run', distanceM: 100, effort: 'steady' } : sport === 'ride' ? { kind: 'run', durationSec: 600, effort: 'steady' } : { kind: 'run', distanceM: 1000, effort: 'steady' };
  return (
    <View>
      <T variant="label" style={{ marginBottom: space.sm }}>Start from</T>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.lg }} gap={space.sm}>
        {PRESETS[sport].map((p) => <Chip key={p.label} label={p.label} onPress={() => onPreset(p)} />)}
      </Row>
      {value.steps.map((s, i) =>
        s.kind === 'repeat' ? (
          <Card key={i} style={{ marginBottom: space.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}><NumberField label="Repeat" unit="×" value={s.times} onChange={(n) => set(i, { ...s, times: Math.max(2, Math.min(50, n ?? 2)) })} decimals={false} /></View>
              <IconButton name="trash" label="Remove" onPress={() => set(i, null)} />
            </Row>
            {s.steps.map((inner, j) => (
              <StepEditor key={j} sport={sport} step={inner} onChange={(next) => set(i, { ...s, steps: next ? s.steps.map((x, k) => (k === j ? next : x)) : s.steps.filter((_, k) => k !== j) })} canRemove={s.steps.length > 1} />
            ))}
            {s.steps.length < 6 ? <Button label="Add a step inside" icon="plus" variant="ghost" small onPress={() => set(i, { ...s, steps: [...s.steps, { kind: 'recovery', durationSec: 60, effort: 'easy' }] })} style={{ alignSelf: 'flex-start' }} /> : null}
          </Card>
        ) : (
          <Card key={i} style={{ marginBottom: space.md }}><StepEditor sport={sport} step={s} onChange={(next) => set(i, next)} canRemove={value.steps.length > 1} /></Card>
        ),
      )}
      <Row gap={space.sm} style={{ marginBottom: space.md }}>
        <Button label="Add a step" icon="plus" variant="secondary" small onPress={() => onChange({ steps: [...value.steps, defaultStep] })} style={{ flex: 1 }} />
        <Button label="Add a repeat" icon="refresh" variant="secondary" small onPress={() => onChange({ steps: [...value.steps, { kind: 'repeat', times: 4, steps: [{ ...defaultStep, effort: 'interval' }, { kind: 'recovery', durationSec: 90, effort: 'easy' }] }] })} style={{ flex: 1 }} />
      </Row>
    </View>
  );
}

function StepEditor({ sport, step, onChange, canRemove }: { sport: EnduranceKind; step: RunStep; onChange: (s: RunStep | null) => void; canRemove: boolean }) {
  const byTime = step.durationSec != null && step.distanceM == null;
  const paceKey = sport === 'swim' ? 'paceSecPer100m' : 'paceSecPerKm';
  const [pace, setPace] = useState(clock(sport === 'swim' ? step.paceSecPer100m : step.paceSecPerKm));
  const hasTarget = !!(step.paceSecPerKm || step.paceSecPer100m || step.powerW);
  return (
    <View style={{ paddingVertical: space.xs }}>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.sm }} gap={space.xs}>
        {(['warmup', 'run', 'recovery', 'cooldown'] as const).map((k) => <Chip key={k} label={k === 'run' ? (sport === 'ride' ? 'Ride' : sport === 'swim' ? 'Swim' : 'Run') : STEP_LABEL[k]} selected={step.kind === k} onPress={() => onChange({ ...step, kind: k })} />)}
        {canRemove ? <IconButton name="trash" label="Remove step" onPress={() => onChange(null)} /> : null}
      </Row>
      <Row style={{ marginBottom: space.sm }} gap={space.xs}>
        <Chip label="Distance" selected={!byTime} onPress={() => onChange({ ...step, distanceM: step.distanceM ?? (sport === 'swim' ? 100 : 1000), durationSec: undefined })} />
        <Chip label="Time" selected={byTime} onPress={() => onChange({ ...step, durationSec: step.durationSec ?? 600, distanceM: undefined })} />
      </Row>
      {byTime ? (
        <DurationField label="Time" seconds={step.durationSec ?? null} onChange={(s) => onChange({ ...step, durationSec: s ?? undefined })} />
      ) : sport === 'ride' ? (
        <NumberField label="Distance" unit="km" value={step.distanceM != null ? step.distanceM / 1000 : null} onChange={(km) => onChange({ ...step, distanceM: km != null ? Math.round(km * 1000) : undefined })} />
      ) : (
        <NumberField label="Distance" unit="m" value={step.distanceM ?? null} onChange={(m) => onChange({ ...step, distanceM: m ?? undefined })} decimals={false} />
      )}
      <T variant="label" style={{ marginBottom: space.sm }}>Target</T>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.sm }} gap={space.xs}>
        {(Object.keys(EFFORT_LABEL) as RunEffort[]).map((e) => <Chip key={e} label={EFFORT_LABEL[e]} selected={step.effort === e && !hasTarget} onPress={() => { setPace(''); onChange({ ...step, effort: e, paceSecPerKm: undefined, paceSecPer100m: undefined, powerW: undefined }); }} />)}
      </Row>
      {sport === 'ride' ? (
        <NumberField label="Or a power target" unit="W" value={step.powerW ?? null} onChange={(w) => onChange({ ...step, powerW: w ?? undefined, effort: w ? undefined : step.effort })} decimals={false} />
      ) : (
        <Field
          label={sport === 'swim' ? 'Or a pace (min:sec per 100 m)' : 'Or a pace (min:sec per km)'}
          value={pace}
          placeholder={sport === 'swim' ? '1:45' : '4:30'}
          keyboardType="numbers-and-punctuation"
          onChangeText={(text) => { setPace(text); const sec = parseClock(text); onChange({ ...step, [paceKey]: sec, effort: sec ? undefined : step.effort }); }}
          error={pace && !parseClock(pace) ? (sport === 'swim' ? 'Write it like 1:45' : 'Write it like 4:30') : undefined}
        />
      )}
    </View>
  );
}

// ───────────── Hybrid ─────────────

function HybridEditor({ value, onChange, onPreset }: { value: HybridPayload; onChange: (p: HybridPayload) => void; onPreset: (p: (typeof HYBRID_PRESETS)[number]) => void }) {
  return (
    <View>
      <T variant="label" style={{ marginBottom: space.sm }}>Start from</T>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.lg }} gap={space.sm}>
        {HYBRID_PRESETS.map((p) => <Chip key={p.label} label={p.label} onPress={() => onPreset(p)} />)}
      </Row>
      <T variant="label" style={{ marginBottom: space.sm }}>Format</T>
      <Row style={{ flexWrap: 'wrap', marginBottom: space.md }} gap={space.xs}>
        {(Object.keys(FORMAT_LABEL) as HybridFormat[]).map((f) => (
          <Chip key={f} label={FORMAT_LABEL[f]} selected={value.format === f} onPress={() => onChange({ ...value, format: f, rounds: f === 'rounds' ? value.rounds ?? 4 : undefined, timeCapSec: f === 'amrap' || f === 'emom' ? value.timeCapSec ?? 1200 : f === 'for_time' ? value.timeCapSec : undefined })} />
        ))}
      </Row>
      {value.format === 'rounds' ? <NumberField label="Rounds" value={value.rounds ?? null} onChange={(n) => onChange({ ...value, rounds: n ?? undefined })} decimals={false} /> : null}
      {value.format !== 'rounds' ? (
        <DurationField label={value.format === 'for_time' ? 'Time cap (optional)' : 'Time'} seconds={value.timeCapSec ?? null} onChange={(s) => onChange({ ...value, timeCapSec: s ?? undefined })} />
      ) : null}

      <BlocksEditor blocks={value.blocks} onChange={(blocks) => onChange({ ...value, blocks })} />
      <T variant="tiny" color={colors.textMuted} style={{ marginBottom: space.md }}>Your athlete logs it as a WOD, with their time and rounds.</T>
    </View>
  );
}

/** Runs and stations, in order. Also how athletes write down a WOD's prescription. */
export function BlocksEditor({ blocks, onChange, min = 1 }: { blocks: HybridBlock[]; onChange: (blocks: HybridBlock[]) => void; min?: number }) {
  const setBlock = (i: number, b: HybridBlock | null) => onChange(b ? blocks.map((x, k) => (k === i ? b : x)) : blocks.filter((_, k) => k !== i));
  return (
    <>
      {blocks.map((b, i) => (
        <Card key={i} style={{ marginBottom: space.md }}>
          <Row style={{ marginBottom: space.sm }} gap={space.xs}>
            <Chip label="Run" icon="run" selected={b.kind === 'run'} onPress={() => setBlock(i, { kind: 'run', distanceM: b.distanceM ?? 1000 })} />
            <Chip label="Station" icon="dumbbell" selected={b.kind === 'station'} onPress={() => setBlock(i, { kind: 'station', name: b.name ?? '', reps: b.reps ?? 10 })} />
            <View style={{ flex: 1 }} />
            {blocks.length > min ? <IconButton name="trash" label="Remove" onPress={() => setBlock(i, null)} /> : null}
          </Row>
          {b.kind === 'station' ? <Field label="Exercise" value={b.name ?? ''} onChangeText={(name) => setBlock(i, { ...b, name })} placeholder="e.g. Wall balls, Sled push, Row" maxLength={60} /> : null}
          <Row gap={space.sm} align="flex-start">
            {b.kind === 'station' ? <View style={{ flex: 1 }}><NumberField label="Reps" value={b.reps ?? null} onChange={(n) => setBlock(i, { ...b, reps: n ?? undefined })} decimals={false} /></View> : null}
            <View style={{ flex: 1 }}><NumberField label="Distance" unit="m" value={b.distanceM ?? null} onChange={(n) => setBlock(i, { ...b, distanceM: n ?? undefined })} decimals={false} /></View>
          </Row>
          {b.kind === 'station' ? (
            <Row gap={space.sm} align="flex-start">
              <View style={{ flex: 1 }}><NumberField label="Weight" unit="kg" value={b.weightKg ?? null} onChange={(n) => setBlock(i, { ...b, weightKg: n ?? undefined })} /></View>
              <View style={{ flex: 1 }}><NumberField label="Calories" value={b.calories ?? null} onChange={(n) => setBlock(i, { ...b, calories: n ?? undefined })} decimals={false} /></View>
            </Row>
          ) : null}
        </Card>
      ))}
      <Row gap={space.sm} style={{ marginBottom: space.md }}>
        <Button label="Add a run" icon="run" variant="secondary" small onPress={() => onChange([...blocks, { kind: 'run', distanceM: 1000 }])} style={{ flex: 1 }} />
        <Button label="Add a station" icon="dumbbell" variant="secondary" small onPress={() => onChange([...blocks, { kind: 'station', name: '', reps: 10 }])} style={{ flex: 1 }} />
      </Row>
    </>
  );
}

// ───────────── BJJ ─────────────

function BjjEditor({ value, onChange }: { value: BjjPayload; onChange: (p: BjjPayload) => void }) {
  const [techniques, setTechniques] = useState((value.techniques ?? []).join(', '));
  return (
    <View>
      <Field label="Focus" value={value.focus} onChangeText={(focus) => onChange({ ...value, focus })} placeholder="e.g. Passing half guard" maxLength={120} />
      <Field
        label="Techniques (optional)"
        value={techniques}
        onChangeText={(text) => { setTechniques(text); onChange({ ...value, techniques: text.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10) }); }}
        placeholder="Knee cut, Backstep, Underhook pass"
        hint="Separate them with commas."
      />
      <T variant="label" style={{ marginBottom: space.sm }}>Gi</T>
      <Row style={{ marginBottom: space.md }} gap={space.xs}>
        {([['gi', 'Gi'], ['nogi', 'No-gi'], ['any', 'Either']] as const).map(([v, label]) => <Chip key={v} label={label} selected={(value.gi ?? 'any') === v} onPress={() => onChange({ ...value, gi: v })} />)}
      </Row>
      <NumberField label="Drilling" unit="min" value={value.drillMin ?? null} onChange={(n) => onChange({ ...value, drillMin: n ?? undefined })} decimals={false} />
      <Row gap={space.sm} align="flex-start">
        <View style={{ flex: 1 }}><NumberField label="Rounds" value={value.rounds ?? null} onChange={(n) => onChange({ ...value, rounds: n ?? undefined })} decimals={false} /></View>
        <View style={{ flex: 1 }}><DurationField label="Round length" seconds={value.roundSec ?? null} onChange={(s) => onChange({ ...value, roundSec: s ?? undefined })} showHours={false} /></View>
      </Row>
    </View>
  );
}
