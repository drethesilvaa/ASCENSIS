import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useGuilds, useMyGuilds } from '@/api/hooks';
import { Emblem } from '@/components/art/Crest';
import { Async, Button, Card, EmptyState, Field, Icon, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

export default function Guilds() {
  const [q, setQ] = useState('');
  const guilds = useGuilds(q.trim().length >= 2 ? q.trim() : undefined);
  const mine = useMyGuilds();
  const myGuilds = mine.data?.guilds ?? [];
  const atLimit = !!mine.data && myGuilds.length >= mine.data.limit;

  return (
    <Screen title="Guilds" subtitle="Ranked by guild progression — the XP members have earned since joining." back refreshing={guilds.isRefetching} onRefresh={() => void guilds.refetch()}>
      {myGuilds.length > 0 ? (
        <Section title={myGuilds.length === 1 ? 'Your guild' : `Your guilds · ${myGuilds.length} of ${mine.data!.limit}`} style={{ marginTop: 0 }}>
          {myGuilds.map((g) => (
            <Card key={g.id} onPress={() => router.push(`/guilds/${g.id}`)} accent={colors.goldDeep} style={{ marginBottom: space.sm }} label={g.name}>
              <Row>
                <Emblem sigil={g.emblem.sigil} color={g.emblem.color} size={40} />
                <View style={{ flex: 1 }}>
                  <T variant="heading" numberOfLines={1}>{g.name} <T variant="small" color={colors.lume}>[{g.tag}]</T></T>
                  <T variant="tiny">Level {g.level} · {g.members} member{g.members === 1 ? '' : 's'} · {g.myRole}</T>
                </View>
                <Icon name="chevronRight" size={16} color={colors.textFaint} />
              </Row>
            </Card>
          ))}
        </Section>
      ) : null}
      {atLimit ? (
        <T variant="tiny" style={{ marginBottom: space.lg }}>You are in {mine.data!.limit} guilds, the most at once. Leave one to join or found another.</T>
      ) : (
        <Button label="Found a guild" icon="plus" variant="secondary" onPress={() => router.push('/guilds/new')} style={{ marginBottom: space.lg, marginTop: myGuilds.length ? space.sm : 0 }} />
      )}
      <Field label="Search" value={q} onChangeText={setQ} placeholder="Name or tag" autoCorrect={false} style={{ marginTop: space.md }} />
      <Section title={copy.guildsOfTheRealm} style={{ marginTop: 0 }}>
        <Async query={guilds}>
          {({ guilds: list }) =>
            list.length === 0 ? (
              <EmptyState icon="banner" title={q ? 'No guild matches' : 'No guilds yet'} body={q ? 'Try another name or tag.' : 'Be the first to raise a banner.'} />
            ) : (
              <>
                {list.map((g) => (
                  <Card key={g.id} onPress={() => router.push(`/guilds/${g.id}`)} style={{ marginBottom: space.sm }} label={g.name}>
                    <Row>
                      <T variant="numberSmall" color={g.position <= 3 ? colors.gold : colors.textMuted} style={{ width: 28, textAlign: 'center' }}>{g.position}</T>
                      <Emblem sigil={g.emblem.sigil} color={g.emblem.color} size={40} />
                      <View style={{ flex: 1 }}>
                        <T variant="heading" numberOfLines={1}>{g.name} <T variant="small" color={colors.lume}>[{g.tag}]</T></T>
                        <T variant="tiny">Level {g.level} · {formatNumber(g.xp)} XP · {g.members} member{g.members === 1 ? '' : 's'}</T>
                      </View>
                      {!g.isOpen ? <Pill label="Invite only" color={colors.textMuted} icon="lock" /> : null}
                    </Row>
                  </Card>
                ))}
              </>
            )
          }
        </Async>
      </Section>
    </Screen>
  );
}
