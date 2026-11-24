import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { useApiMutation, useFriends, usePlayerSearch } from '@/api/hooks';
import { PlayerRow } from '@/components/game';
import { Appear, Async, Button, Card, EmptyState, Field, Notice, Row, Screen, Section, T } from '@/components/ui';
import { space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

export default function Friends() {
  const friends = useFriends();
  const [q, setQ] = useState('');
  const search = usePlayerSearch(q);
  const request = useApiMutation<string>((userId) => ({ path: '/friends/requests', method: 'POST', body: { userId } }));
  const respond = useApiMutation<{ id: string; decision: 'accept' | 'decline' }>(({ id, decision }) => ({ path: `/friends/requests/${id}/${decision}`, method: 'POST' }));
  const known = new Set([...(friends.data?.friends ?? []), ...(friends.data?.outgoing ?? []), ...(friends.data?.incoming ?? [])].map((f) => f.player.userId));

  return (
    <Screen title="Friends" back refreshing={friends.isRefetching} onRefresh={() => void friends.refetch()}>
      {(request.error ?? respond.error) ? <Notice tone="danger">{errorMessage(request.error ?? respond.error)}</Notice> : null}
      <Field label="Find a climber" value={q} onChangeText={setQ} placeholder={trMaybe('Character name')} autoCorrect={false} style={{ marginTop: space.md }} />
      {q.trim().length >= 2 ? (
        <Card style={{ paddingVertical: space.xs, marginBottom: space.lg }}>
          {search.isLoading ? <T variant="small" center style={{ padding: space.md }}>Searching…</T> : (search.data?.players.length ?? 0) === 0 ? <T variant="small" center style={{ padding: space.md }}>Nobody by that name.</T> : (
            search.data!.players.map((p) => (
              <PlayerRow key={p.userId} player={p} right={known.has(p.userId) ? <T variant="tiny">Added</T> : <Button label="Add" small variant="secondary" loading={request.isPending && request.variables === p.userId} onPress={() => request.mutate(p.userId)} />} />
            ))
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
                      <PlayerRow player={r.player} />
                      <Row style={{ marginLeft: 52, marginBottom: space.sm }}>
                        <Button label="Decline" variant="ghost" small onPress={() => respond.mutate({ id: r.id, decision: 'decline' })} />
                        <Button label="Accept" small onPress={() => respond.mutate({ id: r.id, decision: 'accept' })} />
                      </Row>
                    </Appear>
                  ))}
                </Card>
              </Section>
              </Appear>
            ) : null}
            <Section title="Friends" style={f.incoming.length === 0 ? { marginTop: 0 } : undefined}>
              {f.friends.length === 0 ? <EmptyState icon="users" title="No friends yet" body="Search for a climber by name. Friends can share challenges and appear on your friends leaderboard." /> : <Card style={{ paddingVertical: space.xs }}>{f.friends.map((r) => <PlayerRow key={r.id} player={r.player} />)}</Card>}
            </Section>
            {f.outgoing.length > 0 ? <Section title="Sent"><Card style={{ paddingVertical: space.xs }}>{f.outgoing.map((r) => <PlayerRow key={r.id} player={r.player} right={<T variant="tiny">Pending</T>} />)}</Card></Section> : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
