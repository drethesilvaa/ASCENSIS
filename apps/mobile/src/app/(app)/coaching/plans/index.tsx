import { router } from 'expo-router';
import { useSentPlans } from '@/api/coachWorkouts';
import { PaidGate } from '@/components/billing/PaidGate';
import { Async, Button, Card, EmptyState, ListItem, Screen } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { space } from '@/theme';

/** Plans the coach sent, newest first, with how far each athlete is. */
function SentPlans() {
  const plans = useSentPlans();
  return (
    <Screen title="Plans you sent" back footer={<Button label="Send a plan" icon="plus" onPress={() => router.push('/coaching/plan')} />}>
      <Async query={plans}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon="scroll" title="No plans yet" body="A plan puts workouts on their days over several weeks. Your athletes get a reminder on the morning of each one." />
          ) : (
            <Card style={{ paddingVertical: space.xs }}>
              {list.map((p) => (
                <ListItem
                  key={p.id}
                  icon="scroll"
                  title={`${p.name} · ${p.athlete?.name ?? 'Athlete'}`}
                  detail={`${p.organisation ? `${p.organisation.name} · ` : ''}from ${formatDate(p.startsOn, false)} · ${p.counts.done} of ${p.counts.total} done`}
                  onPress={() => router.push(`/coaching/plans/${p.id}`)}
                />
              ))}
            </Card>
          )
        }
      </Async>
    </Screen>
  );
}

export default function SentPlansScreen() {
  return <PaidGate feature="coach"><SentPlans /></PaidGate>;
}
