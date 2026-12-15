import { getRace } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, usePlayer, usePlayerProgress } from '@/api/hooks';
import { ProgressChart, TrainingCalendar } from '@/components/profile/charts';
import { Stat } from '@/components/game';
import { ProfileView } from '@/components/game/ProfileView';
import { SafetyMenu } from '@/components/game/SafetyMenu';
import { useBjjPlayerGame, useBjjTogether } from '@/api/bjj';
import { FriendBjjGame } from '@/components/game/BjjGameCard';
import { FriendSport } from '@/components/game/SportHomeCard';
import { hubsFor } from '@/components/game/SportHub';
import type { HubSport } from '@/api/sports';
import { formatDate } from '@/lib/format';
import { Async, Button, Card, Notice, Pill, Row, Screen, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

/** Another climber's profile. Friends also see their photos and journey. */
export default function Player() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const player = usePlayer(id);
  const isFriend = player.data?.friendship?.status === 'accepted';
  const progress = usePlayerProgress(id, isFriend);
  const befriend = useApiMutation<void>(() => ({ path: '/friends/requests', method: 'POST', body: { userId: id } }));
  const unfriend = useApiMutation<void>(() => ({ path: `/friends/${id}`, method: 'DELETE' }));

  return (
    <Screen
      title={player.data?.player.name ?? 'Climber'}
      back
      right={player.data && !player.data.isMe ? <SafetyMenu userId={player.data.player.userId} name={player.data.player.name} /> : undefined}
      refreshing={player.isRefetching} onRefresh={() => void player.refetch()} glow={getRace(player.data?.player.raceKey ?? 'human')?.palette.glow}>
      <Async query={player}>
        {({ player: p, isMe, friendship, headToHead, publicSummary, joinedWith }) => (
          <ProfileView
            player={p}
            isMe={isMe}
            summary={publicSummary}
            joinedWith={joinedWith}
            actions={isMe ? (
              <Button label="Edit profile" icon="edit" variant="secondary" small onPress={() => router.push('/profile/edit')} />
            ) : (
              <>
                <Row gap={space.sm}>
                  {friendship?.status === 'accepted' ? (
                    <Button label="Friends" icon="check" variant="secondary" small loading={unfriend.isPending} onPress={() => dialog.alert(`Remove ${p.name}?`, 'You will stop seeing each other\'s photos and journey.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => unfriend.mutate() }])} style={{ flex: 1 }} />
                  ) : friendship?.status === 'pending' ? (
                    friendship.outgoing
                      ? <Button label="Requested" icon="clock" variant="secondary" small loading={unfriend.isPending} onPress={() => dialog.alert('Cancel your request?', `${p.name} will no longer see it.`, [{ text: 'Keep it', style: 'cancel' }, { text: 'Cancel request', style: 'destructive', onPress: () => unfriend.mutate() }])} style={{ flex: 1 }} />
                      : <Button label="Accept request" small loading={befriend.isPending} onPress={() => befriend.mutate()} style={{ flex: 1 }} />
                  ) : (
                    <Button label="Add friend" icon="plus" small loading={befriend.isPending} onPress={() => befriend.mutate()} style={{ flex: 1 }} />
                  )}
                  <Button label="Rivalry" icon="swords" variant="secondary" small onPress={() => router.push({ pathname: '/rivalries/new', params: { opponentId: p.userId } })} style={{ flex: 1 }} />
                </Row>
                {friendship?.status === 'accepted' ? <T variant="tiny" center style={{ marginTop: space.xs }}>Tap Friends to remove {p.name} as a friend.</T> : null}
                {(befriend.error ?? unfriend.error) ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{errorMessage(befriend.error ?? unfriend.error)}</Notice></View> : null}
              </>
            )}
            footer={!isMe ? (
              <>
                {isFriend && progress.data?.shared ? (
                  <View style={{ marginTop: space.lg, gap: space.md }}>
                    {progress.data.puzzleStreak >= 2 ? (
                      <Card>
                        <Row gap={space.sm}>
                          <T variant="body" style={{ flex: 1 }}>Daily puzzles with {p.name}</T>
                          <Pill label={`${progress.data.puzzleStreak} days together`} color={colors.gold} icon="flame" />
                        </Row>
                      </Card>
                    ) : null}
                    <ProgressChart data={progress.data} title={`${p.name}'s last 12 weeks`} />
                    <TrainingCalendar calendar={progress.data.calendar} title="Training calendar" />
                  </View>
                ) : null}
                {isFriend ? <TheirGame userId={p.userId} name={p.name} /> : null}
                {isFriend ? hubsFor((publicSummary?.activity?.disciplines ?? []).map((d) => ({ disciplineKey: d.key, isPrimary: d.primary }))).filter((h) => h !== 'bjj').map((h) => <FriendSport key={h} sport={h as HubSport} userId={p.userId} name={p.name} />) : null}
                {isFriend ? <RolledTogether userId={p.userId} name={p.name} /> : null}
                <Card style={{ marginTop: space.lg }}>
                  <T variant="label" center style={{ marginBottom: space.sm }}>Your rivalries with {p.name}</T>
                  <Row><Stat label="Won" value={headToHead.won} color={colors.gold} /><Stat label="Lost" value={headToHead.lost} /><Stat label="Drawn" value={headToHead.drawn} /></Row>
                </Card>
                {(p.guilds ?? (p.guild ? [p.guild] : [])).map((g) => <Button key={g.id} label={`Visit ${g.name}`} variant="ghost" onPress={() => router.push(`/guilds/${g.id}`)} style={{ marginTop: space.sm }} />)}
              </>
            ) : null}
          />
        )}
      </Async>
    </Screen>
  );
}

/** A friend's BJJ game, in counts and finishes. Hidden when they have no BJJ or keep their training summary private. */
function TheirGame({ userId, name }: { userId: string; name: string }) {
  const data = useBjjPlayerGame(userId).data;
  if (!data?.shared || !data.game) return null;
  return <FriendBjjGame name={name} game={data.game} belt={data.belt} />;
}

/** BJJ friends: how often you have rolled together. Counts only, never who tapped whom. */
function RolledTogether({ userId, name }: { userId: string; name: string }) {
  const together = useBjjTogether(userId).data;
  if (!together || together.sessions === 0) return null;
  return (
    <Card style={{ marginTop: space.lg }}>
      <T variant="label" center style={{ marginBottom: space.sm }}>On the mat with {name}</T>
      <Row><Stat label="Sessions" value={together.sessions} color={colors.gold} /><Stat label="Rolls" value={together.rolls} /></Row>
      {together.since ? <T variant="tiny" center style={{ marginTop: space.sm }}>Rolling together since {formatDate(together.since, false)}</T> : null}
    </Card>
  );
}
