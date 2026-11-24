import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { useInviteMember } from '@/api/community';
import { usePlayerSearch } from '@/api/hooks';
import type { PlayerCard } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Button, Card, Field, Icon, Notice, Screen, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/** Organisers invite athletes by character name. The athlete accepts or declines. */
export default function InviteMember() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const invite = useInviteMember(id);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<'member' | 'organiser'>('member');
  const [invited, setInvited] = useState<string[]>([]);
  const search = usePlayerSearch(query);

  const send = (p: PlayerCard) => invite.mutate({ userId: p.userId, role }, { onSuccess: () => setInvited((list) => [...list, p.userId]) });

  return (
    <Screen title="Invite to organisation" subtitle="They get a notification and can accept or decline." back>
      {invite.error ? <Notice tone="danger">{errorMessage(invite.error)}</Notice> : null}
      <T variant="label" style={{ marginBottom: space.xs }}>Invite as</T>
      <Segmented value={role} onChange={setRole} options={[{ value: 'member', label: 'Member' }, { value: 'organiser', label: 'Organiser' }]} />
      <T variant="tiny" style={{ marginTop: space.xs, marginBottom: space.lg }}>{role === 'organiser' ? 'Organisers can invite and remove members, run challenges and export the roster.' : 'Members take part in challenges and see group totals.'}</T>

      <Field label="Search by character name" value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} placeholder={trMaybe('At least 2 letters')} />
      {(search.data?.players ?? []).length > 0 ? (
        <Card style={{ paddingVertical: space.xs }}>
          {search.data!.players.map((p) => {
            const done = invited.includes(p.userId);
            return (
              <PlayerRow
                key={p.userId}
                player={p}
                highlight={done}
                right={done ? <Icon name="check" size={18} color={colors.success} /> : <Button label="Invite" small loading={invite.isPending && invite.variables?.userId === p.userId} onPress={() => send(p)} />}
              />
            );
          })}
        </Card>
      ) : query.trim().length >= 2 && !search.isFetching ? (
        <T variant="small">No athletes found. Only athletes who appear in search can be invited.</T>
      ) : null}
    </Screen>
  );
}
