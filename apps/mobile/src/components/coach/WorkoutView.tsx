import { getExercise } from '@ascensis/engine';
import { View } from 'react-native';
import type { HybridBlock, HybridFormat, RunEffort, RunStep, WorkoutInput, WorkoutKind } from '@/api/coachWorkouts';
import { Card, Icon, Row, T, type IconName } from '@/components/ui';
import { formatDuration } from '@/lib/format';
import { formatDistance, formatPaceIn, formatWeight, useUnits, type UnitPrefs } from '@/lib/units';
import { colors, space } from '@/theme';

export const KIND_LABEL: Record<WorkoutKind, string> = { strength: 'Strength', run: 'Run', ride: 'Ride', swim: 'Swim', hybrid: 'Hybrid', bjj: 'BJJ' };
export const KIND_ICON: Record<WorkoutKind, IconName> = { strength: 'dumbbell', run: 'run', ride: 'bike', swim: 'swim', hybrid: 'bolt', bjj: 'crest' };
export const EFFORT_LABEL: Record<RunEffort, string> = { easy: 'Easy', steady: 'Steady', tempo: 'Tempo', threshold: 'Threshold', interval: 'Interval', sprint: 'Sprint' };
export const STEP_LABEL: Record<RunStep['kind'], string> = { warmup: 'Warm-up', run: 'Run', recovery: 'Recovery', cooldown: 'Cool-down' };
export const FORMAT_LABEL: Record<HybridFormat, string> = { for_time: 'For time', amrap: 'AMRAP', emom: 'EMOM', rounds: 'Rounds' };
const GI_LABEL = { gi: 'Gi', nogi: 'No-gi', any: 'Gi or no-gi' } as const;

const exerciseName = (key?: string) => (key ? getExercise(key)?.name ?? key : '');
const metres = (m: number, units: UnitPrefs) => (m < 1000 ? `${m} m` : formatDistance(m / 1000, units.distance));
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** "800 m", "10:00", plus "at 4:00 /km", "at 1:45 /100 m", "at 220 W" or "easy". */
export function describeStep(s: RunStep, units: UnitPrefs): string {
  const amount = s.distanceM != null ? metres(s.distanceM, units) : s.durationSec != null ? formatDuration(s.durationSec) : '';
  const target = s.paceSecPerKm ? `at ${formatPaceIn(1, s.paceSecPerKm, units.distance)}` : s.paceSecPer100m ? `at ${clock(s.paceSecPer100m)} /100 m` : s.powerW ? `at ${s.powerW} W` : s.effort ? EFFORT_LABEL[s.effort].toLowerCase() : '';
  return [amount, target].filter(Boolean).join(' ');
}

/** "20 × Wall balls · 6 kg", "1 km run". */
export function describeBlock(b: HybridBlock, units: UnitPrefs): string {
  const what = b.kind === 'run' ? 'Run' : b.name || exerciseName(b.exerciseKey);
  const amount = [
    b.reps != null ? `${b.reps} ×` : null,
    b.distanceM != null ? metres(b.distanceM, units) : null,
    b.durationSec != null ? formatDuration(b.durationSec) : null,
    b.calories != null ? `${b.calories} cal` : null,
  ].filter(Boolean).join(' ');
  const load = b.weightKg ? ` · ${formatWeight(b.weightKg, units.weight)}` : '';
  return `${amount} ${what}${load}`.trim();
}

/** "4 rounds", "AMRAP 20:00", "For time · cap 30:00". */
export function describeFormat(p: { format: HybridFormat; rounds?: number; timeCapSec?: number }): string {
  if (p.format === 'rounds') return `${p.rounds ?? 1} rounds`;
  const time = p.timeCapSec ? formatDuration(p.timeCapSec) : '';
  if (p.format === 'for_time') return time ? `For time · cap ${time}` : 'For time';
  return `${FORMAT_LABEL[p.format]} ${time}`.trim();
}

/** A workout, read only: what the coach planned. */
export function WorkoutView({ workout, compact = false }: { workout: WorkoutInput; compact?: boolean }) {
  const units = useUnits();
  const stepLabel = (k: RunStep['kind']) => (k === 'run' ? (workout.kind === 'ride' ? 'Ride' : workout.kind === 'swim' ? 'Swim' : 'Run') : STEP_LABEL[k]);
  return (
    <View>
      {workout.note && !compact ? (
        <Card style={{ marginBottom: space.md }}>
          <Row align="flex-start">
            <Icon name="ruler" size={18} color={colors.textMuted} />
            <T variant="small" color={colors.text} style={{ flex: 1 }}>{`“${workout.note}”`}</T>
          </Row>
        </Card>
      ) : null}
      <Card>
        {workout.kind === 'strength'
          ? workout.payload.exercises.map((e, i) => (
              <View key={`${e.exerciseKey}-${i}`} style={{ paddingVertical: space.xs }}>
                <T variant="bodyStrong">{exerciseName(e.exerciseKey)}</T>
                <T variant="small">
                  {e.sets.map((s) => `${s.holdSec ? formatDuration(s.holdSec) : `${s.reps}`}${s.weightKg ? ` × ${formatWeight(s.weightKg, units.weight)}` : ''}`).join(' · ')}
                </T>
              </View>
            ))
          : null}
        {workout.kind === 'strength' && workout.restSec ? <T variant="tiny" style={{ marginTop: space.xs }}>{`Rest ${formatDuration(workout.restSec)} between sets`}</T> : null}

        {workout.kind === 'run' || workout.kind === 'ride' || workout.kind === 'swim'
          ? workout.payload.steps.map((s, i) =>
              s.kind === 'repeat' ? (
                <View key={i} style={{ paddingVertical: space.xs }}>
                  <T variant="bodyStrong">{`${s.times} ×`}</T>
                  {s.steps.map((inner, j) => <T key={j} variant="small" style={{ marginLeft: space.md }}>{`${stepLabel(inner.kind)}: ${describeStep(inner, units)}`}</T>)}
                </View>
              ) : (
                <View key={i} style={{ paddingVertical: space.xs }}>
                  <T variant="bodyStrong">{stepLabel(s.kind)}</T>
                  <T variant="small">{describeStep(s, units)}</T>
                </View>
              ),
            )
          : null}

        {workout.kind === 'hybrid' ? (
          <>
            <T variant="bodyStrong" style={{ paddingVertical: space.xs }}>{describeFormat(workout.payload)}</T>
            {workout.payload.blocks.map((b, i) => (
              <Row key={i} style={{ paddingVertical: 2 }}>
                <Icon name={b.kind === 'run' ? 'run' : 'dumbbell'} size={16} color={colors.textMuted} />
                <T variant="small" color={colors.text} style={{ flex: 1 }}>{describeBlock(b, units)}</T>
              </Row>
            ))}
          </>
        ) : null}

        {workout.kind === 'bjj' ? (
          <>
            <T variant="bodyStrong" style={{ paddingVertical: space.xs }}>{workout.payload.focus}</T>
            {workout.payload.techniques?.length ? <T variant="small">{workout.payload.techniques.join(' · ')}</T> : null}
            <T variant="tiny" style={{ marginTop: space.xs }}>
              {[
                workout.payload.gi ? GI_LABEL[workout.payload.gi] : null,
                workout.payload.drillMin ? `${workout.payload.drillMin} min drilling` : null,
                workout.payload.rounds ? `${workout.payload.rounds} × ${workout.payload.roundSec ? formatDuration(workout.payload.roundSec) : ''} rounds`.replace(' ×  rounds', ' rounds') : null,
              ].filter(Boolean).join(' · ')}
            </T>
          </>
        ) : null}
      </Card>
    </View>
  );
}
