import { GUILD_FOCUS, GUILD_LEAGUES } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useGuildLeague, useGuilds, useMyGuilds, useSuggestedGuilds } from '@/api/hooks';
import type { GuildInviteView, MyGuild } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { removed, saved } from '@/lib/cycleHaptics';
import { ChoiceChips, COUNTRIES, GuildEmblem, GuildListCard, LeagueCrest, LeaguePill, LEAGUE_COLOR, roleLabel } from '@/components/game/Guild';
import { Async, Button, Card, Chip, EmptyState, Field, Icon, Notice, ProgressBar, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';
import { copy } from '@/edition';
import { trMaybe } from '@/lib/i18n';

type Tab = 'discover' | 'leagues' | 'fame';

/**
 * The guild hub: your guilds and their week at a glance, then three ways to
 * look at everyone else. Discover (suggestions, search and filters), this
 * week's league table, and the all-time hall of fame.
 */
export default function Guilds() {
  const [tab, setTab] = useState<Tab>('discover');
  const mine = useMyGuilds();
  const myGuilds = mine.data?.guilds ?? [];
  const atLimit = !!mine.data && myGuilds.length >= mine.data.limit;

  return (
    <Screen title="Guilds" subtitle="Train with a group: shared weekly goals, a streak to keep and a league to climb." back refreshing={mine.isRefetching} onRefresh={() => void mine.refetch()}>
      {mine.data?.invites?.length ? <Invites invites={mine.data.invites} /> : null}
      {myGuilds.length > 0 ? (
        <Section title={myGuilds.length === 1 ? 'Your guild' : `Your guilds · ${myGuilds.length} of ${mine.data!.limit}`} style={{ marginTop: 0 }}>
          {myGuilds.map((g) => <MyGuildCard key={g.id} g={g} />)}
        </Section>
      ) : null}
      {atLimit ? (
        <Notice>You are in {mine.data!.limit} guilds, the most at once. Leave one to join or found another.</Notice>
      ) : (
        <Button label="Found a guild" icon="plus" variant="secondary" onPress={() => router.push('/guilds/new')} style={{ marginTop: myGuilds.length ? space.sm : 0 }} />
      )}

      <View style={{ marginTop: space.xl }}>
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'discover', label: 'Discover' }, { value: 'leagues', label: 'Leagues' }, { value: 'fame', label: 'Hall of fame' }]} />
      </View>
      {tab === 'discover' ? <Discover hideSuggestions={atLimit} /> : tab === 'leagues' ? <Leagues myTier={myGuilds[0]?.league?.tier} /> : <HallOfFame />}
    </Screen>
  );
}

/** Invites from friends who lead or help run a guild. Accepting joins it, even if it is invitation-only. */
function Invites({ invites }: { invites: GuildInviteView[] }) {
  const accept = useApiMutation<string>((inviteId) => ({ path: `/guilds/invites/${inviteId}/accept`, method: 'POST' }));
  const decline = useApiMutation<string>((inviteId) => ({ path: `/guilds/invites/${inviteId}/decline`, method: 'POST' }));
  const error = accept.error ?? decline.error;
  const busy = accept.isPending || decline.isPending;
  return (
    <Section title={invites.length === 1 ? 'Guild invite' : `Guild invites · ${invites.length}`} style={{ marginTop: 0, marginBottom: space.lg }}>
      {error ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{errorMessage(error)}</Notice></View> : null}
      {invites.map((i) => (
        <Card key={i.id} accent={colors.gold} style={{ marginBottom: space.sm }} onPress={() => router.push(`/guilds/${i.guild.id}`)} label={`${i.guild.name}, open guild`}>
          <Row>
            <GuildEmblem emblem={i.guild.emblem} photoUrl={i.guild.photoUrl} frame={i.guild.frame} size={44} />
            <View style={{ flex: 1 }}>
              <T variant="heading" numberOfLines={1}>{i.guild.name} <T variant="small" color={colors.lume}>[{i.guild.tag}]</T></T>
              <T variant="tiny">Level {i.guild.level} · {i.guild.members} member{i.guild.members === 1 ? '' : 's'}</T>
            </View>
          </Row>
          {i.inviter ? <View style={{ marginTop: space.sm }}><PlayerRow player={i.inviter} right={<T variant="tiny">invited you</T>} /></View> : null}
          <Row gap={space.sm} style={{ marginTop: space.sm }}>
            <Button small label="Accept" icon="check" disabled={busy} onPress={() => accept.mutate(i.id, { onSuccess: () => { saved(); router.push(`/guilds/${i.guild.id}`); } })} style={{ flex: 1 }} />
            <Button small variant="ghost" label="Decline" disabled={busy} onPress={() => decline.mutate(i.id, { onSuccess: removed })} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
    </Section>
  );
}

/** Your guild in one card: this week's turnout toward the streak, your XP, and anything waiting for you. */
function MyGuildCard({ g }: { g: MyGuild }) {
  const week = g.week;
  const kept = !!week && week.members >= 2 && week.trained >= week.needed;
  return (
    <Card onPress={() => router.push(`/guilds/${g.id}`)} accent={colors.goldDeep} style={{ marginBottom: space.sm }} label={`${g.name}, open guild`}>
      <Row>
        <GuildEmblem emblem={g.emblem} photoUrl={g.photoUrl} frame={g.frame} size={44} />
        <View style={{ flex: 1 }}>
          <T variant="heading" numberOfLines={1}>{g.name} <T variant="small" color={colors.lume}>[{g.tag}]</T></T>
          <T variant="tiny">Level {g.level} · {g.members} member{g.members === 1 ? '' : 's'} · {roleLabel(g.myRole)}</T>
        </View>
        {g.pendingRequests ? <View style={{ backgroundColor: colors.gold, borderRadius: 10, minWidth: 20, paddingHorizontal: 6, alignItems: 'center' }}><T variant="tiny" color={colors.textInverse}>{g.pendingRequests}</T></View> : null}
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
      {week && week.members >= 2 ? (
        <View style={{ marginTop: space.md }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
            <T variant="tiny">{week.trained} of {week.members} trained this week{kept ? ' · streak on' : ` · ${week.needed} keep the streak`}</T>
            {g.streakWeeks ? <T variant="tiny" color={colors.gold}>{g.streakWeeks}-week streak</T> : null}
          </Row>
          <ProgressBar value={week.trained} max={week.members} marker={week.needed} color={kept ? colors.gold : colors.lume} />
        </View>
      ) : null}
    </Card>
  );
}

function Discover({ hideSuggestions }: { hideSuggestions: boolean }) {
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const [filters, setFilters] = useState(false);
  const search = q.trim().length >= 2 ? q.trim() : undefined;
  const filtered = !!(search || focus || country || openOnly);
  const suggested = useSuggestedGuilds(!hideSuggestions && !filtered);
  const guilds = useGuilds({ q: search, focus: focus ?? undefined, country: country ?? undefined, open: openOnly ? 'true' : undefined, sort: 'active' });
  const activeFilters = [focus, country, openOnly ? 'open' : null].filter(Boolean).length;

  return (
    <>
      <Field label="Search" value={q} onChangeText={setQ} placeholder={trMaybe('Guild name or tag')} autoCorrect={false} hint={q.trim().length === 1 ? 'Type at least two letters.' : undefined} style={{ marginTop: space.lg }} />
      <Row gap={space.xs} style={{ marginBottom: space.md, flexWrap: 'wrap' }}>
        <Chip label={activeFilters ? `Filters · ${activeFilters}` : 'Filters'} icon="search" selected={filters} onPress={() => setFilters(!filters)} />
        <Chip label="Open to join" selected={openOnly} onPress={() => setOpenOnly(!openOnly)} />
        {activeFilters ? <Chip label="Clear" onPress={() => { setFocus(null); setCountry(null); setOpenOnly(false); }} /> : null}
      </Row>
      {filters ? (
        <Card style={{ marginBottom: space.md }}>
          <T variant="label" style={{ marginBottom: space.sm }}>Focus</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs, paddingBottom: space.md }}>
            <Chip label="Any" selected={focus === null} onPress={() => setFocus(null)} />
            {GUILD_FOCUS.map((f) => <Chip key={f.key} label={f.name} selected={focus === f.key} onPress={() => setFocus(focus === f.key ? null : f.key)} />)}
          </ScrollView>
          <ChoiceChips label="Country" options={COUNTRIES} value={country} onChange={setCountry} />
        </Card>
      ) : null}

      {!filtered && !hideSuggestions && suggested.data?.guilds.length ? (
        <Section title="Suggested for you" style={{ marginTop: 0 }}>
          {suggested.data.guilds.map((g) => <GuildListCard key={g.id} g={g} />)}
        </Section>
      ) : null}

      <Section title={filtered ? 'Results' : 'Most active'} style={{ marginTop: filtered || hideSuggestions ? 0 : undefined }}>
        <Async query={guilds}>
          {({ guilds: list }) =>
            list.length === 0 ? (
              <EmptyState icon="banner" title={filtered ? 'No guild matches' : 'No guilds yet'} body={filtered ? 'Try fewer filters or another name.' : 'Be the first to raise a banner.'} action={filtered ? undefined : 'Found a guild'} onAction={filtered ? undefined : () => router.push('/guilds/new')} />
            ) : (
              <>{list.map((g) => <GuildListCard key={g.id} g={g} />)}</>
            )
          }
        </Async>
      </Section>
    </>
  );
}

/** This week's table for one tier, with the promotion and relegation zones marked. */
function Leagues({ myTier }: { myTier?: number }) {
  const [tier, setTier] = useState<number>(myTier ?? 1);
  const board = useGuildLeague(tier);
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs, paddingVertical: space.lg }}>
        {GUILD_LEAGUES.map((l) => <Chip key={l.tier} label={l.name} selected={tier === l.tier} color={LEAGUE_COLOR[l.key]} onPress={() => setTier(l.tier)} />)}
      </ScrollView>
      <Async query={board}>
        {(b) => (
          <>
            <View style={{ alignItems: 'center', marginBottom: space.md }}>
              <LeagueCrest leagueKey={b.league.key} size={112} />
            </View>
            <T variant="small" style={{ marginBottom: space.md }}>
              Scored as XP per member this week (dividing by at least 5), so small guilds compete fairly. {b.promote ? `Top ${b.promote} move up` : 'Nobody moves up yet'}{b.relegate ? `, bottom ${b.relegate} move down` : ''} on Monday. Guilds need {b.minMembers} members to be ranked.
            </T>
            {b.guilds.length === 0 ? (
              <EmptyState icon="trophy" title={`No ranked guilds in ${b.league.name}`} body={b.unranked ? `${b.unranked} guild${b.unranked === 1 ? ' is' : 's are'} still growing to ${b.minMembers} members.` : 'Guilds start in Bronze and climb from there.'} />
            ) : (
              b.guilds.map((g, i) => {
                const zone = i < b.promote ? 'up' : b.relegate && i >= b.guilds.length - b.relegate ? 'down' : null;
                return (
                  <GuildListCard
                    key={g.id}
                    g={g}
                    position={g.position}
                    detail={`${formatNumber(g.score)} per member · ${g.trained} of ${g.members} trained`}
                    right={zone ? <Icon name={zone === 'up' ? 'chevronRight' : 'chevronDown'} size={16} color={zone === 'up' ? colors.success : colors.danger} /> : g.mine ? <LeaguePill league={b.league} /> : undefined}
                  />
                );
              })
            )}
          </>
        )}
      </Async>
    </>
  );
}

function HallOfFame() {
  const guilds = useGuilds({ sort: 'lifetime' });
  return (
    <Section title={copy.guildsOfTheRealm} style={{ marginTop: space.lg }}>
      <T variant="small" style={{ marginBottom: space.md }}>All-time guild XP: everything members have earned since joining, including members who have moved on.</T>
      <Async query={guilds}>
        {({ guilds: list }) =>
          list.length === 0 ? <EmptyState icon="banner" title="No guilds yet" body="Be the first to raise a banner." /> : <>{list.map((g) => <GuildListCard key={g.id} g={g} position={g.position} detail={`Level ${g.level} · ${formatNumber(g.xp)} XP · ${g.members} members`} />)}</>
        }
      </Async>
    </Section>
  );
}
