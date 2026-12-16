import { router, useLocalSearchParams } from 'expo-router';
import { useMe } from '@/api/hooks';
import { type OrganisationDetail, useDeleteOrganisation, useOrganisation, useOrganisationTotals, useRemoveMember } from '@/api/community';
import { Stat } from '@/components/game';
import { ChallengeHero, ClubHero, ClubLeaderboardSection, ClubPosts, clubAccent, featuredChallenge } from '@/components/game/Club';
import { WodBoardSection } from '@/components/game/WodBoard';
import { ClubGuilds, OrgChallenges, OrgInvited, OrgMembers, OrgRoster, OrgTemplates } from '@/components/game/OrgAdmin';
import { Async, Button, Card, ListItem, Pill, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

export default function OrganisationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const org = useOrganisation(id);
  const totals = useOrganisationTotals(id);
  const creatorClub = org.data?.organisation.kind === 'creator';

  return (
    <Screen
      title={creatorClub ? '' : (org.data?.organisation.name ?? 'Organisation')}
      back
      glow={org.data ? clubAccent(org.data) : undefined}
      refreshing={org.isRefetching}
      onRefresh={() => { void org.refetch(); void totals.refetch(); }}>
      <Async query={org}>
        {(o) => (o.organisation.kind === 'creator' ? <ClubHome org={o} /> : <OrganisationHome org={o} totals={totals.data} />)}
      </Async>
    </Screen>
  );
}

/**
 * A creator club, as a fan sees it: who runs it, the live challenge, the
 * leaderboard and the creator's posts. Running the club lives on its own
 * screen, behind "Manage club".
 */
function ClubHome({ org }: { org: OrganisationDetail }) {
  const accent = clubAccent(org);
  const featured = featuredChallenge(org.challenges);
  const others = org.challenges.filter((c) => c.id !== featured?.id);
  return (
    <>
      <ClubHero org={org} onManage={org.canManage ? () => router.push({ pathname: '/organisations/manage', params: { id: org.organisation.id } }) : undefined} />
      {featured ? <ChallengeHero challenge={featured} accent={accent} /> : org.canManage ? (
        <Card accent={accent} onPress={() => router.push({ pathname: '/organisations/manage', params: { id: org.organisation.id } })} label="Launch a challenge">
          <T variant="bodyStrong">Launch your first challenge</T>
          <T variant="small">Members get a notification and race each other on the club leaderboard.</T>
        </Card>
      ) : null}
      <ClubLeaderboardSection org={org} accent={accent} />
      <WodBoardSection organisationId={org.organisation.id} />
      <ClubPosts org={org} accent={accent} />
      <ClubGuilds org={org} />
      {others.length ? (
        <Section title="More challenges">
          <OrgChallengesList org={{ ...org, challenges: others }} />
        </Section>
      ) : null}
      <LeaveButton org={org} />
    </>
  );
}

function OrgChallengesList({ org }: { org: OrganisationDetail }) {
  return (
    <Card style={{ paddingVertical: space.xs }}>
      {org.challenges.map((c) => (
        <ListItem key={c.id} icon="flag" title={c.title} detail={`${c.state === 'ended' ? 'Ended' : c.state === 'upcoming' ? 'Upcoming' : 'Live now'} · ${c.participants} taking part`} onPress={() => router.push(`/challenges/${c.id}`)} />
      ))}
    </Card>
  );
}

/** Clubs, teams, schools and companies: the organiser's tools on one page, as before. */
function OrganisationHome({ org, totals }: { org: OrganisationDetail; totals?: { members: number; challenges: number; participants: number } }) {
  const id = org.organisation.id;
  return (
    <>
      <Row style={{ marginBottom: space.md, flexWrap: 'wrap' }}>
        <Pill label={org.organisation.kind} />
        <Pill label={org.isOwner ? 'Owner' : org.myRole === 'organiser' ? 'Organiser' : 'Member'} color={colors.gold} />
      </Row>

      {totals ? (
        <Card>
          <Row>
            <Stat label="Members" value={totals.members} />
            <Stat label="Challenges" value={totals.challenges} />
            <Stat label="Taking part" value={totals.participants} />
          </Row>
          <T variant="tiny" center style={{ marginTop: space.sm }}>Group totals only. No one sees another member’s training.</T>
        </Card>
      ) : null}

      <WodBoardSection organisationId={org.organisation.id} />
      <ClubPosts org={org} accent={colors.gold} />
      <OrgChallenges org={org} />
      {org.canManage ? <OrgTemplates org={org} /> : null}
      {org.canManage ? (
        <Section title="Belts">
          <Card style={{ paddingVertical: space.xs }}>
            <ListItem icon="crest" title="Members by belt" detail="Time at each belt, and who meets the minimum time for their next grade." onPress={() => router.push({ pathname: '/organisations/belts', params: { id } })} />
          </Card>
        </Section>
      ) : null}
      <OrgMembers org={org} />
      <OrgInvited org={org} />
      {org.canManage ? <OrgRoster org={org} /> : null}
      <LeaveButton org={org} />
    </>
  );
}

function LeaveButton({ org }: { org: OrganisationDetail }) {
  const remove = useRemoveMember(org.organisation.id);
  const me = useMe();
  const del = useDeleteOrganisation(org.organisation.id);
  if (org.isOwner) {
    const kind = org.creator ? 'club' : 'organisation';
    return (
      <Button
        label={`Delete ${kind}`}
        variant="ghost"
        loading={del.isPending}
        onPress={() => dialog.alert(`Delete ${org.organisation.name}?`, 'Every member is removed, along with its posts, invitations, templates and any coach plans or workouts sent to it. This cannot be undone.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => del.mutate(undefined, { onSuccess: () => router.replace('/organisations') }) },
        ])}
        style={{ marginTop: space.xl }}
      />
    );
  }
  return (
    <Button
      label={org.creator ? 'Leave club' : 'Leave organisation'}
      variant="ghost"
      onPress={() => dialog.alert(`Leave ${org.organisation.name}?`, org.creator ? `You stop counting toward its challenges and totals. You can join again with the code ${org.creator.code}.` : 'You stop counting toward its challenges and totals. An organiser can invite you again.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => me.data && remove.mutate(me.data.id, { onSuccess: () => router.back() }) },
      ])}
      style={{ marginTop: space.xl }}
    />
  );
}
