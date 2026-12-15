import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { useStaffDeleteOrganisation, useStaffOrganisations } from '@/api/staff';
import { Async, Button, Card, Field, Notice, Pill, Screen, T } from '@/components/ui';
import { space } from '@/theme';
import { dialog } from '@/lib/dialog';

export default function StaffOrganisations() {
  const [search, setSearch] = useState('');
  const query = useStaffOrganisations(search.trim());
  const del = useStaffDeleteOrganisation();
  const confirm = (id: string, name: string) =>
    dialog.alert(`Delete ${name}?`, 'Its members, posts, invitations, templates and coach plans or workouts sent to it are removed for good. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => del.mutate(id) },
    ]);
  return (
    <Screen title="Organisations" subtitle="Review and delete clubs" back refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <Field label="Search by name" value={search} onChangeText={setSearch} autoCapitalize="none" />
      {del.error ? <Notice tone="danger">{errorMessage(del.error)}</Notice> : null}
      <Async query={query}>
        {(rows) => (rows.length === 0 ? <Notice>No organisations found.</Notice> : (
          <>
            {rows.map((o) => (
              <Card key={o.id} style={{ marginTop: space.md }}>
                <T variant="heading">{o.name}</T>
                <T variant="small">{`${o.ownerEmail} · ${o.members} members · ${o.challenges} challenges`}</T>
                {o.creatorClub ? <Pill label="Creator club" /> : null}
                <Button label="Delete" small variant="secondary" loading={del.isPending && del.variables === o.id} onPress={() => confirm(o.id, o.name)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
              </Card>
            ))}
          </>
        ))}
      </Async>
    </Screen>
  );
}
