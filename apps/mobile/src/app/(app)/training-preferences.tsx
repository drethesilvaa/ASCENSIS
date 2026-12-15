import { CORE_ATTRIBUTES, MAX_HYDRATION_TARGET_ML, MIN_APPLICABLE_CORE, MIN_HYDRATION_TARGET_ML } from '@ascensis/engine';
import { useTrainingPreferences, useUpdateTrainingPreferences, useWellbeing } from '@/api/training';
import { useCycleSettings, useUpdateCycleSettings } from '@/api/cycle';
import { confirmTurnOff, cycleOffered } from '@/components/cycle/CycleCards';
import { useMe } from '@/api/hooks';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Async, Button, Card, Chip, ListItem, Notice, NumberField, Screen, Section, Segmented, T, Toggle } from '@/components/ui';
import { errorMessage } from '@/api/client';
import { useT } from '@/lib/i18n';
import { saved } from '@/lib/cycleHaptics';
import { space } from '@/theme';

const WATER_TARGETS = [1500, 2000, 2500, 3000, 3500, 4000];

type Choice<V extends string> = { value: V | 'auto'; label: string }[];

/** Training preferences owned by the core loop: units today; wellbeing, sleep and pause settings join here. */
export default function TrainingPreferencesScreen() {
  const prefs = useTrainingPreferences();
  const save = useUpdateTrainingPreferences();
  const wellbeing = useWellbeing();
  const cycle = useCycleSettings();
  const updateCycle = useUpdateCycleSettings();
  const sex = useMe().data?.profile.sex;
  // Hidden for a male profile, unless it was already turned on: then it stays so it can be turned off or deleted.
  const showCycle = cycleOffered(sex) || !!cycle.data?.enabled;
  const { t } = useT();
  const [customWater, setCustomWater] = useState(false);
  const [customMl, setCustomMl] = useState<number | null>(null);
  // Only a real change is saved and felt: picking the value already in force does nothing.
  const setWaterTarget = (current: number | null, next: number | null) => {
    if (current === next) return;
    void saved();
    save.mutate({ hydrationTargetMl: next });
  };

  return (
    <Screen title={t('a.prefs.title')} back>
      {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
      <Async query={prefs}>
        {(p) => (
          <>
            <Section title={t('a.prefs.units')} style={{ marginTop: 0 }}>
              <Card>
                <T variant="label" style={{ marginBottom: space.sm }}>{t('a.prefs.system')}</T>
                <Segmented
                  options={[{ value: 'metric', label: t('a.prefs.metric') }, { value: 'imperial', label: t('a.prefs.imperial') }]}
                  value={p.units}
                  onChange={(units) => save.mutate({ units })}
                />
                <UnitRow<'kg' | 'lb'> label={t('a.prefs.weights')} value={p.weightUnit} options={[{ value: 'auto', label: t('a.prefs.auto', { unit: p.units === 'imperial' ? 'lb' : 'kg' }) }, { value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} onChange={(v) => save.mutate({ weightUnit: v })} />
                <UnitRow<'km' | 'mi'> label={t('a.prefs.distances')} value={p.distanceUnit} options={[{ value: 'auto', label: t('a.prefs.auto', { unit: p.units === 'imperial' ? 'mi' : 'km' }) }, { value: 'km', label: 'km' }, { value: 'mi', label: 'mi' }]} onChange={(v) => save.mutate({ distanceUnit: v })} />
                <UnitRow<'m' | 'yd'> label={t('a.prefs.poolLengths')} value={p.swimUnit} options={[{ value: 'auto', label: t('a.prefs.auto', { unit: p.units === 'imperial' ? 'yd' : 'm' }) }, { value: 'm', label: t('a.prefs.metres') }, { value: 'yd', label: t('a.prefs.yards') }]} onChange={(v) => save.mutate({ swimUnit: v })} />
                <T variant="tiny" style={{ marginTop: space.md }}>
                  {t('a.prefs.unitsNow', { weight: p.resolved.weight, distance: p.resolved.distance, swim: p.resolved.swim })}
                </T>
              </Card>
            </Section>

            <Section title={t('a.prefs.sleep')}>
              <Card>
                <T variant="label" style={{ marginBottom: space.sm }}>{t('a.prefs.sleepTarget')}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  <Chip label={t('a.prefs.sleepStandard')} selected={p.sleepTargetHours === null} onPress={() => save.mutate({ sleepTargetHours: null })} />
                  {[6, 6.5, 7, 7.5, 8, 8.5, 9].map((h) => <Chip key={h} label={`${h} h`} selected={p.sleepTargetHours === h} onPress={() => save.mutate({ sleepTargetHours: h })} />)}
                </View>
                <T variant="tiny" style={{ marginTop: space.sm }}>
                  {p.sleepTargetHours ? t('a.prefs.sleepBand', { low: p.sleepTargetHours - 0.5, high: p.sleepTargetHours + 1.5 }) : t('a.prefs.sleepBandStandard')} {t('a.prefs.sleepNote')}
                </T>
              </Card>
            </Section>

            <Section title={t('a.prefs.water')}>
              <Card>
                <T variant="label" style={{ marginBottom: space.sm }}>{t('a.prefs.waterTarget')}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  <Chip label={t('a.prefs.waterAuto')} selected={!customWater && p.hydrationTargetMl === null} onPress={() => { setCustomWater(false); setWaterTarget(p.hydrationTargetMl, null); }} />
                  {WATER_TARGETS.map((ml) => <Chip key={ml} label={`${ml / 1000} L`} selected={!customWater && p.hydrationTargetMl === ml} onPress={() => { setCustomWater(false); setWaterTarget(p.hydrationTargetMl, ml); }} />)}
                  <Chip label={t('a.prefs.waterCustom')} selected={customWater || (p.hydrationTargetMl !== null && !WATER_TARGETS.includes(p.hydrationTargetMl))} onPress={() => { setCustomWater(true); setCustomMl(p.hydrationTargetMl ?? p.hydrationTargetResolvedMl); }} />
                </View>
                {customWater || (p.hydrationTargetMl !== null && !WATER_TARGETS.includes(p.hydrationTargetMl)) ? (
                  <View style={{ marginTop: space.sm }}>
                    <NumberField label={t('a.prefs.waterCustomLabel')} unit="ml" value={customMl ?? p.hydrationTargetMl} onChange={setCustomMl} decimals={false} hint={t('a.prefs.waterCustomHint', { min: MIN_HYDRATION_TARGET_ML, max: MAX_HYDRATION_TARGET_ML })} />
                    <Button
                      label={t('a.prefs.waterCustomSave')}
                      small
                      variant="ghost"
                      style={{ alignSelf: 'flex-start', marginTop: space.sm }}
                      disabled={customMl === null || customMl < MIN_HYDRATION_TARGET_ML || customMl > MAX_HYDRATION_TARGET_ML || customMl === p.hydrationTargetMl}
                      onPress={() => { setCustomWater(false); setWaterTarget(p.hydrationTargetMl, Math.round(customMl!)); }}
                    />
                  </View>
                ) : null}
                <T variant="tiny" style={{ marginTop: space.sm }}>
                  {p.hydrationTargetResolvedMl ? t('a.prefs.waterNow', { ml: p.hydrationTargetResolvedMl }) : t('a.prefs.waterHidden')} {t('a.prefs.waterNote')}
                </T>
              </Card>
            </Section>

            <Section title={t('a.prefs.bodyweight')}>
              <Card>
                {!p.hideBodyweightViews ? <ListItem icon="ruler" title={t('a.prefs.bodyweightHistory')} detail={t('a.prefs.bodyweightHistoryDetail')} onPress={() => router.push('/bodyweight')} /> : null}
                <Toggle
                  label={t('a.prefs.hideBodyweight')}
                  description={t('a.prefs.hideBodyweightDetail')}
                  value={p.hideBodyweightViews}
                  onChange={(v) => save.mutate({ hideBodyweightViews: v })}
                />
              </Card>
            </Section>

            {showCycle ? <Section title={t('c.prefs.section')}>
              <Card>
                {updateCycle.error ? <Notice tone="danger">{errorMessage(updateCycle.error)}</Notice> : null}
                <Toggle
                  label={t('c.prefs.toggle')}
                  description={t('c.prefs.detail')}
                  value={cycle.data?.enabled ?? false}
                  // On: the consent screen first. Off: keep the history or delete everything.
                  onChange={(on) => (on ? router.push('/cycle/consent') : confirmTurnOff(t, (change, after) => updateCycle.mutate(change, { onSuccess: after })))}
                />
                {cycle.data?.enabled ? <ListItem icon="leaf" title={t('c.prefs.open')} detail={t('c.prefs.openDetail')} onPress={() => router.push('/cycle')} /> : null}
              </Card>
            </Section> : null}

            <Section title={t('a.prefs.timeOut')}>
              <Card>
                <ListItem icon="anchor" title={t('a.prefs.pause')} detail={t('a.prefs.pauseDetail')} onPress={() => router.push('/pause')} />
              </Card>
            </Section>

            <Section title={t('a.prefs.adaptive')}>
              <Card>
                <Toggle
                  label={t('a.prefs.adaptiveToggle')}
                  description={t('a.prefs.adaptiveDetail')}
                  value={p.adaptiveAthlete}
                  onChange={(v) => save.mutate({ adaptiveAthlete: v })}
                />
                <T variant="label" style={{ marginTop: space.md, marginBottom: space.sm }}>{t('a.prefs.notApplicable')}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  {CORE_ATTRIBUTES.map((a) => {
                    const off = p.notApplicableAttributes.includes(a.key);
                    const atLimit = !off && CORE_ATTRIBUTES.length - p.notApplicableAttributes.filter((k) => CORE_ATTRIBUTES.some((c) => c.key === k)).length <= MIN_APPLICABLE_CORE;
                    return (
                      <Chip
                        key={a.key}
                        label={off ? t('a.prefs.notApplicableChip', { name: a.name }) : a.name}
                        selected={off}
                        onPress={atLimit ? undefined : () => save.mutate({ notApplicableAttributes: off ? p.notApplicableAttributes.filter((k) => k !== a.key) : [...p.notApplicableAttributes, a.key] })}
                      />
                    );
                  })}
                </View>
                <T variant="tiny" style={{ marginTop: space.sm }}>
                  {t('a.prefs.notApplicableNote', { min: MIN_APPLICABLE_CORE })}
                </T>
              </Card>
            </Section>

            <Section title={t('a.prefs.ageGrading')}>
              <Card>
                <Toggle
                  label={t('a.prefs.ageGradingToggle')}
                  description={p.birthYear ? t('a.prefs.ageGradingDetail') : t('a.prefs.ageGradingNeedsBirthYear')}
                  value={p.ageGrading}
                  onChange={(v) => save.mutate({ ageGrading: v })}
                />
                <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.prefs.ageGradingNote')}</T>
              </Card>
            </Section>

            <Section title={t('a.prefs.wellbeing')}>
              <Card>
                <T variant="tiny">
                  {t('a.prefs.wellbeingNote')}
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

