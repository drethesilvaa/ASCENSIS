import { getActivityType, hasMatch, type ActivityField, type BjjSession, type MatchDetails, type Meal, type StrengthSet } from '@ascensis/engine';
import { View } from 'react-native';
import { BjjEditor } from '@/components/game/BjjEditor';
import { MatchFields } from '@/components/game/MatchFields';
import { isSetFilled, SetsEditor } from '@/components/game/SetsEditor';
import { Chip, Field, NumberField, Row, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { parseDistance, parseSwim, type UnitPrefs } from '@/lib/units';
import { space } from '@/theme';

const MEAL_NAMES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const;
const WATER_STEPS = [250, 330, 500, 750];
const RECOVERY_KINDS = ['rest', 'sauna', 'massage', 'cold', 'meditation', 'nap'] as const;

export interface ActivityMetricsDraft {
  avgHeartRate?: number | null;
  maxHeartRate?: number | null;
  elevationGainM?: number | null;
  avgPowerW?: number | null;
  rounds?: number | null;
  steps?: number | null;
  sleepQuality?: number | null;
  waterMl?: number | null;
  rpe?: number | null;
  label?: string;
  sets?: StrengthSet[];
  bjj?: BjjSession;
  match?: MatchDetails;
  meals?: Meal[];
}

/** Whether a row with these fields filled in has enough to be logged (mirrors the engine's own minimal-content rules in validate.ts). */
export function metricsHaveContent(typeKey: string, metrics: ActivityMetricsDraft): boolean {
  const type = getActivityType(typeKey);
  if (!type) return false;
  if (type.fields.includes('sets')) return (metrics.sets ?? []).some(isSetFilled);
  if (typeKey === 'nutrition') return (metrics.meals ?? []).some((m) => m.name.trim()) || !!(metrics.waterMl && metrics.waterMl > 0);
  if (typeKey === 'hydration') return !!(metrics.waterMl && metrics.waterMl > 0);
  if (typeKey === 'habit') return !!metrics.label?.trim();
  return true;
}

/**
 * The same metric inputs the single-event log screen offers (distance, heart
 * rate, elevation, power, rounds, steps, sets, BJJ, label, sleep quality,
 * meals, water, effort), driven by the activity type's `fields` — for a
 * compact row in a sheet of several sessions (log the week, a brick leg).
 * Deliberately left out: splits, photo, live GPS recording, friend tagging,
 * coach workouts and the sleep bed/wake-time picker — none of those fit a
 * batch of past sessions, and the batch endpoint doesn't accept them.
 */
export function ActivityFieldsEditor({
  typeKey,
  units,
  distance,
  onDistanceChange,
  metrics,
  onMetricsChange,
}: {
  typeKey: string;
  units: UnitPrefs;
  /** In the athlete's own unit (km/mi, or m/yd for swimming); left out when the type has no distance. */
  distance?: number | null;
  onDistanceChange?: (v: number | null) => void;
  metrics: ActivityMetricsDraft;
  onMetricsChange: (patch: ActivityMetricsDraft) => void;
}) {
  const { t } = useT();
  const type = getActivityType(typeKey);
  if (!type) return null;
  const has = (f: ActivityField) => type.fields.includes(f);
  const isBjj = type.key === 'bjj';
  const isSwim = type.key === 'swimming' || type.key === 'para_swimming';
  const mealName = (name: string) => ((MEAL_NAMES as readonly string[]).includes(name) ? t(`a.form.meal.${name as (typeof MEAL_NAMES)[number]}`) : name);
  const set = (patch: ActivityMetricsDraft) => onMetricsChange({ ...metrics, ...patch });
  const meals = metrics.meals ?? [];
  const sets = metrics.sets ?? [];

  return (
    <View style={{ gap: space.md }}>
      {has('distance') && onDistanceChange ? (
        <NumberField label={t('a.form.distance')} unit={isSwim ? units.swim : units.distance} value={distance ?? null} onChange={onDistanceChange} />
      ) : null}
      {has('heartRate') ? (
        <Row gap={space.sm}>
          <View style={{ flex: 1 }}><NumberField label={t('a.form.avgHr')} unit="bpm" value={metrics.avgHeartRate ?? null} onChange={(v) => set({ avgHeartRate: v })} decimals={false} /></View>
          <View style={{ flex: 1 }}><NumberField label={t('a.form.maxHr')} unit="bpm" value={metrics.maxHeartRate ?? null} onChange={(v) => set({ maxHeartRate: v })} decimals={false} /></View>
        </Row>
      ) : null}
      {has('elevation') ? <NumberField label={t('a.form.elevation')} unit="m" value={metrics.elevationGainM ?? null} onChange={(v) => set({ elevationGainM: v })} decimals={false} /> : null}
      {has('power') ? <NumberField label={t('a.form.power20')} unit="W" value={metrics.avgPowerW ?? null} onChange={(v) => set({ avgPowerW: v })} decimals={false} hint={t('a.form.powerHint')} /> : null}
      {has('rounds') && !isBjj ? <NumberField label={t('a.form.rounds')} value={metrics.rounds ?? null} onChange={(v) => set({ rounds: v })} decimals={false} /> : null}
      {has('steps') ? <NumberField label={t('a.form.steps')} value={metrics.steps ?? null} onChange={(v) => set({ steps: v })} decimals={false} hint={t('a.form.stepsHint')} /> : null}

      {has('sets') ? <SetsEditor sets={sets} onChange={(s) => set({ sets: s })} bodyweightOnly={type.key === 'bodyweight_training'} /> : null}

      {has('label') ? (
        <View>
          <Field label={type.key === 'habit' ? t('a.form.habit') : type.key === 'recovery' ? t('a.form.whatKind') : type.key === 'other_sport' ? t('a.form.sport') : t('a.form.labelOptional')} value={metrics.label ?? ''} onChangeText={(v) => set({ label: v })} maxLength={80} />
          {type.key === 'recovery' ? (
            <Row gap={space.sm} style={{ flexWrap: 'wrap', marginTop: -space.sm }}>
              {RECOVERY_KINDS.map((k) => { const name = t(`a.form.rec.${k}`); return <Chip key={k} label={name} selected={metrics.label === name} onPress={() => set({ label: name })} />; })}
            </Row>
          ) : null}
        </View>
      ) : null}

      {isBjj ? <BjjEditor value={metrics.bjj ?? { gi: 'gi', kind: 'class', rolls: [] }} onChange={(v) => set({ bjj: v })} /> : null}
      {hasMatch(type.key) ? <MatchFields typeKey={type.key} value={metrics.match ?? {}} onChange={(v) => set({ match: v })} /> : null}

      {has('sleepQuality') ? (
        <View>
          <T variant="label" style={{ marginBottom: space.sm }}>{t('a.form.sleepQuality')}</T>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>{[1, 2, 3, 4, 5].map((q) => <Chip key={q} label={t(`a.form.q${q as 1 | 2 | 3 | 4 | 5}`)} selected={metrics.sleepQuality === q} onPress={() => set({ sleepQuality: metrics.sleepQuality === q ? null : q })} />)}</Row>
        </View>
      ) : null}

      {has('meals') ? (
        <View>
          <T variant="label" style={{ marginBottom: space.sm }}>{t('a.form.meals')}</T>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {MEAL_NAMES.map((name) => {
              const on = meals.some((x) => x.name === name);
              return <Chip key={name} label={mealName(name)} selected={on} onPress={() => set({ meals: on ? meals.filter((x) => x.name !== name) : [...meals, { name, items: [] }] })} />;
            })}
          </Row>
          {meals.map((meal, index) => (
            <View key={meal.name} style={{ marginTop: space.md }}>
              <Field
                label={t('a.form.mealItems', { meal: mealName(meal.name) })}
                value={(meal.items ?? []).map((i) => i.name).join(', ')}
                onChangeText={(text) => set({ meals: meals.map((x, i) => (i === index ? { ...x, items: text.split(',').map((s) => ({ name: s.trimStart() })).filter((it, k, all) => it.name || k === all.length - 1) } : x)) })}
                placeholder={t('a.form.mealPlaceholder')}
                style={{ marginBottom: -space.sm }}
              />
            </View>
          ))}
          <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.form.mealNote')}</T>
        </View>
      ) : null}

      {has('water') ? (
        <View>
          <T variant="label" style={{ marginBottom: space.sm }}>{type.key === 'nutrition' ? t('a.form.waterOptional') : t('a.act.water')}</T>
          <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.sm }}>
            {WATER_STEPS.map((ml) => <Chip key={ml} label={`${ml} ml`} icon="drop" selected={metrics.waterMl === ml} onPress={() => set({ waterMl: metrics.waterMl === ml && type.key === 'nutrition' ? null : ml })} />)}
          </Row>
          <NumberField label={t('a.form.amount')} unit="ml" value={metrics.waterMl ?? null} onChange={(v) => set({ waterMl: v })} decimals={false} />
        </View>
      ) : null}

      {has('rpe') ? (
        <View>
          <T variant="label" style={{ marginBottom: space.sm }}>{t('a.form.effort')}</T>
          <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <Chip key={v} label={String(v)} selected={metrics.rpe === v} onPress={() => set({ rpe: metrics.rpe === v ? null : v })} />)}
          </Row>
        </View>
      ) : null}
    </View>
  );
}

/** `distance` in the athlete's own unit → km, the shape the batch/single-event API wants. */
export function distanceDraftToKm(typeKey: string, distance: number | null, units: UnitPrefs): number | null {
  if (distance == null) return null;
  const isSwim = typeKey === 'swimming' || typeKey === 'para_swimming';
  return isSwim ? parseSwim(distance, units.swim) / 1000 : parseDistance(distance, units.distance);
}
