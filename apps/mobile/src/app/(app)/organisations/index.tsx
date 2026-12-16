import { router } from 'expo-router';
import { useState } from 'react';
import { useMyOrganisations } from '@/api/community';
import { useEntitlements, useOrganisationInvitations } from '@/api/hooks';
import { useFeatureAccess, usePlansOnSale } from '@/components/billing/PaidGate';
import { Async, Button, Card, EmptyState, Field, ListItem, Screen, Section, T } from '@/components/ui';
import { space } from '@/theme';

const roleLabel = (role: string) => (role === 'organiser' ? 'Organiser' : 'Member');

/** A creator's club is joined with their code, any time. The join screen shows the club first. */
function JoinCreatorClub() {
  const [code, setCode] = useState('');
  const valid = /^[A-Z0-9]{3,20}$/.test(code.trim());
  return (
    <Section title="Join a creator club">
      <Card>
        <T variant="small" style={{ marginBottom: space.md }}>Got a code from a creator? Use it to join their club and take part in their members-only challenges. The creator sees your character name; other members don’t.</T>
        <Field label="Creator code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} autoComplete="off" />
        <Button label="Find club" small disabled={!valid} onPress={() => { router.push({ pathname: '/organisations/join', params: { code: code.trim() } }); setCode(''); }} style={{ alignSelf: 'flex-start' }} />
      </Card>
    </Section>
  );
}

/** Clubs, schools, teams and companies you belong to. */
export default function Organisations() {
  const mine = useMyOrganisations();
  const invitations = useOrganisationInvitations();
  const pending = invitations.data?.length ?? 0;
  const canCreate = useFeatureAccess('organisations');
  const plansOnSale = usePlansOnSale();
  const showCreate = useEntitlements().data?.features.organisations.active === true || plansOnSale;

  return (
    <Screen
      title="Organisations"
      subtitle="Clubs, teams, schools and companies. Organisers run shared challenges; members see only group totals, never each other’s data."
      back
      refreshing={mine.isRefetching}
      onRefresh={() => { void mine.refetch(); void invitations.refetch(); }}
      footer={showCreate ? <Button label="Create an organisation" icon={canCreate ? 'plus' : 'lock'} variant="secondary" onPress={() => router.push('/organisations/new')} /> : undefined}>
      {pending > 0 ? (
        <Card style={{ paddingVertical: space.xs, marginBottom: space.md }}>
          <ListItem icon="bell" title={`${pending} invitation${pending === 1 ? '' : 's'} waiting`} detail="Accept or decline" onPress={() => router.push('/organisation-invitations')} />
        </Card>
      ) : null}
      <Async query={mine}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon="banner" title="No organisations yet" body={showCreate ? 'Join one when an organiser invites you or with a creator’s code, or create one for your club or team.' : 'Join one when an organiser invites you or with a creator’s code.'} />
          ) : (
            <Section title="Yours" style={{ marginTop: 0 }}>
              <Card style={{ paddingVertical: space.xs }}>
                {list.map((m) => (
                  <ListItem
                    key={m.organisationId}
                    icon="banner"
                    title={m.organisation.name}
                    detail={`${m.organisation.kind === 'creator' ? 'Creator club · ' : ''}${roleLabel(m.role)} · ${m.organisation._count.members} member${m.organisation._count.members === 1 ? '' : 's'} · ${m.organisation._count.challenges} challenge${m.organisation._count.challenges === 1 ? '' : 's'}`}
                    onPress={() => router.push(`/organisations/${m.organisationId}`)}
                  />
                ))}
              </Card>
            </Section>
          )
        }
      </Async>
      <JoinCreatorClub />
      {plansOnSale ? (
        <Section title="Run your own">
          <Card style={{ paddingVertical: space.xs }}>
            <ListItem icon="banner" title="Organisations plan" detail="For clubs, teams, gyms, academies, schools and companies" onPress={() => router.push('/plans')} />
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}
