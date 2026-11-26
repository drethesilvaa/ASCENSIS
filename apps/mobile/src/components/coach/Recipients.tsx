import { useMemo } from 'react';
import { useCoaching, useMyOrganisations } from '@/api/community';
import { Card, Chip, Loading, Row, Section, T } from '@/components/ui';
import { space } from '@/theme';

export interface RecipientChoice { athleteIds: string[]; organisationId: string | null }

/**
 * Who gets a workout or plan: athletes the coach coaches (verified), or every
 * member of an organisation they organise. Choosing one kind clears the other.
 */
export function Recipients({ value, onChange }: { value: RecipientChoice; onChange: (v: RecipientChoice) => void }) {
  const coaching = useCoaching();
  const orgs = useMyOrganisations();
  const athletes = useMemo(
    () => (coaching.data ?? []).filter((r) => r.role === 'coach' && r.status === 'verified').filter((r, i, all) => all.findIndex((x) => x.athleteId === r.athleteId) === i),
    [coaching.data],
  );
  const organised = (orgs.data ?? []).filter((m) => m.role === 'organiser');

  return (
    <Section title="Send to">
      {coaching.isLoading ? <Loading /> : null}
      {!coaching.isLoading && athletes.length === 0 && organised.length === 0 ? (
        <Card><T variant="small">You can send training once an athlete has accepted your invitation and Ascensis has verified the relationship, or to an organisation you organise.</T></Card>
      ) : null}
      {athletes.length ? (
        <Row style={{ flexWrap: 'wrap', marginBottom: space.md }} gap={space.sm}>
          {athletes.map((r) => {
            const on = value.athleteIds.includes(r.athleteId);
            return <Chip key={r.athleteId} label={r.athlete?.name ?? 'Athlete'} icon={on ? 'check' : undefined} selected={on} onPress={() => onChange({ organisationId: null, athleteIds: on ? value.athleteIds.filter((x) => x !== r.athleteId) : [...value.athleteIds, r.athleteId] })} />;
          })}
        </Row>
      ) : null}
      {organised.length ? (
        <>
          <T variant="label" style={{ marginBottom: space.sm }}>Or everyone in an organisation</T>
          <Row style={{ flexWrap: 'wrap' }} gap={space.sm}>
            {organised.map((m) => {
              const on = value.organisationId === m.organisationId;
              return <Chip key={m.organisationId} label={`${m.organisation.name} (${Math.max(0, m.organisation._count.members - 1)})`} icon={on ? 'check' : 'users'} selected={on} onPress={() => onChange({ athleteIds: [], organisationId: on ? null : m.organisationId })} />;
            })}
          </Row>
          {value.organisationId ? <T variant="tiny" style={{ marginTop: space.sm }}>Members see who sent it. You see only the sessions they log from it.</T> : null}
        </>
      ) : null}
    </Section>
  );
}
