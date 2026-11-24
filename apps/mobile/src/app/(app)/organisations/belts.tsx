import { formatMonths } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAcademyBelts, type AcademyBeltMember } from '@/api/belts';
import { Belt } from '@/components/game/Belt';
import { Async, Button, Card, Chip, EmptyState, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

function MemberCard({ m, disciplineKey }: { m: AcademyBeltMember; disciplineKey: string }) {
  const name = m.player?.name ?? 'A member';
  return (
    <Card style={{ marginBottom: space.md }} onPress={() => router.push(`/players/${m.userId}`)}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="bodyStrong" style={{ flex: 1 }}>{name}</T>
        {m.belt?.verified ? <Pill label="Verified" color={colors.success} icon="check" /> : m.belt?.flagged ? <Pill label="Under review" color={colors.warning} /> : null}
      </Row>
      {m.belt ? (
        <>
          <Belt disciplineKey={disciplineKey} stepKey={m.belt.stepKey} stripes={m.belt.stripes} width={160} style={{ marginVertical: space.sm }} />
          <T variant="small">{`${m.belt.label} · ${formatMonths(m.monthsAtBelt ?? 0)} at this belt, since ${formatDate(m.belt.since, false)}`}</T>
          {m.matHoursAtBelt !== null ? <T variant="tiny" color={colors.textMuted}>{`${m.matHoursAtBelt} h on the mat since`}</T> : null}
          {m.next ? <T variant="tiny" color={colors.textMuted}>{`Next: ${m.next.label}${m.minimumMonths ? ` · minimum ${formatMonths(m.minimumMonths)}${m.minimumMetAt ? `, met ${formatDate(m.minimumMetAt, false)}` : ''}` : ''}`}</T> : null}
          {m.dueReason ? <View style={{ marginTop: space.sm }}><Pill label={m.dueReason} color={colors.gold} icon="star" /></View> : null}
        </>
      ) : <T variant="small" style={{ marginTop: space.xs }}>No belt recorded.</T>}
      {m.canPromote ? (
        <Button label="Record a promotion" icon="crest" variant="secondary" small onPress={() => router.push({ pathname: '/coaching/promote', params: { athleteId: m.userId, disciplineKey, name } })} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
      ) : null}
    </Card>
  );
}

/**
 * Organisers: members by belt, the time each has held it and the federation
 * minimum before their next grade. A planning aid; it promotes no one.
 */
export default function AcademyBelts() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [discipline, setDiscipline] = useState('bjj');
  const roster = useAcademyBelts(id, discipline);
  return (
    <Screen title="Members by belt" back refreshing={roster.isRefetching} onRefresh={() => void roster.refetch()}>
      <Async query={roster}>
        {(r) => {
          const withBelt = r.members.filter((m) => m.belt);
          return (
            <>
              <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                {r.disciplines.map((d) => <Chip key={d.key} label={d.name} selected={discipline === d.key} onPress={() => setDiscipline(d.key)} />)}
              </Row>
              <T variant="small" style={{ marginTop: space.md }}>
                {r.dueCount > 0 ? `${r.dueCount} ${r.dueCount === 1 ? 'member meets' : 'members meet'} the minimum time for their next grade.` : 'No one meets the minimum time for their next grade yet.'}
              </T>
              <T variant="tiny" color={colors.textFaint} style={{ marginTop: space.xs }}>
                {`Minimum times are the ${r.discipline.rulesSource ?? 'federation'} rules. Mat hours show only for members who share their sessions with you as their coach. To record a promotion you need a verified coach relationship with the member.`}
              </T>
              <Section title={`${r.discipline.name} (${withBelt.length} with a belt)`}>
                {r.members.length === 0 ? <EmptyState icon="crest" title="No members yet" /> : r.members.map((m) => <MemberCard key={m.userId} m={m} disciplineKey={r.discipline.key} />)}
              </Section>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
