import { router } from 'expo-router';
import { useRecords } from '@/api/hooks';
import { Async, Card, EmptyState, Icon, Row, Screen, Section, T } from '@/components/ui';
import { formatAssessmentValue, formatDate } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { colors, space } from '@/theme';

export default function Records() {
  const units = useUnits();
  const records = useRecords();
  return (
    <Screen title="Personal records" back refreshing={records.isRefetching} onRefresh={() => void records.refetch()}>
      <Async query={records}>
        {({ bests, recent }) =>
          bests.length === 0 ? (
            <EmptyState icon="bolt" title="No records yet" body="Log lifts with sets, runs with distance and time, or rides and swims — your bests are tracked automatically." action="Log an activity" onAction={() => router.push('/log')} />
          ) : (
            <>
              {recent.length > 0 ? (
                <Section title="Recently broken" style={{ marginTop: 0 }}>
                  <Card style={{ paddingVertical: space.sm }}>
                    {recent.slice(0, 8).map((r) => (
                      <Row key={r.id} style={{ paddingVertical: space.sm }}>
                        <Icon name="bolt" size={18} color={colors.gold} />
                        <T variant="body" style={{ flex: 1 }}>{r.label}</T>
                        <T variant="bodyStrong">{formatAssessmentValue(r.value, r.unit, units)}</T>
                        <T variant="tiny" style={{ width: 62, textAlign: 'right' }}>{formatDate(r.achievedAt, false)}</T>
                      </Row>
                    ))}
                  </Card>
                </Section>
              ) : null}
              <Section title="All-time bests" style={recent.length === 0 ? { marginTop: 0 } : undefined}>
                <Card style={{ paddingVertical: space.sm }}>
                  {bests.map((r) => (
                    <Row key={r.id} style={{ paddingVertical: space.sm }}>
                      <T variant="body" style={{ flex: 1 }}>{r.label}</T>
                      <T variant="bodyStrong" color={colors.gold}>{formatAssessmentValue(r.value, r.unit, units)}</T>
                      <T variant="tiny" style={{ width: 62, textAlign: 'right' }}>{formatDate(r.achievedAt, false)}</T>
                    </Row>
                  ))}
                </Card>
              </Section>
            </>
          )
        }
      </Async>
    </Screen>
  );
}
