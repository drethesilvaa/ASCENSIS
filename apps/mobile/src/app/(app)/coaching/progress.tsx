import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useCoachStats } from '@/api/coachWorkouts';
import { PaidGate } from '@/components/billing/PaidGate';
import { PlayerRow } from '@/components/game';
import { Async, Card, EmptyState, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { colors, radius, space } from '@/theme';

const rateColor = (rate: number | null) => (rate == null ? colors.textFaint : rate >= 80 ? colors.success : rate >= 50 ? colors.gold : colors.warning);

/** The coach's dashboard: how much of what they sent got done, per athlete, week by week. */
function Progress() {
  const [weeks, setWeeks] = useState<'4' | '8' | '12'>('4');
  const stats = useCoachStats(Number(weeks));
  return (
    <Screen title="Athlete progress" subtitle="Workouts done out of those sent, by the week they were due. Lowest first, so you see who needs a word." back>
      <Segmented options={[{ value: '4', label: '4 weeks' }, { value: '8', label: '8 weeks' }, { value: '12', label: '12 weeks' }]} value={weeks} onChange={setWeeks} />
      <Async query={stats}>
        {(s) =>
          s.athletes.length === 0 ? (
            <EmptyState icon="mountain" title="Nothing to show yet" body="Send a workout or a plan. Each one your athletes complete shows up here." />
          ) : (
            <>
              <Card style={{ marginTop: space.lg }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View>
                    <T variant="tiny">All athletes</T>
                    <T variant="title" color={rateColor(s.rate)}>{s.rate == null ? '–' : `${s.rate}%`}</T>
                  </View>
                  <T variant="small">{`${s.done} of ${s.assigned} done`}</T>
                </Row>
              </Card>
              <Section title="By athlete">
                {s.athletes.map((a) => (
                  <Card key={a.athleteId} style={{ marginBottom: space.sm }}>
                    {a.athlete ? <PlayerRow player={a.athlete} onPress={() => router.push(`/players/${a.athleteId}`)} right={<T variant="bodyStrong" color={rateColor(a.rate)}>{a.rate == null ? '–' : `${a.rate}%`}</T>} /> : null}
                    <Row style={{ marginTop: space.sm, alignItems: 'flex-end' }} gap={4}>
                      {a.weeks.map((w) => {
                        const r = w.assigned ? w.done / w.assigned : null;
                        return (
                          <View key={w.weekStart} style={{ flex: 1, alignItems: 'center' }}>
                            <View style={{ width: '100%', height: 36, borderRadius: radius.sm, backgroundColor: colors.line, justifyContent: 'flex-end', overflow: 'hidden' }}>
                              {r != null ? <View style={{ height: `${Math.max(6, r * 100)}%`, backgroundColor: rateColor(Math.round(r * 100)) }} /> : null}
                            </View>
                            <T variant="tiny" color={colors.textFaint}>{w.assigned ? `${w.done}/${w.assigned}` : '·'}</T>
                          </View>
                        );
                      })}
                    </Row>
                    <T variant="tiny" style={{ marginTop: space.xs }}>{`${a.done} of ${a.assigned} done`}</T>
                  </Card>
                ))}
              </Section>
            </>
          )
        }
      </Async>
    </Screen>
  );
}

export default function ProgressScreen() {
  return <PaidGate feature="coach"><Progress /></PaidGate>;
}
