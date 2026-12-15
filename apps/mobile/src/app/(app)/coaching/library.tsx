import { router } from 'expo-router';
import { useLibrary, useRemoveFromLibrary, type WorkoutInput } from '@/api/coachWorkouts';
import { PaidGate } from '@/components/billing/PaidGate';
import { KIND_ICON, KIND_LABEL } from '@/components/coach/WorkoutView';
import { Async, Card, EmptyState, IconButton, ListItem, Screen, Section } from '@/components/ui';
import { space } from '@/theme';
import { dialog } from '@/lib/dialog';

/** Workouts and plans the coach saved, to send again in two taps. */
function Library() {
  const library = useLibrary();
  const remove = useRemoveFromLibrary();
  const confirm = (id: string, name: string) =>
    dialog.alert(`Remove ${name}?`, 'Athletes who already have it keep it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove.mutate(id) },
    ]);
  return (
    <Screen title="Your library" subtitle="Save a workout or plan when you send it, then reuse it for anyone." back>
      <Async query={library}>
        {(items) => {
          const plans = items.filter((i) => i.kind === 'plan');
          const workouts = items.filter((i) => i.kind === 'workout');
          if (items.length === 0) return <EmptyState icon="book" title="Nothing saved yet" body="Turn on “Save to my library” when you send a workout or a plan." />;
          return (
            <>
              {plans.length ? (
                <Section title="Plans" style={{ marginTop: 0 }}>
                  <Card style={{ paddingVertical: space.xs }}>
                    {plans.map((i) => (
                      <ListItem key={i.id} icon="scroll" title={i.name} detail={i.kind === 'plan' ? `${i.data.weeks} weeks · ${i.data.items.length} workouts` : undefined} onPress={() => router.push({ pathname: '/coaching/plan', params: { library: i.id } })} right={<IconButton name="trash" label="Remove" onPress={() => confirm(i.id, i.name)} />} />
                    ))}
                  </Card>
                </Section>
              ) : null}
              {workouts.length ? (
                <Section title="Workouts" style={plans.length ? undefined : { marginTop: 0 }}>
                  <Card style={{ paddingVertical: space.xs }}>
                    {workouts.map((i) => {
                      const kind = (i.data as WorkoutInput).kind;
                      return <ListItem key={i.id} icon={KIND_ICON[kind]} title={i.name} detail={KIND_LABEL[kind]} onPress={() => router.push({ pathname: '/coaching/workout', params: { library: i.id } })} right={<IconButton name="trash" label="Remove" onPress={() => confirm(i.id, i.name)} />} />;
                    })}
                  </Card>
                </Section>
              ) : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

export default function LibraryScreen() {
  return <PaidGate feature="coach"><Library /></PaidGate>;
}
