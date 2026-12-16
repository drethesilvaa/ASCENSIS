import { LEADERBOARD_METRICS, type LeaderboardMetric } from '@ascensis/engine';
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLeaderboard, useMyGuilds, useUniverses } from '@/api/hooks';
import type { Leaderboard, LeaderboardEntry, PlayerCard } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, Chip, EmptyState, Icon, Notice, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatDate, formatNumber } from '@/lib/format';
import { bracketName } from '@/lib/names';
import { useScreenInsets } from '@/lib/screenInsets';
import { colors, radius, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { catalogueHref, trackPromptTap } from '@/lib/assessmentLinks';
import { useHasPro } from '@/components/billing/ProPaywall';
import { showProLimit } from '@/lib/proLimit';

type Scope = 'realm' | 'friends' | 'guild';

/** Plain names and one-line explanations: the engine's names are terms of art. */
const MEASURES: Record<LeaderboardMetric, { name: string; short: string; description: string }> = {
  overall_power: { name: 'Overall power', short: 'Overall', description: 'Your all-round ability right now, from your recent results.' },
  physical_power: { name: 'Physical power', short: 'Physical', description: 'General fitness right now: strength, endurance, speed and mobility together.' },
  specialization_power: { name: 'Sport level', short: 'Sport', description: 'Your current level in one sport.' },
  ascent_rate: { name: 'Most improved', short: 'Improved', description: 'How much you improved over the last four weeks, measured against yourself.' },
  weekly_xp: { name: 'This week', short: 'Week', description: 'XP earned since Monday. Everyone starts again each week.' },
  legacy_mastery: { name: 'Lifetime hours', short: 'Hours', description: 'All the hours you have put into one sport. Rewards the long road.' },
};
const MEDALS = ['#D4A93A', '#A7B0B8', '#B9784A'] as const;

const usesSport = (m: LeaderboardMetric) => m === 'specialization_power' || m === 'legacy_mastery';
const valueText = (b: Leaderboard, v: number) => `${formatNumber(v)}${b.metric.unit ? ` ${b.metric.unit}` : ''}`;

/**
 * Leaderboards. Where you stand comes first, then one choice of measure and
 * one Filters sheet, then the podium and the table. You always see yourself
 * and the people just around you, even far below the top 50.
 */
export default function Leaderboards() {
  const universes = useUniverses();
  const myGuilds = useMyGuilds();
  const guilds = myGuilds.data?.guilds ?? [];
  const [metric, setMetric] = useState<LeaderboardMetric>('overall_power');
  const [scope, setScope] = useState<Scope>('realm');
  const [universe, setUniverse] = useState<string | undefined>(undefined);
  const [bracket, setBracket] = useState<string | undefined>(undefined);
  const [ageBracket, setAgeBracket] = useState<string | undefined>(undefined);
  const [discipline, setDiscipline] = useState<string | undefined>(undefined);
  const [belt, setBelt] = useState<string | undefined>(undefined);
  const [pickedGuild, setPickedGuild] = useState<string | undefined>(undefined);
  const [sheet, setSheet] = useState<'measure' | 'filters' | 'how' | null>(null);
  // Filters (realm, sport, belt, bracket, age group) are Pro; friends, guild and the global board stay free.
  const hasPro = useHasPro();

  const guildId = scope === 'guild' ? (pickedGuild ?? guilds[0]?.id) : undefined;
  const noGuild = scope === 'guild' && !!myGuilds.data && guilds.length === 0;
  const board = useLeaderboard(
    { metric, scope, universe, bracket, ageBracket: scope === 'realm' ? ageBracket : undefined, discipline, guildId, belt: usesSport(metric) ? belt : undefined },
    !noGuild && (scope !== 'guild' || !!guildId),
  );
  const realm = universes.data?.universes.find((u) => (universe ? u.key === universe : u.isDefault));
  const b = board.data;
  const updating = board.isFetching && board.isPlaceholderData;

  // What the filters are set to, said in a line, so nobody has to open the sheet to know.
  const filterBits = b
    ? [
        realm && !realm.isDefault ? realm.name : null,
        usesSport(metric) ? b.discipline?.name : null,
        b.belt ? b.belts?.find((x) => x.key === b.belt)?.name : null,
        b.bracket ? `${bracketName(b.bracket.key, b.bracket.name)} bracket` : null,
        b.ageBracket ? b.ageBracket.label : null,
      ].filter(Boolean) as string[]
    : [];
  const changed = [universe && !realm?.isDefault, usesSport(metric) && discipline, usesSport(metric) && belt, bracket && bracket !== b?.me.bracket, scope === 'realm' && ageBracket].filter(Boolean).length;

  return (
    <Screen title="Leaderboards" back refreshing={board.isRefetching && !board.isPlaceholderData} onRefresh={() => void board.refetch()}>
      <Segmented<Scope> value={scope} onChange={setScope} options={[{ value: 'realm', label: 'Everyone' }, { value: 'friends', label: 'Friends' }, { value: 'guild', label: 'Guild' }]} />
      {scope === 'guild' && guilds.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingTop: space.md }}>
          {guilds.map((g) => <Chip key={g.id} label={`${g.name} [${g.tag}]`} selected={guildId === g.id} onPress={() => setPickedGuild(g.id)} />)}
        </ScrollView>
      ) : null}

      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Measure: ${MEASURES[metric].name}. Change`)} onPress={() => setSheet('measure')} style={[styles.picker, { flex: 1 }]}>
          <View style={{ flex: 1 }}>
            <T variant="tiny">Ranked by</T>
            <T variant="bodyStrong" numberOfLines={1}>{MEASURES[metric].name}</T>
          </View>
          <Icon name="chevronDown" size={16} color={colors.textMuted} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(changed ? `Filters, ${changed} changed` : 'Filters')} onPress={() => (hasPro ? setSheet('filters') : showProLimit('leaderboardFilters', 0))} style={styles.picker}>
          <Icon name="search" size={16} color={changed ? colors.gold : colors.textMuted} />
          <T variant="bodyStrong" color={changed ? colors.gold : colors.text}>{changed ? `Filters · ${changed}` : 'Filters'}</T>
        </Pressable>
      </Row>
      {filterBits.length ? <T variant="tiny" style={{ marginTop: space.xs }} numberOfLines={2}>{filterBits.join(' · ')}</T> : null}

      {noGuild ? (
        <EmptyState icon="banner" title="You're not in a guild" body="Join one to see how you rank against your guild mates." action="Find a guild" onAction={() => router.push('/guilds')} />
      ) : (
        <Async query={board}>
          {(data) => (
            <View style={{ opacity: updating ? 0.55 : 1 }}>
              <Standing b={data} scope={scope} />
              <Table b={data} scope={scope} metric={metric} />
              <Pressable accessibilityRole="button" onPress={() => setSheet('how')} style={{ alignSelf: 'center', paddingVertical: space.md }} hitSlop={8}>
                <Row gap={space.xs}><Icon name="info" size={14} color={colors.textMuted} /><T variant="small" color={colors.textMuted}>How ranking works</T></Row>
              </Pressable>
            </View>
          )}
        </Async>
      )}

      {sheet === 'measure' ? (
        <Sheet title="Rank by" onClose={() => setSheet(null)}>
          {LEADERBOARD_METRICS.map((m) => {
            const on = m.key === metric;
            return (
              <Pressable key={m.key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { setMetric(m.key); setSheet(null); }} style={[styles.option, on ? { backgroundColor: colors.goldSoft } : null]}>
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong">{MEASURES[m.key].name}</T>
                  <T variant="small">{MEASURES[m.key].description}</T>
                </View>
                {on ? <Icon name="check" size={18} color={colors.gold} /> : null}
              </Pressable>
            );
          })}
        </Sheet>
      ) : null}

      {sheet === 'filters' ? (
        <Sheet title="Filters" onClose={() => setSheet(null)} footer={<Row>
          <Button label="Reset" variant="ghost" onPress={() => { setUniverse(undefined); setDiscipline(undefined); setBelt(undefined); setBracket(undefined); setAgeBracket(undefined); }} style={{ flex: 1 }} />
          <Button label="Done" onPress={() => setSheet(null)} style={{ flex: 1 }} />
        </Row>}>
          <FilterGroup label="Sport area">
            {(universes.data?.universes ?? []).map((u) => <Chip key={u.key} label={u.name} color={u.palette.primary} selected={(realm?.key ?? '') === u.key} onPress={() => { setUniverse(u.key); setDiscipline(undefined); setBelt(undefined); }} />)}
          </FilterGroup>
          {usesSport(metric) && realm?.disciplines?.length ? (
            <FilterGroup label="Sport">
              {realm.disciplines.map((d) => <Chip key={d.key} label={d.name} selected={b?.discipline?.key === d.key} onPress={() => { setDiscipline(d.key); setBelt(undefined); }} />)}
            </FilterGroup>
          ) : null}
          {usesSport(metric) && b?.belts?.length ? (
            <FilterGroup label="Belt">
              <Chip label="All belts" selected={!b.belt} onPress={() => setBelt(undefined)} />
              {b.belts.map((x) => <Chip key={x.key} label={x.name} selected={b.belt === x.key} onPress={() => setBelt(x.key)} />)}
            </FilterGroup>
          ) : null}
          {b?.bracket ? (
            <FilterGroup label="Level bracket" hint="You start in your own bracket, so you're compared with people at a similar level.">
              {b.brackets.map((x) => <Chip key={x.key} label={x.key === b.me.bracket ? `${bracketName(x.key, x.name)} · yours` : bracketName(x.key, x.name)} selected={b.bracket?.key === x.key} onPress={() => setBracket(x.key)} />)}
            </FilterGroup>
          ) : null}
          {scope === 'realm' && b?.ageBrackets.length ? (
            <FilterGroup label="Age group">
              <Chip label="All ages" selected={!ageBracket} onPress={() => setAgeBracket(undefined)} />
              {b.ageBrackets.filter((x) => x.key !== 'u18' || b.me.ageBracket?.key === 'u18').map((x) => <Chip key={x.key} label={x.key === b.me.ageBracket?.key ? `${x.label} · yours` : x.label} selected={b.ageBracket?.key === x.key} onPress={() => setAgeBracket(x.key)} />)}
            </FilterGroup>
          ) : null}
          {scope !== 'realm' ? <T variant="tiny">Among friends and guild mates everyone is shown together: no brackets or age groups.</T> : null}
        </Sheet>
      ) : null}

      {sheet === 'how' ? (
        <Sheet title="How ranking works" onClose={() => setSheet(null)} footer={<Button label="Got it" onPress={() => setSheet(null)} />}>
          {[
            ['Fair matches', 'On the Everyone board you are ranked inside your level bracket, among people at a similar level. You can look at other brackets in Filters.'],
            ['Now, not your best ever', 'Power and sport level use your current ability from recent results, not old peaks. Lifetime hours is the one board that counts everything.'],
            ['Only solid ratings', 'A rating appears once it rests on enough results. Until then it is provisional and not listed.'],
            ['Age groups', 'Age groups change who you are compared with. They never change your score.'],
            ['Movement', 'The arrow compares your place with the first time you opened the same board in an earlier week.'],
            ['Your privacy', 'You can hide yourself from leaderboards and search in Settings → Privacy.'],
          ].map(([title, body]) => (
            <View key={title} style={{ marginBottom: space.md }}>
              <T variant="bodyStrong">{title}</T>
              <T variant="small">{body}</T>
            </View>
          ))}
        </Sheet>
      ) : null}
    </Screen>
  );
}

// ───────────────────────── Your standing ─────────────────────────

function Standing({ b, scope }: { b: Leaderboard; scope: Scope }) {
  const me = b.me;
  if (!me.position) {
    const weekly = b.metric.key === 'weekly_xp';
    const action: { label: string; href: Href } = weekly || b.metric.key === 'legacy_mastery' ? { label: 'Log a workout', href: '/log' } : { label: 'Record a result', href: catalogueHref('leaderboard') };
    return (
      <Card style={{ marginTop: space.lg }}>
        <T variant="label">Your standing</T>
        <T variant="heading" style={{ marginTop: space.xxs }}>Not on this board yet</T>
        <T variant="small" style={{ marginTop: space.xs }}>{me.note ?? (weekly ? 'Earn XP this week to appear.' : 'Log some training to appear here.')}</T>
        <Button small variant="secondary" label={action.label} onPress={() => { if (!weekly && b.metric.key !== 'legacy_mastery') trackPromptTap('leaderboard', 'catalogue'); router.push(action.href); }} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
      </Card>
    );
  }
  const ahead = me.percentile !== null ? Math.max(0, Math.round(me.percentile - 100 / Math.max(1, b.total))) : null;
  const move = me.movement;
  return (
    <Card style={{ marginTop: space.lg }} accent={colors.goldDeep}>
      <Row align="flex-start">
        <View style={{ flex: 1 }}>
          <T variant="label">Your standing</T>
          <T variant="title">#{me.position} <T variant="small">of {formatNumber(b.total)}</T></T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T variant="numberSmall" color={colors.gold}>{valueText(b, me.value ?? 0)}</T>
          {ahead !== null && b.total > 1 && scope === 'realm' ? <T variant="tiny">Ahead of {ahead}%</T> : null}
        </View>
      </Row>
      <Row gap={space.xs} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
        {move ? (
          move.places === 0
            ? <Pill label={`Same place as ${formatDate(move.since, false)}`} />
            : <Pill label={`${move.places > 0 ? '▲' : '▼'} ${Math.abs(move.places)} since ${formatDate(move.since, false)}`} color={move.places > 0 ? colors.success : colors.danger} />
        ) : null}
        {b.weekEnds ? <Pill label={`Resets after ${formatDate(b.weekEnds)}`} icon="clock" /> : null}
      </Row>
      <T variant="small" style={{ marginTop: space.sm }}>
        {me.position === 1
          ? b.total > 1 ? 'You lead this board. Keep it.' : 'You are the only one here so far.'
          : me.next?.player
            ? me.next.gap > 0
              ? `${valueText(b, me.next.gap)} to pass ${me.next.player.name} (#${me.next.position}).`
              : `Level with ${me.next.player.name} (#${me.next.position}). One more session decides it.`
            : null}
      </T>
      {me.note ? <View style={{ marginTop: space.sm }}><Notice>{me.note}</Notice></View> : null}
    </Card>
  );
}

// ───────────────────────── Podium and table ─────────────────────────

function Table({ b, scope, metric }: { b: Leaderboard; scope: Scope; metric: LeaderboardMetric }) {
  const title = scope === 'friends' ? 'You and your friends' : scope === 'guild' ? 'Your guild' : b.bracket ? `${bracketName(b.bracket.key, b.bracket.name)} bracket` : 'Everyone';
  if (b.entries.length === 0) {
    const empty = scope === 'friends'
      ? { title: 'No friends on this board yet', body: 'Add friends to see how you compare.', action: 'Find friends', href: '/friends' as Href }
      : metric === 'weekly_xp'
        ? { title: 'No XP yet this week', body: 'The first workout of the week takes the top spot.', action: 'Log a workout', href: '/log' as Href }
        : { title: 'Nobody is ranked here yet', body: b.metric.usesCurrentCapability ? 'Ratings appear once they rest on enough results.' : 'Be the first on this board.', action: 'Log a workout', href: '/log' as Href };
    return <Section title={title}><EmptyState icon="trophy" title={empty.title} body={empty.body} action={empty.action} onAction={() => router.push(empty.href)} /></Section>;
  }
  const podium = b.entries.length >= 3 ? b.entries.slice(0, 3) : [];
  const rest = b.entries.slice(podium.length);
  const meListed = b.entries.some((e) => e.isMe);
  const around = !meListed ? (b.around ?? []).filter((e) => e.position > b.entries.length) : [];
  const value = (e: LeaderboardEntry) => <T variant="bodyStrong" color={e.isMe ? colors.gold : colors.text}>{valueText(b, e.value)}</T>;
  return (
    <Section title={title}>
      {podium.length ? <Podium b={b} top={podium} /> : null}
      {rest.length ? (
        <Card style={{ paddingVertical: space.xs, marginTop: podium.length ? space.md : 0 }}>
          {rest.map((e) => <PlayerRow key={e.player.userId} player={e.player} position={e.position} highlight={e.isMe} right={value(e)} />)}
        </Card>
      ) : null}
      {around.length ? (
        <>
          <Row gap={space.sm} style={{ justifyContent: 'center', marginVertical: space.sm }}>
            <View style={styles.gapDot} /><View style={styles.gapDot} /><View style={styles.gapDot} />
          </Row>
          <Card style={{ paddingVertical: space.xs }}>
            {around.map((e) => <PlayerRow key={e.player.userId} player={e.player} position={e.position} highlight={e.isMe} right={value(e)} />)}
          </Card>
        </>
      ) : null}
      {b.total > b.entries.length && meListed ? <T variant="tiny" center style={{ marginTop: space.sm }}>Showing the top {b.entries.length} of {formatNumber(b.total)}.</T> : null}
    </Section>
  );
}

/** The top three: first in the middle and raised, as on a real podium. */
function Podium({ b, top }: { b: Leaderboard; top: LeaderboardEntry[] }) {
  const order = [top[1]!, top[0]!, top[2]!];
  return (
    <Row align="flex-end" gap={space.sm}>
      {order.map((e) => {
        const place = e.position;
        const medal = MEDALS[place - 1] ?? colors.textMuted;
        const size = place === 1 ? 68 : 54;
        return (
          <Pressable key={e.player.userId} accessibilityRole="button" accessibilityLabel={trMaybe(`Place ${place}, ${e.player.name}, ${valueText(b, e.value)}`)} onPress={() => router.push(`/players/${e.player.userId}`)} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ borderRadius: size, borderWidth: 3, borderColor: medal, padding: 2 }}>
              <Avatar photoUrl={e.player.photoUrl} appearance={e.player.appearance} raceKey={e.player.raceKey} size={size} />
            </View>
            <View style={[styles.medal, { backgroundColor: medal }]}><T variant="tiny" color="#1B1B1F" style={{ fontWeight: '700' }}>{place}</T></View>
            <T variant="bodyStrong" numberOfLines={1} color={e.isMe ? colors.gold : colors.text} style={{ marginTop: space.xs, maxWidth: '100%' }}>{e.isMe ? 'You' : firstName(e.player)}</T>
            <T variant="tiny">{valueText(b, e.value)}</T>
            <View style={[styles.step, { height: place === 1 ? 36 : place === 2 ? 24 : 14, backgroundColor: e.isMe ? colors.goldSoft : colors.surfaceRaised }]} />
          </Pressable>
        );
      })}
    </Row>
  );
}

const firstName = (p: PlayerCard) => p.name.split(' ')[0] ?? p.name;

// ───────────────────────── Sheets ─────────────────────────

function Sheet({ title, children, footer, onClose }: { title: string; children: ReactNode; footer?: ReactNode; onClose: () => void }) {
  const insets = useScreenInsets();
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={trMaybe('Close')} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(space.lg, insets.bottom + space.sm) }]}>
          <Row style={{ marginBottom: space.md }}>
            <T variant="title" style={{ flex: 1 }}>{title}</T>
            <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Close')} onPress={onClose} hitSlop={12}><Icon name="close" size={20} color={colors.textMuted} /></Pressable>
          </Row>
          <ScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false}>{children}</ScrollView>
          {footer ? <View style={{ marginTop: space.md }}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

function FilterGroup({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <T variant="label" style={{ marginBottom: space.sm }}>{label}</T>
      <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>{children}</Row>
      {hint ? <T variant="tiny" style={{ marginTop: space.xs }}>{hint}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.surfaceRaised },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, marginBottom: space.xs },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { maxHeight: '85%', backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg },
  medal: { marginTop: -12, minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderWidth: 2, borderColor: colors.bg },
  step: { alignSelf: 'stretch', marginTop: space.xs, borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  gapDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.textFaint },
});
