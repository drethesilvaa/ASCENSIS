import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { LOG_TYPE, useMyCoachWorkout, useReopenWorkout, useSkipWorkout } from '@/api/coachWorkouts';
import { useCreateTemplate } from '@/api/training';
import { KIND_ICON, KIND_LABEL, WorkoutView } from '@/components/coach/WorkoutView';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, Icon, Notice, Pill, Row, Screen, T, ListItem } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

/** A workout from the athlete's coach: read it, start it, skip it, or keep it as a template. */
export default function CoachWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const workout = useMyCoachWorkout(id);
  const skip = useSkipWorkout();
  const reopen = useReopenWorkout();
  const save = useCreateTemplate();
  const [saved, setSaved] = useState(false);

  return (
    <Screen title="From your coach" back refreshing={workout.isRefetching} onRefresh={() => void workout.refetch()}
      footer={
        workout.data?.status === 'assigned' ? (
          <Button label="Start workout" icon="bolt" onPress={() => router.push({ pathname: '/log/[type]', params: { type: workout.data!.typeKey || LOG_TYPE[workout.data!.kind], coachWorkoutId: workout.data!.id } })} />
        ) : undefined
      }>
      <Async query={workout}>
        {(w) => (
          <>
            {w.coach ? <PlayerRow player={w.coach} onPress={() => router.push(`/players/${w.coachId}`)} /> : null}
            <Row style={{ marginTop: space.md, marginBottom: space.xs }} gap={space.sm}>
              <Icon name={KIND_ICON[w.kind]} size={24} color={colors.gold} />
              <T variant="title" style={{ flex: 1 }}>{w.name}</T>
            </Row>
            <Row style={{ flexWrap: 'wrap', marginBottom: space.md }} gap={space.xs}>
              <Pill label={KIND_LABEL[w.kind]} color={colors.textMuted} />
              {w.dueOn ? <Pill label={`For ${formatDate(w.dueOn, false)}`} color={colors.lume} icon="clock" /> : null}
              {w.editedAt && w.status === 'assigned' ? <Pill label="Updated by your coach" color={colors.warning} icon="edit" /> : null}
              {w.status === 'done' ? <Pill label="Done" color={colors.success} icon="check" /> : null}
              {w.status === 'skipped' ? <Pill label="Skipped" color={colors.textFaint} /> : null}
            </Row>
            {w.plan ? <ListItem icon="scroll" title={w.plan.name} detail={`Week ${w.week ?? 1} of a plan from your coach`} onPress={() => router.push(`/coach-plans/${w.plan!.id}`)} /> : null}
            {w.organisation ? <T variant="tiny" style={{ marginBottom: space.sm }}>{`Sent to everyone in ${w.organisation.name}`}</T> : null}

            <WorkoutView workout={w} />

            {w.status === 'assigned' ? (
              <>
                <T variant="tiny" style={{ marginTop: space.md }}>Your coach will see the session you log from this workout. Your other sessions stay private unless you share them.</T>
                <Row style={{ marginTop: space.md }} gap={space.sm}>
                  <Button label="Skip it" variant="ghost" small loading={skip.isPending} onPress={() => skip.mutate(w.id)} style={{ flex: 1 }} />
                  {w.kind === 'strength' ? (
                    <Button label={saved ? 'Saved to templates' : 'Save as template'} icon={saved ? 'check' : 'plus'} variant="secondary" small disabled={saved} loading={save.isPending}
                      onPress={() => save.mutate({ name: w.name, typeKey: 'strength_training', payload: w.payload, restSec: w.restSec ?? null }, { onSuccess: () => setSaved(true) })} style={{ flex: 1 }} />
                  ) : null}
                </Row>
              </>
            ) : null}
            {w.status === 'skipped' ? <Button label="Put it back on my list" icon="refresh" variant="secondary" loading={reopen.isPending} onPress={() => reopen.mutate(w.id)} style={{ marginTop: space.md }} /> : null}
            {w.status === 'done' && w.activityId ? (
              <Card style={{ marginTop: space.md }}>
                <T variant="small">{w.completedAt ? `Done ${formatDate(w.completedAt, false)}. Your coach can see this session.` : 'Done. Your coach can see this session.'}</T>
                <Button label="Open the session" variant="secondary" small onPress={() => router.push(`/activities/${w.activityId}`)} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
              </Card>
            ) : null}
            {skip.error || reopen.error || save.error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(skip.error ?? reopen.error ?? save.error)}</Notice></View> : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
