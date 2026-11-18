import { useTrainingPreferences, useUpdateTrainingPreferences } from '@/api/training';
import { Linking } from 'react-native';
import { useWellbeing } from '@/api/training';
import { Async, Button, Card, Notice, Screen, Section, Segmented, T, Toggle } from '@/components/ui';
import { errorMessage } from '@/api/client';
import { space } from '@/theme';

type Choice<V extends string> = { value: V | 'auto'; label: string }[];

/** Training preferences owned by the core loop: units today; wellbeing, sleep and pause settings join here. */
export default function TrainingPreferencesScreen() {
  const prefs = useTrainingPreferences();
  const save = useUpdateTrainingPreferences();
  const wellbeing = useWellbeing();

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

            <Section title="Wellbeing">
              <Card>
                <Toggle
                  label="Hide bodyweight views"
                  description="Hides your bodyweight history and bodyweight numbers on your own screens. Lifts are still scored fairly in the background; nothing about your weight is ever shown to others."
                  value={p.hideBodyweightViews}
                  onChange={(v) => save.mutate({ hideBodyweightViews: v })}
                />
                <T variant="tiny" style={{ marginTop: space.sm }}>
                  Ascensis suggests a rest day after long streaks or very heavy weeks, and checks in after unusually big days. These notes are private, never change your scores, and can be dismissed.
                </T>
                {wellbeing.data ? (
                  <Button label={wellbeing.data.resource.label} icon="link" variant="ghost" small onPress={() => void Linking.openURL(wellbeing.data!.resource.url)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
                ) : null}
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

