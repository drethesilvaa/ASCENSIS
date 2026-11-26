import { router } from 'expo-router';
import { View } from 'react-native';
import { addDays, DAY_NAMES, type CoachWorkout } from '@/api/coachWorkouts';
import { Card, ListItem, Pill, ProgressBar, Row, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';
import { KIND_ICON } from './WorkoutView';

const STATUS = { done: { label: 'Done', color: colors.success }, skipped: { label: 'Skipped', color: colors.textMuted }, assigned: { label: '', color: colors.textMuted } } as const;

/** A plan's workouts week by week, each opening `href(id)`. */
export function PlanWeeks({ startsOn, weeks, workouts, today, href }: { startsOn: string; weeks: number; workouts: CoachWorkout[]; today: string; href: (id: string) => string }) {
  return (
    <View>
      {Array.from({ length: weeks }, (_, i) => i + 1).map((week) => {
        const these = workouts.filter((w) => w.week === week);
        const done = these.filter((w) => w.status === 'done').length;
        const from = addDays(startsOn, (week - 1) * 7);
        const current = today >= from && today <= addDays(from, 6);
        return (
          <Section key={week} title={current ? `Week ${week} · this week` : `Week ${week} · ${formatDate(from, false)}`}>
            <Card style={{ paddingVertical: space.xs }}>
              {these.length ? (
                <Row style={{ paddingVertical: space.xs }}>
                  <View style={{ flex: 1 }}><ProgressBar value={done} max={these.length} /></View>
                  <T variant="tiny">{`${done}/${these.length}`}</T>
                </Row>
              ) : <T variant="tiny" style={{ paddingVertical: space.sm }}>Rest week</T>}
              {these.map((w) => {
                const late = w.status === 'assigned' && w.dueOn != null && w.dueOn < today;
                const status = w.status === 'assigned' ? (w.dueOn === today ? { label: 'Today', color: colors.gold } : late ? { label: 'Missed', color: colors.warning } : null) : STATUS[w.status];
                return (
                  <ListItem
                    key={w.id}
                    icon={KIND_ICON[w.kind]}
                    title={w.name}
                    detail={`${w.day != null ? DAY_NAMES[w.day] : ''}${w.dueOn ? ` · ${formatDate(w.dueOn, false)}` : ''}`}
                    right={status?.label ? <Pill label={status.label} color={status.color} /> : undefined}
                    onPress={() => router.push(href(w.id))}
                  />
                );
              })}
            </Card>
          </Section>
        );
      })}
    </View>
  );
}
