import { useLocalSearchParams } from 'expo-router';
import { useOrganisation } from '@/api/community';
import { clubAccent } from '@/components/game/Club';
import { ClubInsightsSection, ClubLinkCard, ClubProfileEditor, OrgInvited, OrgMembers, OrgRoster, OrgTemplates } from '@/components/game/OrgAdmin';
import { Async, Notice, Screen } from '@/components/ui';

/** Running a creator club: insights, challenges, the club's look, its link and the roster. */
export default function ManageClub() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const org = useOrganisation(id);
  return (
    <Screen title="Manage club" subtitle={org.data?.organisation.name} back refreshing={org.isRefetching} onRefresh={() => void org.refetch()}>
      <Async query={org}>
        {(o) => (o.canManage ? (
          <>
            <ClubInsightsSection org={o} accent={clubAccent(o)} />
            <OrgTemplates org={o} />
            <ClubLinkCard org={o} />
            <ClubProfileEditor org={o} />
            <OrgMembers org={o} />
            <OrgInvited org={o} />
            <OrgRoster org={o} />
          </>
        ) : <Notice tone="warning">Only the club’s organisers can manage it.</Notice>)}
      </Async>
    </Screen>
  );
}
