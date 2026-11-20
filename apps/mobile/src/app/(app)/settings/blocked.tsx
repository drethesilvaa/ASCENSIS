import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useSafety, useUnblock, useUnmute, type SafetyEntry } from '@/api/community';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, Notice, Row, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { space } from '@/theme';

/** Everyone you have blocked or muted. Neither list is visible to anyone else. */
export default function BlockedAndMuted() {
  const safety = useSafety();
  const unblock = useUnblock();
  const unmute = useUnmute();

  return (
    <Screen title="Blocked and muted" subtitle="Only you can see these lists. The people on them are not told." back refreshing={safety.isRefetching} onRefresh={() => void safety.refetch()}>
      {(unblock.error ?? unmute.error) ? <Notice tone="danger">{errorMessage(unblock.error ?? unmute.error)}</Notice> : null}
      <Async query={safety}>
        {({ blocked, muted }) => (
          <>
            <Section title="Blocked" style={{ marginTop: 0 }}>
              <T variant="small" style={{ marginBottom: space.sm }}>You and these athletes cannot see each other, send friend requests or start rivalries.</T>
              <List entries={blocked} empty="You have not blocked anyone." action="Unblock" busy={unblock.isPending} onAction={(id) => unblock.mutate(id)} />
            </Section>
            <Section title="Muted">
              <T variant="small" style={{ marginBottom: space.sm }}>You get no notifications from these athletes. Everything else works as usual.</T>
              <List entries={muted} empty="You have not muted anyone." action="Unmute" busy={unmute.isPending} onAction={(id) => unmute.mutate(id)} />
            </Section>
            <T variant="tiny" center style={{ marginTop: space.lg }}>To block, mute or report someone, open their profile and tap ⋯ at the top.</T>
          </>
        )}
      </Async>
    </Screen>
  );
}

function List({ entries, empty, action, busy, onAction }: { entries: SafetyEntry[]; empty: string; action: string; busy: boolean; onAction: (userId: string) => void }) {
  if (entries.length === 0) return <Card><T variant="small" center>{empty}</T></Card>;
  return (
    <Card style={{ paddingVertical: space.xs }}>
      {entries.map((e) => (
        <View key={e.userId}>
          {e.player ? (
            <PlayerRow player={e.player} right={<Button label={action} variant="secondary" small disabled={busy} onPress={() => onAction(e.userId)} />} />
          ) : (
            <Row style={{ paddingVertical: space.sm, justifyContent: 'space-between' }}>
              <T variant="body">Athlete without a character</T>
              <Button label={action} variant="secondary" small disabled={busy} onPress={() => onAction(e.userId)} />
            </Row>
          )}
          <T variant="tiny" style={{ marginBottom: space.xs }}>{`Since ${formatDate(e.since, false)}`}</T>
        </View>
      ))}
    </Card>
  );
}
