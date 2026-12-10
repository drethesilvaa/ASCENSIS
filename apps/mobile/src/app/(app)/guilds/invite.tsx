import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useGuildInviteOptions } from '@/api/hooks';
import type { GuildInviteOption } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, EmptyState, Notice, Screen, Section, T } from '@/components/ui';
import { removed, saved } from '@/lib/cycleHaptics';
import { colors, space } from '@/theme';

const STATUS_LABEL: Record<Exclude<GuildInviteOption['status'], 'available' | 'invited'>, string> = {
  member: 'In the guild',
  max_guilds: 'In 5 guilds',
};

/**
 * Leaders and officers invite friends who are already on Ascensis. The friend
 * gets a notification and can accept even if the guild is invitation-only.
 */
export default function GuildInviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const options = useGuildInviteOptions(id);
  const invite = useApiMutation<string>((userId) => ({ path: `/guilds/${id}/invites`, method: 'POST', body: { userId } }));
  const withdraw = useApiMutation<string>((userId) => ({ path: `/guilds/${id}/invites/${userId}`, method: 'DELETE' }));
  const error = invite.error ?? withdraw.error;
  const busy = invite.isPending || withdraw.isPending;

  return (
    <Screen title="Invite friends" back refreshing={options.isRefetching} onRefresh={() => void options.refetch()}>
      <Async query={options}>
        {(d) => {
          if (d.friends.length === 0) {
            return <EmptyState icon="users" title="No friends to invite yet" body="Add friends under Social, then invite them here." action="Find friends" onAction={() => router.push('/friends')} />;
          }
          return (
            <>
              <T variant="small">Friends get a notification and can join even if the guild is invitation-only. An invite lasts {d.inviteDays} days.</T>
              {d.guildFull ? <View style={{ marginTop: space.md }}><Notice>This guild is full for now. It makes room as it levels up.</Notice></View> : null}
              {error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(error)}</Notice></View> : null}
              <Section title="Your friends">
                <Card style={{ paddingVertical: space.xs }}>
                  {d.friends.map((f) => (
                    <PlayerRow
                      key={f.player.userId}
                      player={f.player}
                      right={
                        f.status === 'available' ? (
                          <Button small label="Invite" disabled={busy || d.guildFull} onPress={() => invite.mutate(f.player.userId, { onSuccess: saved })} />
                        ) : f.status === 'invited' ? (
                          <Button small variant="ghost" label="Withdraw" disabled={busy} onPress={() => withdraw.mutate(f.player.userId, { onSuccess: removed })} />
                        ) : (
                          <T variant="tiny" color={colors.textMuted}>{STATUS_LABEL[f.status]}</T>
                        )
                      }
                    />
                  ))}
                </Card>
              </Section>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
