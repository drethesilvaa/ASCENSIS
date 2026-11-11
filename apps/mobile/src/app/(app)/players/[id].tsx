import { getRace } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, usePlayer } from '@/api/hooks';
import { RankBadge } from '@/components/art/Crest';
import { Avatar } from '@/components/art/Avatar';
import { Portrait } from '@/components/art/Portrait';
import { Stat } from '@/components/game';
import { Async, Button, Card, Notice, Pill, Row, Screen, T } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';

/** Another climber's public card: game identity only. */
export default function Player() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const player = usePlayer(id);
  const befriend = useApiMutation<void>(() => ({ path: '/friends/requests', method: 'POST', body: { userId: id } }));
  const unfriend = useApiMutation<void>(() => ({ path: `/friends/${id}`, method: 'DELETE' }));

  return (
    <Screen title="Climber" back refreshing={player.isRefetching} onRefresh={() => void player.refetch()} glow={getRace(player.data?.player.raceKey ?? 'human')?.palette.glow}>
      <Async query={player}>
        {({ player: p, isMe, friendship, headToHead }) => (
          <>
            <View style={{ alignItems: 'center' }}>
              <Portrait appearance={p.appearance} raceKey={p.raceKey} size={170} />
              <Row gap={space.sm} style={{ marginTop: space.sm, justifyContent: 'center' }}>
                {p.photoUrl ? <Avatar photoUrl={p.photoUrl} size={36} label={`${p.name}'s photo`} /> : null}
                <T variant="display" center style={{ flexShrink: 1 }}>{p.name}</T>
              </Row>
              {p.title ? <T variant="lore" center>{p.title}</T> : null}
              <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap', justifyContent: 'center' }}>
                <Pill label={p.raceName} color={getRace(p.raceKey)?.palette.primary} icon="flame" />
                {p.className ? <Pill label={p.className} color={colors.textMuted} icon="sword" /> : null}
                {p.guild ? <Pill label={`${p.guild.name} [${p.guild.tag}]`} color={colors.lume} icon="banner" /> : null}
              </Row>
            </View>
            <Card style={{ marginTop: space.lg }}>
              <Row>
                <RankBadge rankKey={p.rankKey} size={64} />
                <View style={{ flex: 1 }}><T variant="heading" color={p.rankColor}>{p.rankName}</T><T variant="tiny">Level {p.level}</T></View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T variant="numberSmall">{p.overallPower !== null ? formatNumber(p.overallPower) : '—'}</T>
                  <T variant="label">Overall power</T>
                </View>
              </Row>
              {p.overallPower === null ? <T variant="tiny" style={{ marginTop: space.sm }}>Their rating is still provisional, so it is not shown.</T> : null}
            </Card>

            {!isMe ? (
              <>
                <Card style={{ marginTop: space.md }}>
                  <T variant="label" center style={{ marginBottom: space.sm }}>Your rivalries with {p.name}</T>
                  <Row><Stat label="Won" value={headToHead.won} color={colors.gold} /><Stat label="Lost" value={headToHead.lost} /><Stat label="Drawn" value={headToHead.drawn} /></Row>
                </Card>
                {(befriend.error ?? unfriend.error) ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(befriend.error ?? unfriend.error)}</Notice></View> : null}
                <View style={{ marginTop: space.lg, gap: space.sm }}>
                  <Button label="Challenge to a rivalry" icon="swords" onPress={() => router.push({ pathname: '/rivalries/new', params: { opponentId: p.userId } })} />
                  {friendship?.status === 'accepted' ? (
                    <Button label="Remove friend" variant="ghost" loading={unfriend.isPending} onPress={() => unfriend.mutate()} />
                  ) : friendship?.status === 'pending' ? (
                    friendship.outgoing ? <Button label="Friend request sent" variant="secondary" disabled onPress={() => undefined} /> : <Button label="Accept friend request" variant="secondary" loading={befriend.isPending} onPress={() => befriend.mutate()} />
                  ) : (
                    <Button label="Add friend" variant="secondary" icon="plus" loading={befriend.isPending} onPress={() => befriend.mutate()} />
                  )}
                  {p.guild ? <Button label={`Visit ${p.guild.name}`} variant="ghost" onPress={() => router.push(`/guilds/${p.guild!.id}`)} /> : null}
                </View>
              </>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
