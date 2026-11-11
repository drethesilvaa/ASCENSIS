import { router } from 'expo-router';
import { View } from 'react-native';
import { useChallenges, useFriends, useMyGuild, useRivalries } from '@/api/hooks';
import { Emblem } from '@/components/art/Crest';
import { HeroAction } from '@/components/art/HeroAction';
import { WorldBanner } from '@/components/art/WorldBanner';
import { Card, Icon, Pill, ProgressBar, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';

function Tile({ icon, title, detail, onPress, badge }: { icon: IconName; title: string; detail: string; onPress: () => void; badge?: string }) {
  return (
    <Card onPress={onPress} style={{ marginBottom: space.md }} label={title}>
      <Row>
        <Icon name={icon} color={colors.gold} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{title}</T>
          <T variant="small">{detail}</T>
        </View>
        {badge ? <Pill label={badge} color={colors.gold} /> : null}
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
    </Card>
  );
}

export default function Realm() {
  const guild = useMyGuild();
  const rivalries = useRivalries();
  const challenges = useChallenges();
  const friends = useFriends();
  const g = guild.data?.guild;

  return (
    <Screen
      title="The Realm"
      subtitle="Ilvaren is full of other climbers. Travel with some. Test yourself against others."
      bottomInset={space.md}
      refreshing={guild.isRefetching}
      onRefresh={() => { void guild.refetch(); void rivalries.refetch(); void challenges.refetch(); void friends.refetch(); }}>
      <WorldBanner screen="realm" />
      <Card style={{ minHeight: 112, overflow: 'hidden', marginTop: space.sm, marginBottom: space.lg }}>
        <HeroAction heroKey="tavi" size={138} style={{ position: 'absolute', right: -4, bottom: -26 }} />
        <View style={{ width: '62%' }}>
          <T variant="heading" color={colors.lume}>The realm is alive.</T>
          <T variant="small">Find people moving in the same direction.</T>
        </View>
      </Card>
      <Section title="Guild" style={{ marginTop: space.sm }}>
        {g ? (
          <Card onPress={() => router.push(`/guilds/${g.id}`)} label={`Guild ${g.name}`}>
            <Row>
              <Emblem sigil={g.emblem.sigil} color={g.emblem.color} />
              <View style={{ flex: 1 }}>
                <T variant="heading">{g.name} <T variant="small" color={colors.lume}>[{g.tag}]</T></T>
                <T variant="small">Level {g.level} · {guild.data?.members.length} members · #{g.position} in the realm</T>
              </View>
              <Icon name="chevronRight" size={16} color={colors.textFaint} />
            </Row>
            <View style={{ marginTop: space.md }}>
              <ProgressBar value={g.xp} max={g.nextLevelXp} color={colors.lume} />
              <T variant="tiny" style={{ marginTop: space.xs }}>{formatNumber(g.xp)} / {formatNumber(g.nextLevelXp)} guild XP</T>
            </View>
          </Card>
        ) : (
          <Tile icon="banner" title="Find a guild" detail="Climb together, take on weekly guild quests, and answer for each other." onPress={() => router.push('/guilds')} />
        )}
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
          detail={challenges.data ? `${challenges.data.active.length} active · ${challenges.data.discover.length} open to join` : 'Personal, friends, guild and realm-wide.'}
          badge={challenges.data?.invitations.length ? `${challenges.data.invitations.length} invite${challenges.data.invitations.length === 1 ? '' : 's'}` : undefined}
          onPress={() => router.push('/challenges')}
        />
        <Tile icon="trophy" title="Leaderboards" detail="Ranked within your bracket, on current capability — and on progress against yourself." onPress={() => router.push('/leaderboards')} />
      </Section>

      <Section title="The world">
        <Tile icon="users" title="Friends" detail={friends.data ? `${friends.data.friends.length} friend${friends.data.friends.length === 1 ? '' : 's'}` : 'Find other climbers by name.'} badge={friends.data?.incoming.length ? `${friends.data.incoming.length} request${friends.data.incoming.length === 1 ? '' : 's'}` : undefined} onPress={() => router.push('/friends')} />
        <Tile icon="star" title="Heroes of Ilvaren" detail="Six legends to measure yourself against, attribute by attribute." onPress={() => router.push('/heroes')} />
        <Tile icon="book" title="Codex" detail="The story so far, and what is known of the Lume." onPress={() => router.push('/lore')} />
      </Section>
    </Screen>
  );
}
