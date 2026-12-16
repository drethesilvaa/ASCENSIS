import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { newestFriendSession, useFeedSeen } from '@/stores/feedSeen';
import { Pressable, ScrollView, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useActivityTags, useApiMutation, useChallenges, useFeed, useFriends, useGames, useMyGuilds, useRivalries, useSuggestedGuilds } from '@/api/hooks';
import type { ChallengeSummary, FeedItem, PlayerCard, RivalryView } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { GuildEmblem, GuildListCard } from '@/components/game/Guild';
import { formatRivalryScore, rivalryStatusLabel } from '@/components/game/Rivalry';
import { ActivityPost } from '@/components/game/ActivityPost';
import { DailyPost } from '@/components/game/DailyPost';
import { TestPost } from '@/components/game/TestPost';
import { playDailyGame, PuzzlesToday, usePuzzleDare } from '@/components/game/MindCards';
import { TodayCard } from '@/components/game/SocialToday';
import { Button, Card, Dotted, Icon, ListItem, Notice, ProgressBar, Row, Screen, Section, Segmented, T, type IconName } from '@/components/ui';
import { colors, space } from '@/theme';
import { copy } from '@/edition';
import { tr, trMaybe } from '@/lib/i18n';
import { timingLabel } from '@/lib/challenges';
import { buildTodayInput, isNewFriendActivity, pickToday, segmentDots, type SocialSegment, type TodayInput } from '@/lib/socialToday';
import { useSocialSegment } from '@/stores/socialSegment';

/**
 * The Social tab: one "Today" card with the thing to look at first, then three short views, so no
 * single scroll holds everything. Friends (your people, requests and their activity), Compete
 * (rivalries, challenges, guilds) and Play (today's puzzles). A dot on a segment means someone is
 * waiting on you there. Sections with nothing to show stay out of the way.
 */
export default function Realm() {
  const guild = useMyGuilds();
  const suggested = useSuggestedGuilds(!!guild.data && guild.data.guilds.length === 0);
  const rivalries = useRivalries();
  const challenges = useChallenges();
  const friends = useFriends();
  const tags = useActivityTags();
  const feed = useFeed(3);
  const games = useGames();
  const dare = usePuzzleDare();
  const client = useQueryClient();
  const segment = useSocialSegment((s) => s.segment);
  const setSegment = useSocialSegment((s) => s.setSegment);
  // Read once and again on pull-to-refresh, so what counts as fresh does not shift while the screen is open.
  const [now, setNow] = useState(() => Date.now());
  // Seeing the Friends segment clears the "new" dot for the friend sessions on screen; it stays while another segment is open.
  const newest = newestFriendSession(feed.data?.pages[0]?.items);
  const seenAt = useFeedSeen((s) => s.seenAt);
  useFocusEffect(useCallback(() => { if (segment === 'friends') useFeedSeen.getState().markSeen(newest); }, [newest, segment]));
  const streak = games.data?.streak;
  const feedItems = feed.data?.pages[0]?.items;

  const todayInput = useMemo<TodayInput>(() => buildTodayInput({
    incomingFriends: friends.data?.incoming,
    incomingRivalries: rivalries.data?.incoming,
    activeRivalries: rivalries.data?.active,
    challengeInvitations: challenges.data?.invitations,
    taggedWorkouts: tags.data?.items.length,
    dare,
    feedItems,
    now,
  }), [friends.data, rivalries.data, challenges.data, tags.data, dare, feedItems, now]);
  const today = useMemo(() => pickToday(todayInput), [todayInput]);
  const newFriendActivity = isNewFriendActivity(seenAt, newest);
  const dots = useMemo(() => segmentDots(todayInput, { newFriendActivity }), [todayInput, newFriendActivity]);
  const caughtUp = friends.isSuccess && rivalries.isSuccess && challenges.isSuccess && tags.isSuccess && games.isSuccess;
  const hasFriends = !!friends.data?.friends.length;

  return (
    <Screen
      title={copy.realmTitle}
      subtitle={copy.realmSubtitle}
      bottomInset={space.md}
      refreshing={guild.isRefetching || friends.isRefetching}
      onRefresh={() => { setNow(Date.now()); void guild.refetch(); void rivalries.refetch(); void challenges.refetch(); void friends.refetch(); void tags.refetch(); void feed.refetch(); void client.invalidateQueries({ queryKey: ['games'] }); }}>
      <TodayCard
        today={today}
        hasFriends={hasFriends}
        caughtUp={caughtUp}
        onShowSegment={setSegment}
        onPlay={(gameKey) => { const game = games.data?.games.find((g) => g.key === gameKey); if (game) playDailyGame(game); else router.push('/games'); }}
      />

      <Segmented
        value={segment}
        onChange={setSegment}
        options={[
          { value: 'friends', label: 'Friends', dot: dots.friends },
          { value: 'compete', label: 'Compete', dot: dots.compete },
          { value: 'play', label: 'Play', dot: dots.play },
        ]}
      />

      {segment === 'friends' ? (
        <>
          <Section title="Friends" action={friends.data?.friends.length ? 'See all' : undefined} onAction={() => router.push('/friends')}>
            {friends.data?.friends.length ? (
              <Card style={{ paddingHorizontal: 0 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.lg }}>
                  {friends.data.friends.slice(0, 12).map(({ player }) => <FriendBubble key={player.userId} player={player} />)}
                  <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Find friends')} onPress={() => router.push('/friends')} style={({ pressed }) => ({ alignItems: 'center', width: 60, opacity: pressed ? 0.7 : 1 })}>
                    <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised }}>
                      <Icon name="plus" color={colors.textMuted} />
                    </View>
                    <T variant="tiny" center style={{ marginTop: space.xs }}>Add</T>
                  </Pressable>
                </ScrollView>
              </Card>
            ) : friends.data ? (
              <Card onPress={() => router.push('/friends')} label="Find friends">
                <Row>
                  <Icon name="users" color={colors.gold} />
                  <View style={{ flex: 1 }}>
                    <T variant="heading">Find your friends</T>
                    <T variant="small">Tag them in workouts, give kudos and compare daily puzzles.</T>
                  </View>
                  <Icon name="chevronRight" size={16} color={colors.textFaint} />
                </Row>
              </Card>
            ) : null}
          </Section>

          <WaitingForYou segment="friends" friendRequests={friends.data?.incoming ?? []} rivalries={[]} invitations={[]} taggedWorkouts={tags.data?.items.length ?? 0} />

          <FriendsActivity items={feedItems} hasMore={!!feed.data?.pages[0]?.nextCursor} hasFriends={hasFriends} />
        </>
      ) : null}

      {segment === 'compete' ? (
        <>
          <WaitingForYou segment="compete" friendRequests={[]} rivalries={rivalries.data?.incoming ?? []} invitations={challenges.data?.invitations ?? []} taggedWorkouts={0} />

          <ActiveContests rivalries={rivalries.data?.active ?? []} challenges={(challenges.data?.active ?? []).filter((c) => c.state !== 'ended')} loaded={!!rivalries.data && !!challenges.data} />

          {guild.data?.guilds.length ? (
            <Section title={guild.data.guilds.length > 1 ? 'Guilds' : 'Guild'} action="All guilds" onAction={() => router.push('/guilds')}>
              <Card style={{ paddingVertical: space.xs }}>
                {guild.data.guilds.map((g, i) => (
                  <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={trMaybe(`Guild ${g.name}`)} onPress={() => router.push(`/guilds/${g.id}`)} style={({ pressed }) => ({ paddingVertical: space.sm, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
                    <Row>
                      <GuildEmblem emblem={g.emblem} photoUrl={g.photoUrl} frame={g.frame} size={36} />
                      <View style={{ flex: 1 }}>
                        <T variant="bodyStrong">{g.name} <T variant="small" color={colors.lume}>[{g.tag}]</T></T>
                        <T variant="tiny">{g.week && g.week.members >= 2 ? `${g.week.trained} of ${g.week.members} trained this week${g.streakWeeks ? ` · ${g.streakWeeks}-week streak` : ''}` : `Level ${g.level} · ${g.members} members · #${g.position} ${copy.inTheRealm}`}</T>
                      </View>
                      <Icon name="chevronRight" size={16} color={colors.textFaint} />
                    </Row>
                  </Pressable>
                ))}
              </Card>
            </Section>
          ) : suggested.data?.guilds.length ? (
            <Section title="Guilds for you" action="All guilds" onAction={() => router.push('/guilds')}>
              {suggested.data.guilds.slice(0, 2).map((g) => <GuildListCard key={g.id} g={g} />)}
            </Section>
          ) : null}

          <Section title="More">
            <Card style={{ paddingVertical: space.xs }}>
              <Explore icon="flag" title="Challenges" detail={challenges.data?.discover.length ? `${challenges.data.discover.length} open to join` : 'Set a goal alone or with others'} onPress={() => router.push('/challenges')} />
              <Explore icon="swords" title="Rivalries" detail={rivalries.data ? `Record ${rivalries.data.record.won}W ${rivalries.data.record.lost}L ${rivalries.data.record.drawn}D` : 'One athlete, one measure'} onPress={() => router.push('/rivalries')} />
              <Explore icon="trophy" title="Leaderboards" detail="Your bracket, and progress against yourself" onPress={() => router.push('/leaderboards')} />
              {guild.data && guild.data.guilds.length === 0 ? <Explore icon="banner" title="Guilds" detail="Train with a group and take on guild quests" onPress={() => router.push('/guilds')} /> : null}
              <Explore icon="flag" title="Organisations" detail="Clubs, teams, schools and companies" onPress={() => router.push('/organisations')} />
              <Explore icon="ruler" title="Coaching" detail="Coaches and the athletes you coach" onPress={() => router.push('/coaching')} />
              <Explore icon="star" title={copy.heroesTitle} detail="Compare your attributes with elite archetypes" onPress={() => router.push('/heroes')} />
              <Explore icon="book" title={copy.codexTile} detail={copy.codexDetail} onPress={() => router.push('/lore')} />
            </Card>
          </Section>
        </>
      ) : null}

      {segment === 'play' ? (
        <>
          <WaitingForYou segment="play" friendRequests={[]} rivalries={[]} invitations={[]} taggedWorkouts={0} />
          <PuzzlesToday />
          <Section title="More">
            <Card style={{ paddingVertical: space.xs }}>
              <Explore icon="puzzle" title="Games" detail={streak && streak.current > 0 ? `${streak.current}-day streak · Sudoku and Math Sprint` : 'Sudoku and Math Sprint, daily with friends'} onPress={() => router.push('/games')} />
            </Card>
          </Section>
        </>
      ) : null}
    </Screen>
  );
}

/** The latest few sessions from friends, with kudos; the full feed is one tap away. */
function FriendsActivity({ items, hasMore, hasFriends }: { items: FeedItem[] | undefined; hasMore: boolean; hasFriends: boolean }) {
  // No friends yet: the Friends section above already invites them to find some.
  if (!items || !hasFriends) return null;
  return (
    <Section title="Friends’ activity" action={items.length ? 'See all' : undefined} onAction={() => router.push('/feed')}>
      {items.length === 0 ? (
        <Card><T variant="small">Quiet for now. When your friends log a workout, it shows up here for kudos.</T></Card>
      ) : (
        <>
          {items.map((item) => (item.kind === 'daily' ? <DailyPost key={item.id} item={item} /> : item.kind === 'test' ? <TestPost key={item.id} item={item} /> : <ActivityPost key={item.id} item={item} player={item.player} canReact onPress={() => router.push(`/sessions/${item.id}?userId=${item.player.userId}`)} />))}
          {hasMore ? <Button label="See more" variant="ghost" small onPress={() => router.push('/feed')} style={{ alignSelf: 'center' }} /> : null}
        </>
      )}
    </Section>
  );
}

function Explore({ icon, title, detail, onPress }: { icon: IconName; title: string; detail: string; onPress: () => void }) {
  return <ListItem icon={icon} title={title} detail={detail} onPress={onPress} right={<Icon name="chevronRight" size={16} color={colors.textFaint} />} />;
}

function FriendBubble({ player }: { player: PlayerCard }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${player.name}`)} onPress={() => router.push(`/players/${player.userId}`)} style={({ pressed }) => ({ alignItems: 'center', width: 60, opacity: pressed ? 0.7 : 1 })}>
      <Avatar photoUrl={player.photoUrl} size={52} label={`${player.name}'s profile photo`} />
      <T variant="tiny" center numberOfLines={1} style={{ marginTop: space.xs, width: 60 }}>{player.name}</T>
    </Pressable>
  );
}

/**
 * Everything another person is waiting on you for. Friend requests, rivalry
 * challenges and challenge invites can be answered right here (tap the row to
 * read the details first); tagged workouts open their own screen. Hidden when
 * there is nothing.
 */
function WaitingForYou({ segment, friendRequests, rivalries, invitations, taggedWorkouts }: {
  segment: SocialSegment;
  friendRequests: { id: string; player: PlayerCard }[];
  rivalries: RivalryView[];
  invitations: ChallengeSummary[];
  taggedWorkouts: number;
}) {
  const respond = useApiMutation<{ id: string; decision: 'accept' | 'decline' }>(({ id, decision }) => ({ path: `/friends/requests/${id}/${decision}`, method: 'POST' }));
  const answerRivalry = useApiMutation<{ id: string; decision: 'accept' | 'decline' }>(({ id, decision }) => ({ path: `/rivalries/${id}/${decision}`, method: 'POST' }));
  const answerChallenge = useApiMutation<{ id: string; decision: 'join' | 'leave' }>(({ id, decision }) => ({ path: `/challenges/${id}/${decision}`, method: 'POST' }));
  const dare = usePuzzleDare();
  const showDare = segment === 'play' && dare;
  const error = respond.error ?? answerRivalry.error ?? answerChallenge.error;
  const total = friendRequests.length + rivalries.length + invitations.length + taggedWorkouts + (showDare ? 1 : 0);
  if (total === 0) return null;

  return (
    <Section title="Waiting for you">
      <Card style={{ paddingVertical: space.xs }}>
        {error ? <View style={{ paddingTop: space.sm }}><Notice tone="danger">{errorMessage(error)}</Notice></View> : null}
        {friendRequests.map((r) => (
          <Row key={r.id} style={{ paddingVertical: space.sm }}>
            <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${r.player.name}`)} onPress={() => router.push(`/players/${r.player.userId}`)}>
              <Avatar photoUrl={r.player.photoUrl} size={36} label={`${r.player.name}'s profile photo`} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={1}>{r.player.name}</T>
              <T variant="tiny">Wants to be friends</T>
            </View>
            <Button label="Decline" variant="ghost" small disabled={respond.isPending} onPress={() => respond.mutate({ id: r.id, decision: 'decline' })} />
            <Button label="Accept" small disabled={respond.isPending} onPress={() => respond.mutate({ id: r.id, decision: 'accept' })} />
          </Row>
        ))}
        {taggedWorkouts > 0 ? (
          <ListItem icon="users" color={colors.gold} title={taggedWorkouts === 1 ? 'A friend tagged you in a workout' : `${taggedWorkouts} tagged workouts`} detail="Add it to your log?" onPress={() => router.push('/activity-tags')} right={<Icon name="chevronRight" size={16} color={colors.textFaint} />} />
        ) : null}
        {rivalries.map((r) => (
          <Row key={r.id} style={{ paddingVertical: space.sm }}>
            <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open rivalry with ${r.rival?.name ?? 'rival'}`)} onPress={() => router.push(`/rivalries/${r.id}`)} style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.7 : 1 })}>
              <Icon name="swords" color={colors.gold} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" numberOfLines={1}>{`${r.rival?.name ?? 'Someone'} challenged you`}</T>
                <T variant="tiny" numberOfLines={1}>{`${r.metricName} · ${r.durationDays} days`}</T>
              </View>
            </Pressable>
            <Button label="Decline" variant="ghost" small disabled={answerRivalry.isPending} onPress={() => answerRivalry.mutate({ id: r.id, decision: 'decline' })} />
            <Button label="Accept" small disabled={answerRivalry.isPending} loading={answerRivalry.isPending && answerRivalry.variables?.id === r.id && answerRivalry.variables.decision === 'accept'} onPress={() => (r.shareValues ? router.push(`/rivalries/${r.id}`) : answerRivalry.mutate({ id: r.id, decision: 'accept' }))} />
          </Row>
        ))}
        {invitations.map((c) => (
          <Row key={c.id} style={{ paddingVertical: space.sm }}>
            <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open challenge ${c.title}`)} onPress={() => router.push(`/challenges/${c.id}`)} style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.7 : 1 })}>
              <Icon name="flag" color={colors.gold} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" numberOfLines={1}>{c.title}</T>
                <T variant="tiny" numberOfLines={1}>{`Challenge invite · ${c.participants} taking part`}</T>
              </View>
            </Pressable>
            <Button label="Decline" variant="ghost" small disabled={answerChallenge.isPending} onPress={() => answerChallenge.mutate({ id: c.id, decision: 'leave' })} />
            <Button label="Accept" small disabled={answerChallenge.isPending} loading={answerChallenge.isPending && answerChallenge.variables?.id === c.id && answerChallenge.variables.decision === 'join'} onPress={() => answerChallenge.mutate({ id: c.id, decision: 'join' })} />
          </Row>
        ))}
        {showDare ? (
          <Row style={{ paddingVertical: space.sm }}>
            <Icon name="puzzle" color={colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={2}>{dare.title}</T>
              <T variant="tiny">Can you beat that?</T>
            </View>
            <Button label="Play" small onPress={() => playDailyGame(dare.game)} />
          </Row>
        ) : null}
      </Card>
    </Section>
  );
}

/** The rivalries and challenges you are in right now, with where you stand. */
function ActiveContests({ rivalries, challenges, loaded }: { rivalries: RivalryView[]; challenges: ChallengeSummary[]; loaded: boolean }) {
  if (!loaded) return null;
  if (rivalries.length === 0 && challenges.length === 0) {
    return (
      <Section title="Active">
        <Card>
          <T variant="small">You’re not in a rivalry or challenge right now.</T>
          <Row gap={space.sm} style={{ marginTop: space.md }}>
            <Button label="Find a challenge" icon="flag" variant="secondary" small onPress={() => router.push('/challenges')} style={{ flex: 1 }} />
            <Button label="Start a rivalry" icon="swords" variant="secondary" small onPress={() => router.push('/rivalries')} style={{ flex: 1 }} />
          </Row>
        </Card>
      </Section>
    );
  }
  return (
    <Section title="Active">
      {rivalries.map((r) => {
        const leading = r.myScore > r.rivalScore ? 'You lead' : r.myScore < r.rivalScore ? `${r.rival?.name ?? 'Rival'} leads` : 'All square';
        return (
          <Card key={r.id} onPress={() => router.push(`/rivalries/${r.id}`)} label={r.rival ? `Rivalry with ${r.rival.name}` : 'Rivalry'} style={{ marginBottom: space.sm }}>
            <Row>
              <Icon name="swords" color={colors.gold} />
              <View style={{ flex: 1 }}>
                <T variant="heading" numberOfLines={1}>vs {r.rival?.name ?? 'Rival'}</T>
                <T variant="tiny">{`${tr(r.metricName)} · ${tr(rivalryStatusLabel(r))}`}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T variant="numberSmall" style={{ fontVariant: ['tabular-nums'] }}>{r.notStarted ? '—' : `${tr(formatRivalryScore(r, r.myScore))} – ${tr(formatRivalryScore(r, r.rivalScore))}`}</T>
                <T variant="tiny" color={r.myScore > r.rivalScore ? colors.success : colors.textMuted}>{leading}</T>
              </View>
            </Row>
          </Card>
        );
      })}
      {challenges.map((c) => (
        <Card key={c.id} onPress={() => router.push(`/challenges/${c.id}`)} label={c.title} style={{ marginBottom: space.sm }}>
          <Row>
            <Icon name="flag" color={c.myStatus === 'completed' ? colors.success : colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="heading" numberOfLines={1}>{c.title}</T>
              <T variant="tiny"><Dotted parts={[c.myStatus === 'completed' ? 'Completed' : timingLabel(c.state, c.startsOn, c.endsOn), `${c.participants} taking part`]} /></T>
            </View>
            <T variant="small" color={colors.text}>{Math.min(100, Math.round((c.myProgress / Math.max(1, c.target)) * 100))}%</T>
          </Row>
          <View style={{ marginTop: space.sm }}>
            <ProgressBar value={Math.min(c.myProgress, c.target)} max={Math.max(1, c.target)} color={c.myStatus === 'completed' ? colors.success : colors.gold} />
          </View>
        </Card>
      ))}
    </Section>
  );
}
