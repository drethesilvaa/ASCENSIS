import { useTrainingPreferences, useUpdateTrainingPreferences } from '@/api/training';
import { Async, Card, Notice, Screen, Section, Segmented, T } from '@/components/ui';
import { errorMessage } from '@/api/client';
import { space } from '@/theme';

type Choice<V extends string> = { value: V | 'auto'; label: string }[];

/** Training preferences owned by the core loop: units today; wellbeing, sleep and pause settings join here. */
export default function TrainingPreferencesScreen() {
  const prefs = useTrainingPreferences();
  const save = useUpdateTrainingPreferences();

  return (
    <Screen title="Training preferences" back>
      {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
      <Async query={prefs}>
        {(p) => (
          <>
            <Section title="Units" style={{ marginTop: 0 }}>
              <Card>
                <T variant="label" style={{ marginBottom: space.sm }}>System</T>
                <Segmented
                  options={[{ value: 'metric', label: 'Metric' }, { value: 'imperial', label: 'Imperial' }]}
                  value={p.units}
                  onChange={(units) => save.mutate({ units })}
                />
                <UnitRow<'kg' | 'lb'> label="Weights" value={p.weightUnit} options={[{ value: 'auto', label: `Auto (${p.units === 'imperial' ? 'lb' : 'kg'})` }, { value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} onChange={(v) => save.mutate({ weightUnit: v })} />
                <UnitRow<'km' | 'mi'> label="Distances" value={p.distanceUnit} options={[{ value: 'auto', label: `Auto (${p.units === 'imperial' ? 'mi' : 'km'})` }, { value: 'km', label: 'km' }, { value: 'mi', label: 'mi' }]} onChange={(v) => save.mutate({ distanceUnit: v })} />
                <UnitRow<'m' | 'yd'> label="Pool lengths" value={p.swimUnit} options={[{ value: 'auto', label: `Auto (${p.units === 'imperial' ? 'yd' : 'm'})` }, { value: 'm', label: 'metres' }, { value: 'yd', label: 'yards' }]} onChange={(v) => save.mutate({ swimUnit: v })} />
                <T variant="tiny" style={{ marginTop: space.md }}>
                  Now showing {p.resolved.weight} · {p.resolved.distance} · {p.resolved.swim}, pace per {p.resolved.distance}. Results are always stored precisely, so switching units never changes a score.
                </T>
              </Card>
            </Section>
          </>
        )}
      </Async>
    </Screen>
  );
}

function UnitRow<V extends string>({ label, value, options, onChange }: { label: string; value: V | null; options: Choice<V>; onChange: (v: V | null) => void }) {
  return (
    <>
      <T variant="label" style={{ marginTop: space.lg, marginBottom: space.sm }}>{label}</T>
      <Segmented options={options} value={value ?? 'auto'} onChange={(v) => onChange(v === 'auto' ? null : (v as V))} />
    </>
  );
}

