import { CORE_ATTRIBUTES, MIN_APPLICABLE_CORE } from '@ascensis/engine';
import { useTrainingPreferences, useUpdateTrainingPreferences, useWellbeing } from '@/api/training';
import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { Async, Button, Card, Chip, ListItem, Notice, Screen, Section, Segmented, T, Toggle } from '@/components/ui';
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

            <Section title="Sleep">
              <Card>
                <T variant="label" style={{ marginBottom: space.sm }}>Your sleep target</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  <Chip label="Standard (7–9 h)" selected={p.sleepTargetHours === null} onPress={() => save.mutate({ sleepTargetHours: null })} />
                  {[6, 6.5, 7, 7.5, 8, 8.5, 9].map((h) => <Chip key={h} label={`${h} h`} selected={p.sleepTargetHours === h} onPress={() => save.mutate({ sleepTargetHours: h })} />)}
                </View>
                <T variant="tiny" style={{ marginTop: space.sm }}>
                  {p.sleepTargetHours ? `A full night is ${p.sleepTargetHours - 0.5}–${p.sleepTargetHours + 1.5} h for you.` : 'A full night is 7–9 h.'} For shift work, new parents or a schedule that is simply yours. Applies from today; nights already logged keep their XP. The lowest target is 6 h.
                </T>
              </Card>
            </Section>

            <Section title="Bodyweight">
              <Card>
                {!p.hideBodyweightViews ? <ListItem icon="ruler" title="Bodyweight history" detail="Weigh-ins, and scores against the weight at the time" onPress={() => router.push('/bodyweight')} /> : null}
                <Toggle
                  label="Hide bodyweight views"
                  description="Hides your bodyweight history and bodyweight numbers on your own screens. Lifts are still scored fairly in the background; nothing about your weight is ever shown to others."
                  value={p.hideBodyweightViews}
                  onChange={(v) => save.mutate({ hideBodyweightViews: v })}
                />
              </Card>
            </Section>

            <Section title="Time out">
              <Card>
                <ListItem icon="anchor" title="Pause" detail="Injury, illness, pregnancy or postpartum — hold your progress" onPress={() => router.push('/pause')} />
              </Card>
            </Section>

            <Section title="Adaptive athlete">
              <Card>
                <Toggle
                  label="I train adaptively"
                  description="Shows seated and adaptive tests first (6-minute push, arm crank, seated throw…) and adaptive sports such as wheelchair racing, handcycling and boccia."
                  value={p.adaptiveAthlete}
                  onChange={(v) => save.mutate({ adaptiveAthlete: v })}
                />
                <T variant="label" style={{ marginTop: space.md, marginBottom: space.sm }}>Attributes that do not apply to you</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  {CORE_ATTRIBUTES.map((a) => {
                    const off = p.notApplicableAttributes.includes(a.key);
                    const atLimit = !off && CORE_ATTRIBUTES.length - p.notApplicableAttributes.filter((k) => CORE_ATTRIBUTES.some((c) => c.key === k)).length <= MIN_APPLICABLE_CORE;
                    return (
                      <Chip
                        key={a.key}
                        label={off ? `${a.name} · n/a` : a.name}
                        selected={off}
                        onPress={atLimit ? undefined : () => save.mutate({ notApplicableAttributes: off ? p.notApplicableAttributes.filter((k) => k !== a.key) : [...p.notApplicableAttributes, a.key] })}
                      />
                    );
                  })}
                </View>
                <T variant="tiny" style={{ marginTop: space.sm }}>
                  Marked attributes are left out of your power, rank and evolution requirements — they neither count against you nor at a neutral default — and you are never asked to retest them. At least {MIN_APPLICABLE_CORE} stay counted. Private to you.
                </T>
              </Card>
            </Section>

            <Section title="Age grading">
              <Card>
                <Toggle
                  label="Show age-graded scores"
                  description={p.birthYear ? 'Beside each result, what it would be worth for an athlete in their prime. Your power and rank always use the raw score.' : 'Add your birth year to your profile to see age-graded scores.'}
                  value={p.ageGrading}
                  onChange={(v) => save.mutate({ ageGrading: v })}
                />
                <T variant="tiny" style={{ marginTop: space.sm }}>Factors are provisional and under review by coaches.</T>
              </Card>
            </Section>

            <Section title="Wellbeing">
              <Card>
                <T variant="tiny">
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

