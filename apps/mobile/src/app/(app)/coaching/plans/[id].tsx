import { router, useLocalSearchParams } from 'expo-router';
import { errorMessage } from '@/api/client';
import { addDays, useDeletePlan, useSaveToLibrary, useSentPlan, type CoachWorkout, type PlanInput } from '@/api/coachWorkouts';
import { PaidGate } from '@/components/billing/PaidGate';
import { PlanWeeks } from '@/components/coach/PlanWeeks';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, Notice, Row, Screen, T } from '@/components/ui';
import { localToday } from '@/lib/challenges';
import { formatDate } from '@/lib/format';
import { space } from '@/theme';
import { dialog } from '@/lib/dialog';

const asInput = (w: CoachWorkout) => ({ kind: w.kind, name: w.name, payload: w.payload, note: w.note, restSec: w.restSec }) as PlanInput['items'][number]['workout'];

/** One athlete's copy of a plan: where they are, and each workout's result. */
function SentPlan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const plan = useSentPlan(id);
  const remove = useDeletePlan();
  const save = useSaveToLibrary();
  const today = localToday();
  return (
    <Screen title={plan.data?.name ?? 'Plan'} back>
      <Async query={plan}>
        {(p) => (
          <>
            {p.athlete ? <PlayerRow player={p.athlete} onPress={() => router.push(`/players/${p.athleteId}`)} /> : null}
            <Card style={{ marginTop: space.md }}>
              <T variant="bodyStrong">{`${p.counts.done} of ${p.counts.total} done${p.counts.skipped ? ` · ${p.counts.skipped} skipped` : ''}`}</T>
              <T variant="tiny">{`${p.weeks} weeks · ${formatDate(p.startsOn, false)} to ${formatDate(addDays(p.startsOn, p.weeks * 7 - 1), false)}${p.organisation ? ` · ${p.organisation.name}` : ''}`}</T>
              {p.note ? <T variant="small" style={{ marginTop: space.sm }}>{`“${p.note}”`}</T> : null}
            </Card>
            <PlanWeeks startsOn={p.startsOn} weeks={p.weeks} workouts={p.workouts ?? []} today={today} href={(w) => `/coaching/sent/${w}`} />
            {save.isSuccess ? <Notice tone="success">Saved to your library.</Notice> : null}
            {remove.error ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
            <Row gap={space.sm} style={{ marginTop: space.lg }}>
              <Button
                label="Save to library"
                icon="book"
                variant="secondary"
                small
                disabled={save.isPending || save.isSuccess}
                onPress={() => save.mutate({ kind: 'plan', name: p.name, data: { name: p.name, note: p.note, weeks: p.weeks, items: (p.workouts ?? []).filter((w) => w.week != null && w.day != null).map((w) => ({ week: w.week!, day: w.day!, workout: asInput(w) })) } })}
                style={{ flex: 1 }}
              />
              <Button
                label="End plan"
                icon="trash"
                variant="danger"
                small
                loading={remove.isPending}
                onPress={() =>
                  dialog.alert('End this plan?', 'Workouts not done yet are removed. Done ones stay in your athlete’s history.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'End plan', style: 'destructive', onPress: () => remove.mutate(p.id, { onSuccess: () => router.back() }) },
                  ])
                }
                style={{ flex: 1 }}
              />
            </Row>
          </>
        )}
      </Async>
    </Screen>
  );
}

export default function SentPlanScreen() {
  return <PaidGate feature="coach"><SentPlan /></PaidGate>;
}
