import { useAcceptOrganisationInvitation, useDeclineOrganisationInvitation, useOrganisationInvitations } from '@/api/hooks';
import { useState } from 'react';
import { Appear, Async, Button, Card, EmptyState, Row, Screen, Section, T } from '@/components/ui';
import { space } from '@/theme';

export default function OrganisationInvitations() {
  const invitations = useOrganisationInvitations();
  const accept = useAcceptOrganisationInvitation();
  const decline = useDeclineOrganisationInvitation();
  const [busyId, setBusyId] = useState<string | null>(null);
  return (
    <Screen title="Organisation invitations" back refreshing={invitations.isRefetching} onRefresh={() => void invitations.refetch()}>
      <Async query={invitations}>
        {(items) => items.length === 0 ? <EmptyState icon="banner" title="No invitations" body="Organisation invitations will appear here." /> : (
          <Section title="Pending invitations" style={{ marginTop: 0 }}>
            {items.map((item) => (
              <Appear key={item.id} enter={false}>
              <Card style={{ marginBottom: space.md }}>
                <T variant="title">{item.organisation.name}</T>
                <T variant="small" style={{ marginTop: space.xs }}>You have been invited as {item.role}.</T>
                <Row gap={space.sm} style={{ marginTop: space.md }}>
                  <Button label="Accept" onPress={() => { setBusyId(item.id); accept.mutate(item.id, { onSettled: () => setBusyId(null) }); }} loading={accept.isPending && busyId === item.id} style={{ flex: 1 }} />
                  <Button label="Decline" variant="ghost" onPress={() => { setBusyId(item.id); decline.mutate(item.id, { onSettled: () => setBusyId(null) }); }} loading={decline.isPending && busyId === item.id} style={{ flex: 1 }} />
                </Row>
              </Card>
              </Appear>
            ))}
          </Section>
        )}
      </Async>
    </Screen>
  );
}
