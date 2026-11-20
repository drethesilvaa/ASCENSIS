import { router } from 'expo-router';
import { View } from 'react-native';
import { useChallenges, useFriends, useMyGuilds, useRivalries } from '@/api/hooks';
import { Emblem } from '@/components/art/Crest';
import { HeroAction } from '@/components/art/HeroAction';
import { WorldBanner } from '@/components/art/WorldBanner';
import { Button, Card, Icon, Pill, ProgressBar, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

function Tile({ icon, title, detail, onPress, badge }: { icon: IconName; title: string; detail: string; onPress: () => void; badge?: string }) {
  return (
    <Card onPress={onPress} style={{ marginBottom: space.md, minHeight: 124, justifyContent: 'space-between' }} label={title}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Icon name={icon} color={colors.gold} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          {badge ? <Pill label={badge} color={colors.gold} /> : null}
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </View>
      </Row>
      <View style={{ marginTop: space.lg }}>
        <T variant="heading">{title}</T>
        <T variant="small">{detail}</T>
      </View>
    </Card>
  );
}

export default function Realm() {
  const guild = useMyGuilds();
  const rivalries = useRivalries();
  const challenges = useChallenges();
  const friends = useFriends();

  return (
    <Screen
      title={copy.realmTitle}
      subtitle={copy.realmSubtitle}
      bottomInset={space.md}
      refreshing={guild.isRefetching}
      onRefresh={() => { void guild.refetch(); void rivalries.refetch(); void challenges.refetch(); void friends.refetch(); }}>
      <WorldBanner screen="realm" />
      <Section title={(guild.data?.guilds.length ?? 0) > 1 ? 'Guilds' : 'Guild'} style={{ marginTop: space.sm }}>
        {guild.data?.guilds.length ? guild.data.guilds.map((g) => (
          <Card key={g.id} onPress={() => router.push(`/guilds/${g.id}`)} label={`Guild ${g.name}`} style={{ marginBottom: space.sm }}>
            <Row>
              <Emblem sigil={g.emblem.sigil} color={g.emblem.color} />
              <View style={{ flex: 1 }}>
                <T variant="heading">{g.name} <T variant="small" color={colors.lume}>[{g.tag}]</T></T>
                <T variant="small">Level {g.level} · {g.members} members · #{g.position} {copy.inTheRealm}</T>
              </View>
              <Icon name="chevronRight" size={16} color={colors.textFaint} />
            </Row>
            <View style={{ marginTop: space.md }}>
              <ProgressBar value={g.xp} max={g.nextLevelXp} color={colors.lume} />
              <T variant="tiny" style={{ marginTop: space.xs }}>{formatNumber(g.xp)} / {formatNumber(g.nextLevelXp)} guild XP</T>
            </View>
          </Card>
        )) : (
          <Tile icon="banner" title="Find a guild" detail="Climb together, take on weekly guild quests, and answer for each other." onPress={() => router.push('/guilds')} />
        )}
        {guild.data?.guilds.length ? <Button label="Browse guilds" variant="ghost" small onPress={() => router.push('/guilds')} style={{ alignSelf: 'flex-start' }} /> : null}
      </Section>

      <Section title="Compete">
        <Tile
          icon="swords"
          title="Rivalries"
          detail={rivalries.data ? `${rivalries.data.active.length} active · ${rivalries.data.record.won}W ${rivalries.data.record.lost}L ${rivalries.data.record.drawn}D` : 'One athlete, one measure, a fixed number of days.'}
          badge={rivalries.data?.incoming.length ? `${rivalries.data.incoming.length} new` : undefined}
          onPress={() => router.push('/rivalries')}
        />
        <Tile
          icon="flag"
          title="Challenges"
          detail={challenges.data ? `${challenges.data.active.length} active · ${challenges.data.discover.length} open to join` : 'Personal, friends, guild and open to all.'}
          badge={challenges.data?.invitations.length ? `${challenges.data.invitations.length} invite${challenges.data.invitations.length === 1 ? '' : 's'}` : undefined}
          onPress={() => router.push('/challenges')}
        />
        <Tile icon="trophy" title="Leaderboards" detail="Ranked within your bracket, on current capability — and on progress against yourself." onPress={() => router.push('/leaderboards')} />
      </Section>

      <Section title="Mind">
        <Tile icon="eye" title="Games" detail="Sudoku, Math Sprint and daily puzzles with friends. Builds Logic, Speed and Focus." onPress={() => router.push('/games')} />
      </Section>

      <Section title="The world">
        <Tile icon="flag" title="Organisations" detail="Clubs, teams, schools and companies: shared challenges and group totals." onPress={() => router.push('/organisations')} />
        <Tile icon="ruler" title="Coaching" detail="Coaches who verify your competition results, and athletes you coach." onPress={() => router.push('/coaching')} />
        <Tile icon="users" title="Friends" detail={friends.data ? `${friends.data.friends.length} friend${friends.data.friends.length === 1 ? '' : 's'}` : 'Find other climbers by name.'} badge={friends.data?.incoming.length ? `${friends.data.incoming.length} request${friends.data.incoming.length === 1 ? '' : 's'}` : undefined} onPress={() => router.push('/friends')} />
        <Tile icon="star" title={copy.heroesTitle} detail={copy.heroesTile} onPress={() => router.push('/heroes')} />
        <Tile icon="book" title={copy.codexTile} detail={copy.codexDetail} onPress={() => router.push('/lore')} />
      </Section>
    </Screen>
  );
}
