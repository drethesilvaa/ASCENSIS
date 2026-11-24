import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useGuild, useGuildLeague, useGuilds } from '@/api/hooks';
import type { GuildSummary } from '@/api/types';
import { GuildEmblem, GuildListCard } from '@/components/game/Guild';
import { Async, Button, Card, EmptyState, Field, Icon, Notice, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/**
 * Challenge another guild. Guilds from your own league come first: similar
 * level, a fair fight. Scores are XP per member, so size does not decide it.
 */
export default function NewDuel() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guild = useGuild(id);
  const tier = guild.data?.guild?.league?.tier;
  const league = useGuildLeague(tier);
  const [q, setQ] = useState('');
  const search = useGuilds({ q: q.trim().length >= 2 ? q.trim() : undefined, sort: 'active' });
  const [target, setTarget] = useState<GuildSummary | null>(null);
  const [days, setDays] = useState<'7' | '14'>('7');
  const send = useApiMutation<void>(() => ({ path: `/guilds/${id}/duels`, method: 'POST', body: { opponentId: target!.id, durationDays: Number(days) } }));

  const minMembers = league.data?.minMembers ?? 3;
  const pick = (list: GuildSummary[]) => list.filter((g) => g.id !== id && g.members >= minMembers);
  const sameLeague = pick(league.data?.guilds ?? []);
  const others = pick(search.data?.guilds ?? []).filter((g) => !sameLeague.some((s) => s.id === g.id));

  if (target) {
    return (
      <Screen title="Challenge" back footer={<Button label={`Send challenge to ${target.name}`} loading={send.isPending} onPress={() => send.mutate(undefined, { onSuccess: () => router.back() })} />}>
        {send.error ? <Notice tone="danger">{errorMessage(send.error)}</Notice> : null}
        <Card style={{ alignItems: 'center' }}>
          <Row gap={space.xl}>
            {guild.data?.guild ? <GuildEmblem emblem={guild.data.guild.emblem} photoUrl={guild.data.guild.photoUrl} frame={guild.data.guild.frame} size={64} /> : null}
            <Icon name="swords" color={colors.gold} size={28} />
            <GuildEmblem emblem={target.emblem} photoUrl={target.photoUrl} frame={target.frame} size={64} />
          </Row>
          <T variant="title" center style={{ marginTop: space.md }}>{guild.data?.guild?.name} vs {target.name}</T>
          <T variant="small" center style={{ marginTop: space.xs }}>Their leaders and officers can accept or decline within three days. It starts the day after they accept.</T>
        </Card>
        <Section title="Length">
          <Segmented<'7' | '14'> value={days} onChange={setDays} options={[{ value: '7', label: 'One week' }, { value: '14', label: 'Two weeks' }]} />
        </Section>
        <Section title="How it’s scored">
          <Card>
            <T variant="small">Each guild’s XP during the duel, divided by its members (at least 5). Everyone’s training counts; nobody has to do anything special. Members who earned XP get 120 XP for a win, 80 for a draw and 40 for taking part.</T>
          </Card>
        </Section>
        <Button label="Pick another guild" variant="ghost" onPress={() => setTarget(null)} style={{ marginTop: space.lg }} />
      </Screen>
    );
  }

  return (
    <Screen title="Challenge a guild" subtitle={`Both guilds need at least ${minMembers} members.`} back>
      <Field label="Search" value={q} onChangeText={setQ} placeholder={trMaybe('Guild name or tag')} autoCorrect={false} />
      {sameLeague.length && q.trim().length < 2 ? (
        <Section title={`In your league · ${league.data?.league.name ?? ''}`} style={{ marginTop: 0 }}>
          {sameLeague.map((g) => <GuildListCard key={g.id} g={g} right={<Button small label="Pick" onPress={() => setTarget(g)} />} />)}
        </Section>
      ) : null}
      <Section title={q.trim().length >= 2 ? 'Results' : 'Other active guilds'}>
        <Async query={search}>
          {() => (others.length === 0 ? <EmptyState icon="swords" title="No guild to challenge" body="Try another name." /> : <View>{others.map((g) => <GuildListCard key={g.id} g={g} right={<Button small label="Pick" onPress={() => setTarget(g)} />} />)}</View>)}
        </Async>
      </Section>
    </Screen>
  );
}
