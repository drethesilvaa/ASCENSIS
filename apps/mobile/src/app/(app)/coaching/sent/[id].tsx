import { setGround } from '@ascensis/engine';
import { getExercise } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useDeleteWorkout, useWorkoutResult, type RunPayload, type WorkoutResult } from '@/api/coachWorkouts';
import { PaidGate } from '@/components/billing/PaidGate';
import type { ActivityMetrics } from '@ascensis/engine';
import { useWodSummary } from '@/components/game/WodFields';
import { KIND_ICON, KIND_LABEL, WorkoutView } from '@/components/coach/WorkoutView';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, Icon, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { distanceStats } from '@/components/share/logic';
import { formatDate, formatDuration } from '@/lib/format';
import { dateLocale } from '@/lib/i18n/state';
import { formatPaceIn, formatWeight, useUnits } from '@/lib/units';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

/** The fastest target pace in a run workout, to compare the athlete's splits with. */
function targetPace(p: RunPayload): number | null {
  const paces = p.steps.flatMap((s) => (s.kind === 'repeat' ? s.steps : [s])).map((s) => s.paceSecPerKm).filter((x): x is number => !!x);
  return paces.length ? Math.min(...paces) : null;
}

/** A workout the coach sent: what was planned and, once logged, what the athlete did. */
function SentWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const result = useWorkoutResult(id);
  const remove = useDeleteWorkout();

  return (
    <Screen title="Workout" back refreshing={result.isRefetching} onRefresh={() => void result.refetch()}>
      <Async query={result}>
        {({ workout: w, activity }) => {
          const open = w.status !== 'done';
          return (
            <>
              {w.athlete ? <PlayerRow player={w.athlete} onPress={() => router.push(`/players/${w.athleteId}`)} /> : null}
              <Row style={{ marginTop: space.md, marginBottom: space.xs }} gap={space.sm}>
                <Icon name={KIND_ICON[w.kind]} size={24} color={colors.gold} />
                <T variant="title" style={{ flex: 1 }}>{w.name}</T>
              </Row>
              <Row style={{ flexWrap: 'wrap', marginBottom: space.md }} gap={space.xs}>
                <Pill label={KIND_LABEL[w.kind]} color={colors.textMuted} />
                {w.dueOn ? <Pill label={`For ${formatDate(w.dueOn, false)}`} color={colors.lume} icon="clock" /> : null}
                <Pill label={w.status === 'done' ? 'Done' : w.status === 'skipped' ? 'Skipped' : 'Not done yet'} color={w.status === 'done' ? colors.success : w.status === 'skipped' ? colors.textFaint : colors.warning} icon={w.status === 'done' ? 'check' : undefined} />
              </Row>

              {activity ? <ResultCard result={{ workout: w, activity }} /> : null}

              <Section title={activity ? 'What you planned' : 'The workout'}>
                <WorkoutView workout={w} />
              </Section>

              {open ? (
                <Row style={{ marginTop: space.md }} gap={space.sm}>
                  <Button label="Edit" icon="edit" variant="secondary" small onPress={() => router.push({ pathname: '/coaching/workout', params: { id: w.id } })} style={{ flex: 1 }} />
                  <Button label="Delete" icon="trash" variant="ghost" small loading={remove.isPending}
                    onPress={() => dialog.alert('Delete this workout?', 'It disappears from your athlete’s list.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(w.id, { onSuccess: () => router.back() }) },
                    ])} style={{ flex: 1 }} />
                </Row>
              ) : null}
              {remove.error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(remove.error)}</Notice></View> : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

function ResultCard({ result: { workout: w, activity: a } }: { result: WorkoutResult & { activity: NonNullable<WorkoutResult['activity']> } }) {
  const units = useUnits();
  const m = a.metrics ?? {};
  const wodSummary = useWodSummary();
  const wod = (m as ActivityMetrics).wod;
  const distanceKm = typeof m.distanceKm === 'number' ? m.distanceKm : null;
  const splits = Array.isArray(m.splitsSecPerKm) ? (m.splitsSecPerKm as number[]) : [];
  const rpe = typeof m.rpe === 'number' ? m.rpe : null;
  const rounds = typeof m.rounds === 'number' ? m.rounds : null;
  const target = w.kind === 'run' ? targetPace(w.payload) : null;
  const stats = [
    { label: 'Time', value: formatDuration(a.durationSec) },
    // Each sport's own distance and rate: speed for rides, per 100 for swims, per 500 m for rows.
    ...distanceStats(a.typeKey, distanceKm, a.durationSec, units, dateLocale()),
    rounds != null ? { label: 'Rounds', value: String(rounds) } : null,
    rpe != null ? { label: 'Effort', value: `${rpe}/10` } : null,
  ].filter((s): s is { label: string; value: string } => !!s);

  return (
    <Section title={`Done ${formatDate(a.startedAt, false)}`}>
      <Card>
        <Row style={{ flexWrap: 'wrap' }} gap={space.lg}>
          {stats.map((s) => (
            <View key={s.label}>
              <T variant="tiny">{s.label}</T>
              <T variant="bodyStrong">{s.value}</T>
            </View>
          ))}
        </Row>

        {wod ? <T variant="body" style={{ marginTop: space.md }}>{wodSummary(wod, rounds)}</T> : null}

        {splits.length ? (
          <View style={{ marginTop: space.md }}>
            <T variant="label">{target ? `Splits (target ${formatPaceIn(1, target, units.distance)})` : 'Splits'}</T>
            <Row style={{ flexWrap: 'wrap', marginTop: space.xs }} gap={space.xs}>
              {splits.map((s, i) => <Pill key={i} label={`${i + 1}: ${formatPaceIn(1, s, units.distance)?.split(' ')[0]}`} color={target ? (s <= target + 5 ? colors.success : colors.warning) : colors.textMuted} />)}
            </Row>
          </View>
        ) : null}

        {a.sets.length ? (
          <View style={{ marginTop: space.md }}>
            <T variant="label">Sets</T>
            {[...new Set(a.sets.map((s) => s.exerciseKey))].map((key) => (
              <View key={key} style={{ paddingVertical: space.xs }}>
                <T variant="bodyStrong">{getExercise(key)?.name ?? key}</T>
                <T variant="small">{a.sets.filter((s) => s.exerciseKey === key && !s.isWarmup).map((s) => `${s.holdSec ? formatDuration(s.holdSec) : getExercise(s.exerciseKey)?.mode === 'cardio' ? setGround(s) : s.reps}${s.weightKg ? ` × ${formatWeight(s.weightKg, units.weight)}` : ''}`).join(' · ')}</T>
              </View>
            ))}
          </View>
        ) : null}
        {a.notes ? <T variant="small" color={colors.text} style={{ marginTop: space.md }}>{`“${a.notes}”`}</T> : null}
        <T variant="tiny" style={{ marginTop: space.md }}>You see this session because it was logged from your workout. Their other sessions stay private unless they share them.</T>
      </Card>
    </Section>
  );
}

export default function SentWorkout() {
  return <PaidGate feature="coach"><SentWorkoutScreen /></PaidGate>;
}
