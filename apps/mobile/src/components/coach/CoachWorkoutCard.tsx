import { router } from 'expo-router';
import { View } from 'react-native';
import { addDays, useMyCoachWorkouts } from '@/api/coachWorkouts';
import { localToday } from '@/lib/challenges';
import { Button, Card, Icon, Row, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';
import { KIND_ICON } from './WorkoutView';

/**
 * Home: today's workout from the athlete's coach first, then one missed in the
 * last few days, then one with no day. Later days of a plan wait their turn.
 * Nothing when none is waiting.
 */
export function CoachWorkoutCard() {
  const workouts = useMyCoachWorkouts();
  const today = localToday();
  const open = (workouts.data?.open ?? []).filter((w) => w.dueOn == null || (w.dueOn <= today && w.dueOn >= addDays(today, -3)));
  const rank = (d?: string | null) => (d === today ? 0 : d != null ? 1 : 2);
  const sorted = [...open].sort((a, b) => rank(a.dueOn) - rank(b.dueOn) || (b.dueOn ?? '').localeCompare(a.dueOn ?? ''));
  const next = sorted[0];
  if (!next) return null;
  const more = sorted.length - 1;
  return (
    <Card accent={colors.gold} style={{ marginTop: space.md }}>
      <Row align="flex-start">
        <Icon name={KIND_ICON[next.kind]} size={26} color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="tiny">{`${next.dueOn === today ? 'Today from' : 'From'} ${next.coach?.name ?? 'your coach'}${next.dueOn && next.dueOn !== today ? ` · for ${formatDate(next.dueOn, false)}` : ''}`}</T>
          <T variant="bodyStrong">{next.name}</T>
          {more > 0 ? <T variant="tiny">{more === 1 ? '1 more waiting' : `${more} more waiting`}</T> : null}
        </View>
      </Row>
      <Row style={{ marginTop: space.sm }} gap={space.sm}>
        <Button label="Open" icon="bolt" small onPress={() => router.push(`/coach-workouts/${next.id}`)} style={{ flex: 1 }} />
        {more > 0 ? <Button label="See all" variant="ghost" small onPress={() => router.push('/coaching')} style={{ flex: 1 }} /> : null}
      </Row>
    </Card>
  );
}
