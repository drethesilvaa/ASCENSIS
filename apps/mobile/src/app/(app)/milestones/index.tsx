import { formatMonths } from '@ascensis/engine';
import { router } from 'expo-router';
import { View } from 'react-native';
import { useBelts } from '@/api/belts';
import { useMilestones } from '@/api/hooks';
import type { Milestone } from '@/api/types';
import { Belt } from '@/components/game/Belt';
import { MilestoneStatus } from '@/components/game/MilestoneStatus';
import { Async, Button, Card, Icon, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { formatResult, KINDS, kindMeta, type MilestoneKind } from '@/lib/milestones';
import { colors, space } from '@/theme';

const record = (kind?: MilestoneKind, discipline?: string) => router.push({ pathname: '/milestones/record', params: { ...(kind ? { kind } : {}), ...(discipline ? { discipline } : {}) } });

function MilestoneCard({ m }: { m: Milestone }) {
  const result = formatResult(m.data?.result);
  return (
    <Card onPress={() => router.push({ pathname: '/milestones/[id]', params: { id: m.id } })} label={m.label} style={{ marginBottom: space.md }}>
      <Row align="flex-start">
        <Icon name={kindMeta(m.kind).icon} color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{m.data?.event ?? m.label}</T>
          {result ? <T variant="small" color={colors.gold}>{result}</T> : null}
          <T variant="small" color={colors.textMuted}>{`${m.disciplineName} · ${formatDate(m.achievedAt, false)}`}</T>
          <View style={{ marginTop: space.sm, flexDirection: 'row' }}><MilestoneStatus m={m} /></View>
        </View>
        <Icon name="chevronRight" color={colors.textFaint} />
      </Row>
    </Card>
  );
}

/** Belts (one card per discipline), competition results and certifications. */
export default function Milestones() {
  const milestones = useMilestones();
  const belts = useBelts();
  const refetch = () => { void milestones.refetch(); void belts.refetch(); };

  return (
    <Screen title="Milestones" subtitle="Belts, results and certifications" back refreshing={milestones.isRefetching || belts.isRefetching} onRefresh={refetch}>
      <Button label="Record a milestone" icon="plus" onPress={() => record()} />

      <Async query={milestones}>
        {({ items }) => {
          const journeys = belts.data?.items ?? [];
          const competitions = items.filter((m) => m.kind === 'competition' || m.kind === 'event');
          const certifications = items.filter((m) => m.kind === 'certification');

          if (items.length === 0 && journeys.length === 0) {
            return (
              <View style={{ marginTop: space.xxl }}>
                <T variant="heading" center>Nothing recorded yet</T>
                <T variant="small" center color={colors.textMuted} style={{ marginTop: space.xs, marginBottom: space.lg }}>Start with whichever you have.</T>
                {KINDS.map((k) => (
                  <Card key={k.key} onPress={() => record(k.key)} label={k.title} style={{ marginBottom: space.md }}>
                    <Row>
                      <Icon name={k.icon} color={colors.gold} size={26} />
                      <View style={{ flex: 1 }}>
                        <T variant="heading">{`Add a ${k.title.toLowerCase()}`}</T>
                        <T variant="small" color={colors.textMuted}>{k.body}</T>
                      </View>
                      <Icon name="plus" color={colors.textFaint} />
                    </Row>
                  </Card>
                ))}
              </View>
            );
          }

          return (
            <>
              {journeys.length ? (
                <Section title="Belts" action="Add" onAction={() => record('belt')}>
                  {journeys.map((j) =>
                    j.current ? (
                      <Card key={j.disciplineKey} onPress={() => router.push({ pathname: '/belt/[discipline]', params: { discipline: j.disciplineKey } })} label={`${j.disciplineName} belt journey`} style={{ marginBottom: space.md }}>
                        <Row>
                          <Belt disciplineKey={j.disciplineKey} stepKey={j.current.stepKey} stripes={j.current.stripes} width={110} />
                          <View style={{ flex: 1 }}>
                            <T variant="tiny" color={colors.textMuted}>{j.disciplineName}</T>
                            <T variant="heading">{j.current.label}</T>
                            <T variant="small" color={colors.textMuted}>{`${formatMonths(j.outlook?.monthsAtBelt ?? 0)} at this belt`}</T>
                            <View style={{ marginTop: space.xs, flexDirection: 'row' }}>
                              {j.current.verified ? <Pill label="Verified" color={colors.success} icon="check" /> : j.current.flagged ? <Pill label="Under review" color={colors.warning} icon="warning" /> : <Pill label="Self-reported" />}
                            </View>
                          </View>
                          <Icon name="chevronRight" color={colors.textFaint} />
                        </Row>
                      </Card>
                    ) : (
                      <Card key={j.disciplineKey} onPress={() => record('belt', j.disciplineKey)} label={`Add your ${j.disciplineName} belt`} style={{ marginBottom: space.md }}>
                        <Row>
                          <Icon name="crest" color={colors.textFaint} size={26} />
                          <View style={{ flex: 1 }}>
                            <T variant="heading">{`Add your ${j.disciplineName} belt`}</T>
                            <T variant="small" color={colors.textMuted}>Your belt journey starts from it.</T>
                          </View>
                          <Icon name="plus" color={colors.textFaint} />
                        </Row>
                      </Card>
                    ),
                  )}
                </Section>
              ) : null}

              <Section title="Competition results" action="Add" onAction={() => record('competition')}>
                {competitions.length ? competitions.map((m) => <MilestoneCard key={m.id} m={m} />) : <T variant="small" color={colors.textMuted}>No results yet. Races, tournaments and meets go here.</T>}
              </Section>

              <Section title="Certifications" action="Add" onAction={() => record('certification')}>
                {certifications.length ? certifications.map((m) => <MilestoneCard key={m.id} m={m} />) : <T variant="small" color={colors.textMuted}>No certifications yet. Courses, licences and coaching levels go here.</T>}
              </Section>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
