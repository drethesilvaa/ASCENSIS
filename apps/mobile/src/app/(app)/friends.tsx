import { router } from 'expo-router';
import { friendInviteText, shareText } from '@/lib/share';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useFriends, useInvite, usePlayerSearch } from '@/api/hooks';
import { PlayerRow } from '@/components/game';
import { Appear, Async, Button, Card, EmptyState, Field, IconButton, ListItem, Notice, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { dialog } from '@/lib/dialog';

type Relation = { kind: 'friend' } | { kind: 'outgoing' } | { kind: 'incoming'; requestId: string };

export default function Friends() {
  const friends = useFriends();
  const invite = useInvite();
  const [q, setQ] = useState('');
  const search = usePlayerSearch(q);
  const [failure, setFailure] = useState<Error | null>(null);
  const onError = (error: Error) => setFailure(error);
  const request = useApiMutation<string>((userId) => ({ path: '/friends/requests', method: 'POST', body: { userId } }));
  const respond = useApiMutation<{ id: string; decision: 'accept' | 'decline' }>(({ id, decision }) => ({ path: `/friends/requests/${id}/${decision}`, method: 'POST' }));
  const remove = useApiMutation<string>((userId) => ({ path: `/friends/${userId}`, method: 'DELETE' }));

  // Each action clears the previous error, so a notice always describes the last thing tried.
  const add = (userId: string) => { setFailure(null); request.mutate(userId, { onError }); };
  const answer = (id: string, decision: 'accept' | 'decline') => { setFailure(null); respond.mutate({ id, decision }, { onError }); };
  const drop = (userId: string) => { setFailure(null); remove.mutate(userId, { onError }); };
  const share = () => { if (invite.data) void shareText('friend', friendInviteText(invite.data)); };
  const confirmRemove = (userId: string, name: string) =>
    dialog.alert(`Remove ${name}?`, 'You will stop seeing each other\'s photos and journey.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => drop(userId) }]);
  const options = (userId: string, name: string) =>
    dialog.menu(name, undefined, [
      { text: 'View profile', onPress: () => router.push(`/players/${userId}`) },
      { text: 'Remove friend', style: 'destructive', onPress: () => confirmRemove(userId, name) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const relations = new Map<string, Relation>();
  for (const f of friends.data?.friends ?? []) relations.set(f.player.userId, { kind: 'friend' });
  for (const f of friends.data?.outgoing ?? []) relations.set(f.player.userId, { kind: 'outgoing' });
  for (const f of friends.data?.incoming ?? []) relations.set(f.player.userId, { kind: 'incoming', requestId: f.id });
  const answering = (id: string) => respond.isPending && respond.variables?.id === id;

  const searchRight = (userId: string) => {
    const relation = relations.get(userId);
    if (relation?.kind === 'friend') return <T variant="tiny">Friends</T>;
    if (relation?.kind === 'outgoing') return <T variant="tiny">Requested</T>;
    if (relation?.kind === 'incoming') return <Button label="Accept" small loading={answering(relation.requestId)} disabled={respond.isPending} onPress={() => answer(relation.requestId, 'accept')} />;
    return <Button label="Add" small variant="secondary" loading={request.isPending && request.variables === userId} disabled={request.isPending} onPress={() => add(userId)} />;
  };

  return (
    <Screen title="Friends" back right={<IconButton name="link" label="Invite friends" onPress={share} />} refreshing={friends.isRefetching} onRefresh={() => void friends.refetch()}>
      {failure ? <Notice tone="danger">{errorMessage(failure)}</Notice> : null}
      <Field label="Find a climber" value={q} onChangeText={(text) => { setQ(text); setFailure(null); }} placeholder={trMaybe('Character name')} autoCorrect={false} style={{ marginTop: space.md }} />
      {q.trim().length >= 2 ? (
        <Card style={{ paddingVertical: space.xs, marginBottom: space.lg }}>
          {search.isLoading ? <T variant="small" center style={{ padding: space.md }}>Searching…</T> : (search.data?.players.length ?? 0) === 0 ? (
            <View style={{ alignItems: 'center', padding: space.md, gap: space.sm }}>
              <T variant="small" center>Nobody by that name.</T>
              <T variant="tiny" center>Not on Ascensis yet? Send them an invite.</T>
              <Button label="Invite them" icon="link" small variant="secondary" disabled={!invite.data} onPress={share} />
            </View>
          ) : (
            search.data!.players.map((p) => <PlayerRow key={p.userId} player={p} right={searchRight(p.userId)} />)
          )}
        </Card>
      ) : null}

      <Async query={friends}>
        {(f) => (
          <>
            {f.incoming.length > 0 ? (
              <Appear enter={false}>
                <Section title="Requests" style={{ marginTop: 0 }}>
                  <Card style={{ paddingVertical: space.xs }}>
                    {f.incoming.map((r) => (
                      <Appear key={r.id} enter={false}>
                        <PlayerRow
                          player={r.player}
                          right={
                            <Row gap={space.xs}>
                              <Button label="Decline" variant="ghost" small disabled={respond.isPending} onPress={() => answer(r.id, 'decline')} />
                              <Button label="Accept" small loading={answering(r.id) && respond.variables?.decision === 'accept'} disabled={respond.isPending} onPress={() => answer(r.id, 'accept')} />
                            </Row>
                          }
                        />
                      </Appear>
                    ))}
                  </Card>
                </Section>
              </Appear>
            ) : null}
            <Section title="Friends" style={f.incoming.length === 0 ? { marginTop: 0 } : undefined}>
              {f.friends.length === 0 ? (
                <EmptyState icon="users" title="No friends yet" body="Search for a climber by name, or invite someone who isn't on Ascensis yet. Friends can share challenges and appear on your friends leaderboard." action={invite.data ? 'Invite friends' : undefined} onAction={share} />
              ) : (
                <Card style={{ paddingVertical: space.xs }}>
                  {f.friends.map((r) => (
                    <PlayerRow key={r.id} player={r.player} right={<IconButton name="more" label={`Options for ${r.player.name}`} onPress={() => options(r.player.userId, r.player.name)} />} />
                  ))}
                </Card>
              )}
            </Section>
            {f.outgoing.length > 0 ? (
              <Section title="Sent">
                <Card style={{ paddingVertical: space.xs }}>
                  {f.outgoing.map((r) => (
                    <PlayerRow key={r.id} player={r.player} right={<Button label="Cancel" variant="ghost" small loading={remove.isPending && remove.variables === r.player.userId} disabled={remove.isPending} onPress={() => drop(r.player.userId)} />} />
                  ))}
                </Card>
              </Section>
            ) : null}
            {f.friends.length > 0 ? (
              <Card style={{ marginTop: space.lg }}>
                <ListItem icon="link" color={colors.gold} title="Invite friends" detail="Share a link to Ascensis. They can find you by name once they're in." onPress={invite.data ? share : undefined} />
                {invite.data?.signedUp ? <T variant="tiny" style={{ paddingHorizontal: space.md, paddingBottom: space.sm }}>{invite.data.signedUp === 1 ? '1 friend has joined with your code.' : `${invite.data.signedUp} friends have joined with your code.`}</T> : null}
              </Card>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
