import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useGuilds, useMyGuild } from '@/api/hooks';
import { Emblem } from '@/components/art/Crest';
import { Async, Button, Card, EmptyState, Field, Icon, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';

export default function Guilds() {
  const [q, setQ] = useState('');
  const guilds = useGuilds(q.trim().length >= 2 ? q.trim() : undefined);
  const mine = useMyGuild();

  return (
    <Screen title="Guilds" subtitle="Ranked by guild progression — the XP members have earned since joining." back refreshing={guilds.isRefetching} onRefresh={() => void guilds.refetch()}>
      {mine.data?.guild ? (
        <Card onPress={() => router.push(`/guilds/${mine.data!.guild!.id}`)} accent={colors.goldDeep} style={{ marginBottom: space.lg }}>
          <Row><Emblem sigil={mine.data.guild.emblem.sigil} color={mine.data.guild.emblem.color} /><View style={{ flex: 1 }}><T variant="label" color={colors.gold}>Your guild</T><T variant="heading">{mine.data.guild.name}</T></View><Icon name="chevronRight" size={16} color={colors.textFaint} /></Row>
        </Card>
      ) : (
        <Button label="Found a guild" icon="plus" variant="secondary" onPress={() => router.push('/guilds/new')} style={{ marginBottom: space.lg }} />
      )}
      <Field label="Search" value={q} onChangeText={setQ} placeholder="Name or tag" autoCorrect={false} style={{ marginTop: space.md }} />
      <Section title="Guilds of the realm" style={{ marginTop: 0 }}>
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
