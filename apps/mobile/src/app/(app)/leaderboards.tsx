import { LEADERBOARD_METRICS, type LeaderboardMetric } from '@ascensis/engine';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLeaderboard, useMyGuilds, useUniverses } from '@/api/hooks';
import { PlayerRow } from '@/components/game';
import { Async, Card, Chip, EmptyState, Notice, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';
import { copy } from '@/edition';
import { bracketName } from '@/lib/names';

type Scope = 'realm' | 'friends' | 'guild';

export default function Leaderboards() {
  const universes = useUniverses();
  const [metric, setMetric] = useState<LeaderboardMetric>('overall_power');
  const [scope, setScope] = useState<Scope>('realm');
  const [universe, setUniverse] = useState<string | undefined>(undefined);
  const [bracket, setBracket] = useState<string | undefined>(undefined);
  const [ageBracket, setAgeBracket] = useState<string | undefined>(undefined);
  const [discipline, setDiscipline] = useState<string | undefined>(undefined);
  const [belt, setBelt] = useState<string | undefined>(undefined);
  const myGuilds = useMyGuilds();
  const guilds = myGuilds.data?.guilds ?? [];
  const [pickedGuild, setPickedGuild] = useState<string | undefined>(undefined);
  const guildId = scope === 'guild' ? (pickedGuild ?? guilds[0]?.id) : undefined;
  const board = useLeaderboard({ metric, scope, universe, bracket, ageBracket, discipline, guildId, belt: metric === 'specialization_power' || metric === 'legacy_mastery' ? belt : undefined });

  const realm = universes.data?.universes.find((u) => (universe ? u.key === universe : u.isDefault));
  const usesDiscipline = metric === 'specialization_power' || metric === 'legacy_mastery';

  return (
    <Screen title="Leaderboards" back refreshing={board.isRefetching} onRefresh={() => void board.refetch()}>
      {/* Realm (universe) */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.md }}>
        {(universes.data?.universes ?? []).map((u) => (
          <Chip key={u.key} label={u.name} color={u.palette.primary} selected={(universe ?? universes.data?.universes.find((x) => x.isDefault)?.key) === u.key} onPress={() => { setUniverse(u.key); setDiscipline(undefined); }} />
        ))}
      </ScrollView>
      {realm ? <T variant="lore" style={{ fontSize: 15, lineHeight: 20, marginBottom: space.md }}>{realm.tagline} {realm.description}</T> : null}

      <Segmented<Scope> value={scope} onChange={setScope} options={[{ value: 'realm', label: copy.realmScope }, { value: 'friends', label: 'Friends' }, { value: 'guild', label: 'Guild' }]} />
      {scope === 'guild' && guilds.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingTop: space.md }}>
          {guilds.map((g) => <Chip key={g.id} label={`${g.name} [${g.tag}]`} selected={guildId === g.id} onPress={() => setPickedGuild(g.id)} />)}
        </ScrollView>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: space.md }}>
        {LEADERBOARD_METRICS.map((m) => <Chip key={m.key} label={m.name} selected={metric === m.key} onPress={() => setMetric(m.key)} />)}
      </ScrollView>

      <Async query={board}>
        {(b) => (
          <>
            <T variant="small">{b.metric.description}</T>
            {usesDiscipline && realm?.disciplines ? (
              <Row gap={space.sm} style={{ flexWrap: 'wrap', marginTop: space.md }}>
                {realm.disciplines.map((d) => <Chip key={d.key} label={d.name} selected={b.discipline?.key === d.key} onPress={() => { setDiscipline(d.key); setBelt(undefined); }} />)}
              </Row>
            ) : usesDiscipline && b.discipline ? (
              <T variant="label" color={colors.lume} style={{ marginTop: space.md }}>{b.discipline.name}</T>
            ) : null}
            {usesDiscipline && b.belts?.length ? (
              <View style={{ marginTop: space.md }}>
                <T variant="label" style={{ marginBottom: space.sm }}>Belt division</T>
                <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                  <Chip label="All belts" selected={!b.belt} onPress={() => setBelt(undefined)} />
                  {b.belts.map((x) => <Chip key={x.key} label={x.name.replace(/ belt/, '')} selected={b.belt === x.key} onPress={() => setBelt(x.key)} />)}
                </Row>
              </View>
            ) : null}
            {b.bracket ? (
              <View style={{ marginTop: space.md }}>
                <T variant="label" style={{ marginBottom: space.sm }}>Bracket</T>
                <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                  {b.brackets.map((x) => <Chip key={x.key} label={x.key === b.me.bracket ? `${bracketName(x.key, x.name)} · yours` : bracketName(x.key, x.name)} selected={b.bracket?.key === x.key} onPress={() => setBracket(x.key)} />)}
                </Row>
                <T variant="tiny" style={{ marginTop: space.sm }}>You are ranked against climbers of similar standing, never against the whole world at once.</T>
              </View>
            ) : null}
            {scope === 'realm' && b.ageBrackets.length > 0 ? (
              <View style={{ marginTop: space.md }}>
                <T variant="label" style={{ marginBottom: space.sm }}>Age bracket</T>
                <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                  <Chip label="All ages" selected={!ageBracket} onPress={() => setAgeBracket(undefined)} />
                  {b.ageBrackets.filter((x) => x.key !== 'u18' || b.me.ageBracket?.key === 'u18').map((x) => <Chip key={x.key} label={x.key === b.me.ageBracket?.key ? `${x.label} · yours` : x.label} selected={b.ageBracket?.key === x.key} onPress={() => setAgeBracket(x.key)} />)}
                </Row>
                <T variant="tiny" style={{ marginTop: space.sm }}>Age brackets change who you compete against; they never change your stored score.</T>
              </View>
            ) : null}

            {/* Where I stand */}
            <Card style={{ marginTop: space.lg }} accent={b.me.position ? colors.goldDeep : undefined}>
              {b.me.position ? (
                <Row>
                  <View style={{ flex: 1 }}>
                    <T variant="label">Your standing</T>
                    <T variant="title">#{b.me.position} <T variant="small">of {formatNumber(b.total)}</T></T>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T variant="numberSmall" color={colors.gold}>{formatNumber(b.me.value ?? 0)}{b.metric.unit ? ` ${b.metric.unit}` : ''}</T>
                    {b.me.percentile !== null ? <T variant="tiny">Ahead of {Math.max(0, Math.round(b.me.percentile - 100 / Math.max(1, b.total)))}%</T> : null}
                  </View>
                </Row>
              ) : (
                <T variant="small">{b.me.note ?? 'You are not on this board yet.'}</T>
              )}
            </Card>
            {b.me.position && b.me.note ? <View style={{ marginTop: space.md }}><Notice>{b.me.note}</Notice></View> : null}

            <Section title={b.bracket ? bracketName(b.bracket.key, b.bracket.name) : scope === 'friends' ? 'You and your friends' : scope === 'guild' ? (guilds.find((g) => g.id === guildId)?.name ?? 'Your guild') : 'Everyone'}>
              {b.entries.length === 0 ? (
                <EmptyState icon="trophy" title="Nobody here yet" body={b.metric.usesCurrentCapability ? 'Only ratings backed by enough evidence are listed. Record a few results to appear.' : 'Be the first.'} />
              ) : (
                <Card style={{ paddingVertical: space.xs }}>
                  {b.entries.map((e) => (
                    <PlayerRow key={e.player.userId} player={e.player} position={e.position} highlight={e.isMe} right={<T variant="bodyStrong" color={e.isMe ? colors.gold : colors.text}>{formatNumber(e.value)}{b.metric.unit ? ` ${b.metric.unit}` : ''}</T>} />
                  ))}
                </Card>
              )}
            </Section>
            <T variant="tiny" center style={{ marginTop: space.md }}>
              {b.metric.usesCurrentCapability ? 'Uses current capability, not lifetime peaks. Provisional ratings are not listed.' : 'A recognition board, kept separate from current standing.'}
            </T>
          </>
        )}
      </Async>
    </Screen>
  );
}
