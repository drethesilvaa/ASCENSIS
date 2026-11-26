import { router, useLocalSearchParams } from 'expo-router';
import { addDays, useMyCoachPlan } from '@/api/coachWorkouts';
import { PlanWeeks } from '@/components/coach/PlanWeeks';
import { PlayerRow } from '@/components/game';
import { Async, Card, ProgressBar, Screen, T } from '@/components/ui';
import { localToday } from '@/lib/challenges';
import { formatDate } from '@/lib/format';
import { space } from '@/theme';

/** A plan from the athlete's coach: every week, with today's workout marked. */
export default function CoachPlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const plan = useMyCoachPlan(id);
  const today = localToday();
  return (
    <Screen title={plan.data?.name ?? 'Plan'} subtitle="From your coach. Tap a workout to start it; your coach sees the sessions you log from it." back>
      <Async query={plan}>
        {(p) => (
          <>
            {p.coach ? <PlayerRow player={p.coach} onPress={() => router.push(`/players/${p.coachId}`)} /> : null}
            <Card style={{ marginTop: space.md }}>
              <T variant="bodyStrong">{`${p.counts.done} of ${p.counts.total} done`}</T>
              <T variant="tiny" style={{ marginBottom: space.sm }}>{`${p.weeks} weeks · ${formatDate(p.startsOn, false)} to ${formatDate(p.endsOn ?? addDays(p.startsOn, p.weeks * 7 - 1), false)}${p.organisation ? ` · ${p.organisation.name}` : ''}`}</T>
              <ProgressBar value={p.counts.done} max={p.counts.total} />
              {p.note ? <T variant="small" style={{ marginTop: space.sm }}>{`“${p.note}”`}</T> : null}
            </Card>
            <PlanWeeks startsOn={p.startsOn} weeks={p.weeks} workouts={p.workouts ?? []} today={today} href={(w) => `/coach-workouts/${w}`} />
          </>
        )}
      </Async>
    </Screen>
  );
}
