import { router, useLocalSearchParams } from 'expo-router';
import { shareText } from '@/lib/share';
import { useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useGuild, useGuildDuels, useGuildEvents, useGuildFeed, useGuildRequests, useMyGuilds } from '@/api/hooks';
import type { GuildDetail, GuildDuelView, GuildEventView, GuildFeedItem, GuildMemberView } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { ActivityPost } from '@/components/game/ActivityPost';
import { focusName, goalAmount, GuildEmblem, LeagueCrest, LeaguePill, roleLabel } from '@/components/game/Guild';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, EmptyState, Field, Icon, IconButton, ListItem, Notice, Pill, ProgressBar, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatDate, formatNumber, formatTime, relativeTime } from '@/lib/format';
import { useAuth } from '@/stores/auth';
import { colors, radius, space } from '@/theme';
import { trMaybe, dateLocale } from '@/lib/i18n';
import { removed, saved } from '@/lib/cycleHaptics';
import { dialog } from '@/lib/dialog';

type Tab = 'week' | 'feed' | 'members' | 'events';
const TABS: { value: Tab; label: string }[] = [
  { value: 'week', label: 'This week' },
  { value: 'feed', label: 'Activity' },
  { value: 'members', label: 'Members' },
  { value: 'events', label: 'Sessions' },
];

export default function GuildDetailScreen() {
  const { id, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const guild = useGuild(id);
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.value === initialTab) ? (initialTab as Tab) : 'week');
  const g = guild.data?.guild;
  const member = !!guild.data?.myRole;

  return (
    <Screen
      title={g?.name ?? 'Guild'}
      back
      right={guild.data?.myRole === 'leader' || guild.data?.myRole === 'officer' ? <IconButton name="edit" label="Edit guild" onPress={() => router.push({ pathname: '/guilds/edit', params: { id } })} /> : undefined}
      refreshing={guild.isRefetching}
      onRefresh={() => void guild.refetch()}>
      <Async query={guild}>
        {(d) => {
          if (!d.guild) return <EmptyState icon="banner" title="Guild not found" body="It may have been dissolved." />;
          return (
            <>
              <Hero d={d} />
              {member ? (
                <>
                  <View style={{ marginTop: space.lg }}>
                    <Segmented<Tab> value={tab} onChange={setTab} options={TABS.map((t) => ({ ...t, dot: t.value === 'members' && !!d.pendingRequests }))} />
                  </View>
                  {tab === 'week' ? <WeekTab d={d} onTab={setTab} /> : tab === 'feed' ? <FeedTab id={id} /> : tab === 'members' ? <MembersTab d={d} /> : <EventsTab id={id} />}
                </>
              ) : (
                <>
                  <JoinPanel d={d} />
                  <WeekTab d={d} onTab={setTab} preview />
                  <MembersList d={d} />
                </>
              )}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

// ───────────────────────── Header ─────────────────────────

function Hero({ d }: { d: GuildDetail }) {
  const g = d.guild!;
  const manager = d.myRole === 'leader' || d.myRole === 'officer';
  const share = () => {
    const code = g.inviteCode ? ` Invite code: ${g.inviteCode}.` : '';
    void shareText('guild', `Join my guild ${g.name} [${g.tag}] on Ascensis. Search for ${g.tag} under Social → Guilds.${code}${g.shareUrl ? `\n${g.shareUrl}` : ''}`);
  };
  const openChat = () => {
    if (!g.chatUrl) return;
    Linking.openURL(g.chatUrl).catch(() => dialog.alert('Could not open the link', g.chatUrl ?? ''));
  };
  return (
    <Card style={{ alignItems: 'center' }}>
      <GuildEmblem emblem={g.emblem} photoUrl={g.photoUrl} frame={g.frame} size={92} />
      <T variant="title" center style={{ marginTop: space.sm }}>{g.name}</T>
      <Row gap={space.xs} style={{ marginTop: space.xs, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Pill label={`[${g.tag}]`} color={colors.lume} />
        <LeaguePill league={g.league} />
        {g.streakWeeks ? <Pill label={`${g.streakWeeks}-week streak`} color={colors.gold} icon="flame" /> : null}
        {!g.isOpen ? <Pill label="Invite only" color={colors.textMuted} icon="lock" /> : null}
      </Row>
      {g.organisation ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/organisations/${g.organisation!.id}`)} style={{ marginTop: space.sm }}>
          <T variant="tiny" color={colors.gold}>Part of {g.organisation.name}</T>
        </Pressable>
      ) : null}
      {g.description ? <T variant="lore" center style={{ marginTop: space.sm }}>{g.description}</T> : null}
      {g.focus?.length || g.country ? (
        <T variant="tiny" center style={{ marginTop: space.xs }}>{[...(g.focus ?? []).map(focusName), g.country].filter(Boolean).join(' · ')}</T>
      ) : null}
      <View style={{ alignSelf: 'stretch', marginTop: space.lg }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
          <T variant="heading" color={colors.gold}>Level {g.level}</T>
          <T variant="tiny">{formatNumber(g.xp)} / {formatNumber(g.nextLevelXp)} XP</T>
        </Row>
        <ProgressBar value={g.xp} max={g.nextLevelXp} color={colors.lume} />
        <T variant="tiny" style={{ marginTop: space.xs }}>{g.members ?? d.members.length} of {g.memberLimit} members · #{g.position} all time</T>
      </View>
      {d.myRole ? (
        <Row gap={space.sm} style={{ marginTop: space.lg, alignSelf: 'stretch' }}>
          {manager ? <Button small variant="secondary" icon="users" label="Invite friends" onPress={() => router.push({ pathname: '/guilds/invite', params: { id: g.id } })} style={{ flex: 1 }} /> : null}
          <Button small variant="secondary" icon="share" label={manager ? 'Share' : 'Invite'} onPress={share} style={{ flex: 1 }} />
          {g.chatUrl ? <Button small variant="secondary" icon="link" label="Group chat" onPress={openChat} style={{ flex: 1 }} /> : manager && d.myRole === 'leader' ? <Button small variant="ghost" icon="link" label="Add group chat" onPress={() => router.push({ pathname: '/guilds/edit', params: { id: g.id } })} style={{ flex: 1 }} /> : null}
        </Row>
      ) : null}
      {g.inviteCode ? (
        <T variant="tiny" center style={{ marginTop: space.sm }} selectable>Invite code <T variant="tiny" color={colors.gold}>{g.inviteCode}</T> · only leaders and officers see it</T>
      ) : null}
      {g.pinnedMessage ? (
        <View style={styles.pinned}>
          <Row gap={space.xs} style={{ marginBottom: space.xxs }}><Icon name="flag" size={12} color={colors.gold} /><T variant="label">Pinned{g.pinnedAt ? ` · ${relativeTime(g.pinnedAt)}` : ''}</T></Row>
          <T variant="small">{g.pinnedMessage}</T>
        </View>
      ) : null}
    </Card>
  );
}

function JoinPanel({ d }: { d: GuildDetail }) {
  const g = d.guild!;
  const mine = useMyGuilds();
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const join = useApiMutation<void>(() => ({ path: `/guilds/${g.id}/join`, method: 'POST', body: { inviteCode: code.trim() || undefined } }));
  const ask = useApiMutation<void>(() => ({ path: `/guilds/${g.id}/requests`, method: 'POST', body: { message: message.trim() } }));
  const cancel = useApiMutation<void>(() => ({ path: `/guilds/${g.id}/requests`, method: 'DELETE' }));
  const accept = useApiMutation<void>(() => ({ path: `/guilds/invites/${d.myInvite!.id}/accept`, method: 'POST' }));
  const decline = useApiMutation<void>(() => ({ path: `/guilds/invites/${d.myInvite!.id}/decline`, method: 'POST' }));
  const error = join.error ?? ask.error ?? cancel.error ?? accept.error ?? decline.error;
  const atLimit = !!mine.data && mine.data.guilds.length >= mine.data.limit;
  const invite = d.myInvite;

  return (
    <Card style={{ marginTop: space.md }}>
      {error ? <View style={{ marginBottom: space.md }}><Notice tone="danger">{errorMessage(error)}</Notice></View> : null}
      {atLimit ? (
        <Notice>You are in {mine.data!.limit} guilds, the most at once. Leave one to join this guild.</Notice>
      ) : g.full ? (
        <Notice>This guild is full for now. It makes room as it levels up.</Notice>
      ) : invite ? (
        <>
          <T variant="heading">You’re invited</T>
          {invite.inviter ? <View style={{ marginTop: space.sm }}><PlayerRow player={invite.inviter} right={<T variant="tiny">{relativeTime(invite.createdAt)}</T>} /></View> : null}
          <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>Accept to join {g.name}. Your training starts counting toward the guild’s goals, streak and league from today.</T>
          <Row gap={space.sm}>
            <Button label="Accept" icon="check" onPress={() => accept.mutate(undefined, { onSuccess: saved })} loading={accept.isPending} disabled={decline.isPending} style={{ flex: 1 }} />
            <Button label="Decline" variant="ghost" onPress={() => decline.mutate(undefined, { onSuccess: removed })} loading={decline.isPending} disabled={accept.isPending} style={{ flex: 1 }} />
          </Row>
        </>
      ) : g.isOpen ? (
        <>
          <T variant="heading">Join {g.name}</T>
          <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>Your training starts counting toward the guild’s goals, streak and league from today.</T>
          <Button label="Join guild" icon="plus" onPress={() => join.mutate()} loading={join.isPending} />
        </>
      ) : d.myRequest ? (
        <>
          <T variant="heading">Request sent</T>
          <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>A leader or officer will answer. You’ll get a notification when you’re in.</T>
          <Button label="Withdraw request" variant="ghost" onPress={() => cancel.mutate()} loading={cancel.isPending} />
        </>
      ) : (
        <>
          <T variant="heading">Invitation only</T>
          <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>Have the invite code? Enter it. Otherwise, ask to join and a leader or officer will decide.</T>
          <Field label="Invite code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
          {code.trim().length >= 4 ? (
            <Button label="Join with code" onPress={() => join.mutate()} loading={join.isPending} />
          ) : (
            <>
              <Field label="Message (optional)" value={message} onChangeText={setMessage} maxLength={200} placeholder={trMaybe('Say hello, or what you train')} />
              <Button label="Ask to join" variant="secondary" onPress={() => ask.mutate()} loading={ask.isPending} />
            </>
          )}
        </>
      )}
    </Card>
  );
}

// ───────────────────────── This week ─────────────────────────

function WeekTab({ d, onTab, preview = false }: { d: GuildDetail; onTab: (t: Tab) => void; preview?: boolean }) {
  const week = d.week;
  const manager = d.myRole === 'leader' || d.myRole === 'officer';
  const top = [...d.members].filter((m) => (m.weekXp ?? 0) > 0).sort((a, b) => (b.weekXp ?? 0) - (a.weekXp ?? 0)).slice(0, 3);
  return (
    <>
      {week && week.members >= 2 ? (
        <Section title="Streak">
          <Card accent={week.streakOn ? colors.gold : undefined}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="heading">{week.trained} of {week.members} trained</T>
              <T variant="tiny">{week.daysLeft === 0 ? 'Last day' : `${week.daysLeft} day${week.daysLeft === 1 ? '' : 's'} left`}</T>
            </Row>
            <View style={{ marginVertical: space.sm }}><ProgressBar value={week.trained} max={week.members} marker={week.streakNeeded} color={week.streakOn ? colors.gold : colors.lume} height={6} /></View>
            <T variant="small">
              {week.streakOn
                ? `Streak kept for this week${d.guild!.streakWeeks ? `: ${d.guild!.streakWeeks + 1} in a row on Monday` : ''}.`
                : `${week.streakNeeded} need to train for the streak to hold. Any workout counts, and rest days are fine.`}
            </T>
            {d.guild!.bestStreakWeeks ? <T variant="tiny" style={{ marginTop: space.xs }}>Best streak: {d.guild!.bestStreakWeeks} weeks</T> : null}
          </Card>
        </Section>
      ) : null}

      {d.league ? (
        <Section title={`${d.league.name} league`} action="Table" onAction={() => router.push('/guilds')}>
          <Card>
            <View style={{ alignItems: 'center', marginBottom: space.sm }}>
              <LeagueCrest leagueKey={d.league.key} size={96} />
            </View>
            {d.league.ranked ? (
              <>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T variant="heading">#{d.league.position} of {d.league.of}</T>
                  <T variant="bodyStrong" color={colors.gold}>{formatNumber(week?.score ?? 0)} per member</T>
                </Row>
                <T variant="small" style={{ marginTop: space.xs }}>
                  {d.league.promote && d.league.position! <= d.league.promote ? 'In the promotion zone. Hold it until Sunday.' : d.league.relegate && d.league.position! > d.league.of - d.league.relegate ? 'In the drop zone for now. There is still time.' : d.league.promote ? `The top ${d.league.promote} move up on Monday.` : 'More guilds need to join this tier before anyone moves.'}
                </T>
              </>
            ) : (
              <T variant="small">Guilds are ranked from {d.league.minMembers} members. Invite a few training partners to start climbing.</T>
            )}
          </Card>
        </Section>
      ) : null}

      <Section title="Shared goals">
        {d.quests.length === 0 ? <Card><T variant="small">No goals this week.</T></Card> : d.quests.map((q) => {
          const done = q.progress >= q.target;
          return (
            <Card key={q.key} style={{ marginBottom: space.sm }} accent={done ? colors.gold : undefined}>
              <Row align="flex-start">
                <View style={{ flex: 1 }}><T variant="heading">{q.title}</T><T variant="small">{q.description}</T></View>
                <Pill label={`${q.reward.xp} XP`} color={colors.gold} />
              </Row>
              <View style={{ marginTop: space.md }}><ProgressBar value={q.progress} max={q.target} color={done ? colors.gold : colors.lume} /></View>
              <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
                <T variant="tiny">{goalAmount(q.unit, q.progress)} of {goalAmount(q.unit, q.target)}</T>
                {!preview && q.myContribution ? <T variant="tiny" color={colors.gold}>You: {goalAmount(q.unit, q.myContribution)}</T> : null}
              </Row>
            </Card>
          );
        })}
        <T variant="tiny" style={{ marginTop: space.xs }}>Targets grow with the guild. Everyone who contributed gets the XP when a goal is reached.</T>
        {d.goals?.pending ? <Notice>Next week’s goals are set: they start on {formatDate(`${d.goals.pending.from}T12:00:00Z`)}.</Notice> : null}
        {d.myRole === 'leader' ? <Button small variant="ghost" icon="edit" label="Choose goals" onPress={() => router.push({ pathname: '/guilds/goals', params: { id: d.guild!.id } })} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
      </Section>

      {!preview ? <DuelCard d={d} manager={manager} /> : null}

      {!preview && d.nextEvent ? (
        <Section title="Next group session" action="All" onAction={() => onTab('events')}>
          <Card onPress={() => onTab('events')} label={d.nextEvent.title}>
            <Row>
              <Icon name="clock" color={colors.gold} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{d.nextEvent.title}</T>
                <T variant="tiny">{formatDate(d.nextEvent.startsAt)} · {formatTime(d.nextEvent.startsAt)} · {d.nextEvent.going} going</T>
              </View>
              <Icon name="chevronRight" size={16} color={colors.textFaint} />
            </Row>
          </Card>
        </Section>
      ) : null}

      {!preview && top.length ? (
        <Section title="Leading the way" action="Everyone" onAction={() => onTab('members')}>
          <Card style={{ paddingVertical: space.xs }}>
            {top.map((m, i) => <PlayerRow key={m.player.userId} player={m.player} position={i + 1} right={<T variant="bodyStrong" color={colors.gold}>{formatNumber(m.weekXp ?? 0)} XP</T>} />)}
          </Card>
          {week?.myXp ? <T variant="tiny" center style={{ marginTop: space.xs }}>You have added {formatNumber(week.myXp)} XP this week.</T> : null}
        </Section>
      ) : null}

      {!preview && d.unlocks?.next.length ? (
        <Section title="Next unlocks">
          <Card>
            {d.unlocks.next.map((u) => (
              <Row key={`${u.level}-${u.label}`} style={{ paddingVertical: space.xs }}>
                <Icon name="lock" size={14} color={colors.textFaint} />
                <T variant="small" style={{ flex: 1 }}>{u.label}</T>
                <T variant="tiny">Level {u.level}</T>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}
    </>
  );
}

function DuelCard({ d, manager }: { d: GuildDetail; manager: boolean }) {
  const duels = useGuildDuels(d.guild!.id);
  const accept = useApiMutation<string>((duelId) => ({ path: `/guilds/duels/${duelId}/accept`, method: 'POST' }));
  const decline = useApiMutation<string>((duelId) => ({ path: `/guilds/duels/${duelId}/decline`, method: 'POST' }));
  const cancel = useApiMutation<string>((duelId) => ({ path: `/guilds/duels/${duelId}/cancel`, method: 'POST' }));
  const current = duels.data?.current;
  const record = duels.data?.record;
  const error = accept.error ?? decline.error ?? cancel.error;
  const canChallenge = manager && !current && (d.guild!.members ?? d.members.length) >= (d.league?.minMembers ?? 3);
  if (!current && !canChallenge && !record?.won && !record?.lost && !record?.drawn) return null;
  return (
    <Section title="Guild duel" action={canChallenge ? 'Challenge' : undefined} onAction={() => router.push({ pathname: '/guilds/duel-new', params: { id: d.guild!.id } })}>
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      {current ? <DuelView duel={current} manager={manager} onAccept={() => accept.mutate(current.id)} onDecline={() => decline.mutate(current.id)} onCancel={() => cancel.mutate(current.id)} busy={accept.isPending || decline.isPending || cancel.isPending} /> : (
        <Card onPress={canChallenge ? () => router.push({ pathname: '/guilds/duel-new', params: { id: d.guild!.id } }) : undefined} label="Challenge a guild">
          <Row>
            <Icon name="swords" color={colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{canChallenge ? 'Challenge another guild' : 'No duel right now'}</T>
              <T variant="tiny">A week of training, scored as XP per member.{record && (record.won || record.lost || record.drawn) ? ` Record ${record.won}W ${record.lost}L ${record.drawn}D.` : ''}</T>
            </View>
            {canChallenge ? <Icon name="chevronRight" size={16} color={colors.textFaint} /> : null}
          </Row>
        </Card>
      )}
    </Section>
  );
}

function DuelView({ duel, manager, onAccept, onDecline, onCancel, busy }: { duel: GuildDuelView; manager: boolean; onAccept: () => void; onDecline: () => void; onCancel: () => void; busy: boolean }) {
  const lead = duel.us.score - duel.them.score;
  return (
    <Card accent={duel.status === 'active' ? (lead >= 0 ? colors.gold : colors.danger) : undefined}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flex: 1 }}>
          <GuildEmblem emblem={duel.us.emblem} photoUrl={duel.us.photoUrl} frame={duel.us.frame} size={48} />
          <T variant="tiny" numberOfLines={1} style={{ marginTop: space.xs }}>{duel.us.name}</T>
          {duel.status === 'active' ? <T variant="number" color={lead >= 0 ? colors.gold : colors.text}>{formatNumber(duel.us.score)}</T> : null}
        </View>
        <T variant="label">vs</T>
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${duel.them.name}`)} onPress={() => router.push(`/guilds/${duel.them.id}`)} style={{ alignItems: 'center', flex: 1 }}>
          <GuildEmblem emblem={duel.them.emblem} photoUrl={duel.them.photoUrl} frame={duel.them.frame} size={48} />
          <T variant="tiny" numberOfLines={1} style={{ marginTop: space.xs }}>{duel.them.name}</T>
          {duel.status === 'active' ? <T variant="number" color={lead < 0 ? colors.gold : colors.text}>{formatNumber(duel.them.score)}</T> : null}
        </Pressable>
      </Row>
      <T variant="small" center style={{ marginTop: space.md }}>
        {duel.status === 'pending'
          ? duel.incoming ? `${duel.them.name} challenged you to a ${duel.durationDays}-day duel.` : `Waiting for ${duel.them.name} to answer.`
          : duel.notStarted ? `Starts ${formatDate(`${duel.startsOn}T12:00:00Z`)}. XP per member decides it.` : `XP per member · ${duel.daysLeft === 0 ? 'last day' : `${duel.daysLeft} days left`}. Win ${duel.rewards.win} XP each, or ${duel.rewards.participation} for taking part.`}
      </T>
      {duel.status === 'pending' && manager ? (
        <Row style={{ marginTop: space.md }}>
          {duel.incoming ? (
            <>
              <Button label="Decline" variant="ghost" onPress={onDecline} disabled={busy} style={{ flex: 1 }} />
              <Button label="Accept" onPress={onAccept} loading={busy} style={{ flex: 1 }} />
            </>
          ) : <Button label="Withdraw challenge" variant="ghost" onPress={onCancel} loading={busy} style={{ flex: 1 }} />}
        </Row>
      ) : null}
    </Card>
  );
}

// ───────────────────────── Activity feed ─────────────────────────

function FeedTab({ id }: { id: string }) {
  const feed = useGuildFeed(id);
  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Section title="Guild activity">
      <Async query={feed}>
        {() =>
          items.length === 0 ? (
            <EmptyState icon="users" title="Quiet so far" body="Workouts from guild mates show up here for kudos, along with guild moments: new members, level-ups and league results." />
          ) : (
            <>
              {items.map((item) => (item.kind === 'activity' ? <ActivityPost key={item.id} item={item} player={item.player} canReact={!item.me} /> : <MomentRow key={item.id} item={item} />))}
              {feed.hasNextPage ? <Button label="See more" variant="ghost" small loading={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()} style={{ alignSelf: 'center' }} /> : null}
              <T variant="tiny" center style={{ marginTop: space.sm }}>Guild mates see type, time and headline numbers only. Turn this off in Settings → Privacy.</T>
            </>
          )
        }
      </Async>
    </Section>
  );
}

function momentText(item: Extract<GuildFeedItem, { kind: 'moment' }>): { icon: 'users' | 'star' | 'trophy' | 'swords' | 'clock' | 'flag' | 'flame' | 'banner'; text: string } {
  const p = item.payload as Record<string, string | number | boolean | null>;
  const who = item.player?.name ?? 'Someone';
  switch (item.type) {
    case 'joined': return { icon: 'users', text: `${who} joined the guild.` };
    case 'left': return { icon: 'users', text: `${who} left the guild.` };
    case 'founded': return { icon: 'banner', text: `${who} founded the guild.` };
    case 'level_up': return { icon: 'star', text: `The guild reached level ${p.level}.` };
    case 'pinned': return { icon: 'flag', text: `${who} pinned a new message.` };
    case 'event': return { icon: 'clock', text: `${who} planned ${p.title}.` };
    case 'duel_started': return { icon: 'swords', text: `A duel with ${p.rival} begins.` };
    case 'duel_result': return { icon: 'swords', text: p.outcome === 'won' ? `Duel won against ${p.rival}, ${p.ours} to ${p.theirs}.` : p.outcome === 'draw' ? `Duel with ${p.rival} drawn.` : `${p.rival} took the duel, ${p.theirs} to ${p.ours}.` };
    case 'week': {
      const league = p.outcome === 'promoted' ? `Promoted to ${p.to}!` : p.outcome === 'relegated' ? `Back to ${p.to}.` : p.position ? `#${p.position} of ${p.ranked} in ${p.from}.` : '';
      const streak = p.streakKept ? `Streak ${p.streakWeeks} week${p.streakWeeks === 1 ? '' : 's'}.` : '';
      return { icon: p.outcome === 'promoted' ? 'trophy' : 'flame', text: `Week done: ${p.trained} of ${p.members} trained. ${league} ${streak}`.trim() };
    }
    default: return { icon: 'banner', text: 'Something happened in the guild.' };
  }
}

function MomentRow({ item }: { item: Extract<GuildFeedItem, { kind: 'moment' }> }) {
  const { icon, text } = momentText(item);
  return (
    <Row style={{ paddingVertical: space.sm, paddingHorizontal: space.sm, marginBottom: space.sm, borderRadius: radius.md, backgroundColor: colors.surfaceRaised }} align="flex-start">
      <Icon name={icon} size={16} color={colors.gold} />
      <View style={{ flex: 1 }}>
        <T variant="small">{text}</T>
        <T variant="tiny">{relativeTime(item.at)}</T>
      </View>
    </Row>
  );
}

// ───────────────────────── Members ─────────────────────────

function MembersTab({ d }: { d: GuildDetail }) {
  const manager = d.myRole === 'leader' || d.myRole === 'officer';
  const [leaving, setLeaving] = useState(false);
  const leave = useApiMutation<void>(() => ({ path: `/guilds/${d.guild!.id}/leave`, method: 'POST' }));
  const [disbanding, setDisbanding] = useState(false);
  const disband = useApiMutation<void>(() => ({ path: `/guilds/${d.guild!.id}`, method: 'DELETE' }));
  const g = d.guild!;
  return (
    <>
      {manager ? <Requests id={g.id} /> : null}
      <MembersList d={d} />
      {leaving ? (
        <Card accent={colors.danger} style={{ marginTop: space.lg }}>
          <T variant="heading">Leave {g.name}?</T>
          <T variant="small" style={{ marginTop: space.xs }}>{d.myRole === 'leader' ? (d.members.length > 1 ? 'Leadership passes to an officer, or the longest-standing member.' : 'You are the last member: the guild will be dissolved.') : 'What you contributed stays with the guild.'}</T>
          {leave.error ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{errorMessage(leave.error)}</Notice></View> : null}
          <Row style={{ marginTop: space.md }}>
            <Button label="Stay" variant="ghost" onPress={() => setLeaving(false)} style={{ flex: 1 }} />
            <Button label="Leave" variant="danger" loading={leave.isPending} onPress={() => leave.mutate(undefined, { onSuccess: () => router.replace('/guilds') })} style={{ flex: 1 }} />
          </Row>
        </Card>
      ) : (
        <Button label="Leave guild" variant="ghost" onPress={() => { setLeaving(true); setDisbanding(false); }} style={{ marginTop: space.lg }} />
      )}
      {d.myRole === 'leader' ? (
        disbanding ? (
          <Card accent={colors.danger} style={{ marginTop: space.md }}>
            <T variant="heading">Disband {g.name}?</T>
            <T variant="small" style={{ marginTop: space.xs }}>The guild is deleted for all {d.members.length} members, with its XP, events and history. This cannot be undone.</T>
            {disband.error ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{errorMessage(disband.error)}</Notice></View> : null}
            <Row style={{ marginTop: space.md }}>
              <Button label="Keep guild" variant="ghost" onPress={() => setDisbanding(false)} style={{ flex: 1 }} />
              <Button label="Disband" variant="danger" loading={disband.isPending} onPress={() => disband.mutate(undefined, { onSuccess: () => router.replace('/guilds') })} style={{ flex: 1 }} />
            </Row>
          </Card>
        ) : (
          <Button label="Disband guild" variant="ghost" onPress={() => { setDisbanding(true); setLeaving(false); }} style={{ marginTop: space.sm }} />
        )
      ) : null}
    </>
  );
}

function Requests({ id }: { id: string }) {
  const requests = useGuildRequests(id);
  const accept = useApiMutation<string>((userId) => ({ path: `/guilds/${id}/requests/${userId}/accept`, method: 'POST' }));
  const decline = useApiMutation<string>((userId) => ({ path: `/guilds/${id}/requests/${userId}/decline`, method: 'POST' }));
  const list = requests.data?.requests ?? [];
  if (list.length === 0) return null;
  const error = accept.error ?? decline.error;
  return (
    <Section title={`Asking to join · ${list.length}`}>
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Card style={{ paddingVertical: space.xs }}>
        {list.map((r) => (
          <View key={r.player.userId} style={{ paddingVertical: space.xs }}>
            <PlayerRow player={r.player} right={<T variant="tiny">{relativeTime(r.createdAt)}</T>} />
            {r.message ? <T variant="small" style={{ marginLeft: 52, marginBottom: space.xs }}>“{r.message}”</T> : null}
            <Row gap={space.sm} style={{ marginLeft: 52, marginBottom: space.sm }}>
              <Button small label="Accept" onPress={() => accept.mutate(r.player.userId)} disabled={accept.isPending || decline.isPending} />
              <Button small variant="ghost" label="Decline" onPress={() => decline.mutate(r.player.userId)} disabled={accept.isPending || decline.isPending} />
            </Row>
          </View>
        ))}
      </Card>
    </Section>
  );
}

function MembersList({ d }: { d: GuildDetail }) {
  const me = useAuth((s) => s.user);
  const [view, setView] = useState<'week' | 'all'>('week');
  const [managing, setManaging] = useState<GuildMemberView | null>(null);
  const cheer = useApiMutation<string>((userId) => ({ path: `/guilds/${d.guild!.id}/members/${userId}/cheer`, method: 'POST' }));
  const member = !!d.myRole;
  const rows = [...d.members].sort((a, b) => (view === 'week' ? (b.weekXp ?? 0) - (a.weekXp ?? 0) : b.contributionXp - a.contributionXp));
  const canManage = (m: GuildMemberView) => m.player.userId !== me?.id && (d.myRole === 'leader' || (d.myRole === 'officer' && m.role === 'member'));
  return (
    <Section title={`Members · ${d.members.length} of ${d.guild!.memberLimit}`}>
      <Segmented<'week' | 'all'> value={view} onChange={setView} options={[{ value: 'week', label: 'This week' }, { value: 'all', label: 'All time' }]} />
      {cheer.error ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{errorMessage(cheer.error)}</Notice></View> : null}
      <Card style={{ paddingVertical: space.xs, marginTop: space.sm }}>
        {rows.map((m, i) => {
          const isMe = m.player.userId === me?.id;
          return (
            <PlayerRow
              key={m.player.userId}
              player={m.player}
              position={i + 1}
              highlight={isMe}
              right={
                <Row gap={space.sm}>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T variant="bodyStrong" color={colors.gold}>{formatNumber(view === 'week' ? (m.weekXp ?? 0) : m.contributionXp)}</T>
                    <Row gap={space.xxs}>
                      {m.trainedThisWeek ? <Icon name="check" size={11} color={colors.success} /> : null}
                      <T variant="tiny">{roleLabel(m.role)}</T>
                    </Row>
                  </View>
                  {member && m.canCheer ? <IconButton name="sparkle" label={`Cheer ${m.player.name} on`} color={colors.gold} onPress={() => cheer.mutate(m.player.userId)} /> : null}
                  {member && m.cheered && !isMe ? <Icon name="sparkle" size={14} color={colors.textFaint} /> : null}
                  {canManage(m) ? <IconButton name="more" label={`Manage ${m.player.name}`} onPress={() => setManaging(m)} /> : null}
                </Row>
              }
            />
          );
        })}
      </Card>
      <T variant="tiny" center style={{ marginTop: space.sm }}>
        {view === 'week' ? 'XP earned this week. A tick means they trained.' : 'XP earned since joining. It stays with the guild if they leave.'}
        {member && d.week ? ` You have ${d.week.cheersLeft} cheer${d.week.cheersLeft === 1 ? '' : 's'} left this week (✦).` : ''}
      </T>
      {managing ? <ManageSheet d={d} m={managing} onClose={() => setManaging(null)} /> : null}
    </Section>
  );
}

/** Leader and officer actions on one member, each confirmed: nothing here should happen on a stray tap. */
function ManageSheet({ d, m, onClose }: { d: GuildDetail; m: GuildMemberView; onClose: () => void }) {
  const id = d.guild!.id;
  const setRole = useApiMutation<string>((role) => ({ path: `/guilds/${id}/members/${m.player.userId}/role`, method: 'POST', body: { role } }));
  const kick = useApiMutation<void>(() => ({ path: `/guilds/${id}/members/${m.player.userId}`, method: 'DELETE' }));
  const leader = d.myRole === 'leader';
  const confirm = (title: string, body: string, action: string, run: () => void, destructive = false) =>
    dialog.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: destructive ? 'destructive' : 'default', onPress: run }]);
  const done = { onSuccess: onClose };
  const error = setRole.error ?? kick.error;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={trMaybe('Close')} />
        <View style={styles.sheet}>
          <Row style={{ marginBottom: space.sm }}>
            <Avatar photoUrl={m.player.photoUrl} appearance={m.player.appearance} raceKey={m.player.raceKey} size={40} />
            <View style={{ flex: 1 }}><T variant="title">{m.player.name}</T><T variant="tiny">{roleLabel(m.role)} · joined {formatDate(m.joinedAt, false)}</T></View>
          </Row>
          {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
          <ListItem icon="users" title="View profile" onPress={() => { onClose(); router.push(`/players/${m.player.userId}`); }} />
          {leader ? (
            <>
              <ListItem icon="shield" title={m.role === 'officer' ? 'Make member' : 'Make officer'} detail={m.role === 'officer' ? 'They can no longer answer requests or remove members.' : 'Officers answer join requests, plan sessions, pin notes and can remove members.'} onPress={() => setRole.mutate(m.role === 'officer' ? 'member' : 'officer', done)} />
              <ListItem icon="crest" title="Hand over leadership" detail="You become an officer." onPress={() => confirm(`Make ${m.player.name} leader?`, 'You will become an officer. Only the new leader can undo this.', 'Hand over', () => setRole.mutate('leader', done))} />
            </>
          ) : null}
          <ListItem icon="close" title="Remove from guild" destructive onPress={() => confirm(`Remove ${m.player.name}?`, 'They leave the guild. What they contributed stays. They can join again if the guild is open.', 'Remove', () => kick.mutate(undefined, done), true)} />
          <Button label="Close" variant="ghost" onPress={onClose} style={{ marginTop: space.sm }} />
        </View>
      </View>
    </Modal>
  );
}

// ───────────────────────── Group sessions ─────────────────────────

function EventsTab({ id }: { id: string }) {
  const events = useGuildEvents(id);
  return (
    <Async query={events}>
      {(b) => (
        <>
          <Section title="Upcoming sessions" action={b.canCreate ? 'Plan one' : undefined} onAction={() => router.push({ pathname: '/guilds/event-new', params: { id } })}>
            <T variant="small" style={{ marginBottom: space.md }}>Train together: everyone who goes and logs a matching workout gets {b.bonusXp} XP, once at least two of you did.</T>
            {b.upcoming.length === 0 ? (
              <EmptyState icon="clock" title="Nothing planned" body={b.canCreate ? 'Plan a run, a class or a match for the guild.' : 'Leaders and officers plan group sessions.'} action={b.canCreate ? 'Plan a session' : undefined} onAction={b.canCreate ? () => router.push({ pathname: '/guilds/event-new', params: { id } }) : undefined} />
            ) : b.upcoming.map((e) => <EventCard key={e.id} e={e} />)}
          </Section>
          {b.recent.length ? (
            <Section title="Last week">
              {b.recent.map((e) => <EventCard key={e.id} e={e} />)}
            </Section>
          ) : null}
        </>
      )}
    </Async>
  );
}

function EventCard({ e }: { e: GuildEventView }) {
  const go = useApiMutation<void>(() => ({ path: `/guilds/events/${e.id}/rsvp`, method: e.imGoing ? 'DELETE' : 'PUT' }));
  const cancel = useApiMutation<void>(() => ({ path: `/guilds/events/${e.id}`, method: 'DELETE' }));
  const confirmCancel = () => dialog.alert(`Cancel ${e.title}?`, 'Everyone who said they are going will be told.', [{ text: 'Keep it', style: 'cancel' }, { text: 'Cancel session', style: 'destructive', onPress: () => cancel.mutate() }]);
  const error = go.error ?? cancel.error;
  return (
    <Card style={{ marginBottom: space.sm, opacity: e.past ? 0.75 : 1 }} accent={e.imGoing && !e.past ? colors.gold : undefined}>
      <Row align="flex-start">
        <View style={{ alignItems: 'center', width: 44 }}>
          <T variant="label">{new Date(e.startsAt).toLocaleDateString(dateLocale(), { weekday: 'short' })}</T>
          <T variant="heading">{new Date(e.startsAt).getDate()}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T variant="heading">{e.title}</T>
          <T variant="tiny">{formatTime(e.startsAt)} · {e.durationMin} min{e.typeName ? ` · ${e.typeName}` : ''}{e.location ? ` · ${e.location}` : ''}</T>
          {e.note ? <T variant="small" style={{ marginTop: space.xs }}>{e.note}</T> : null}
        </View>
      </Row>
      {e.attendees.length ? (
        <Row gap={space.xs} style={{ marginTop: space.sm }}>
          {e.attendees.slice(0, 6).map((p) => <Avatar key={p.userId} photoUrl={p.photoUrl} appearance={p.appearance} raceKey={p.raceKey} size={26} label={p.name} />)}
          <T variant="tiny">{e.going} going</T>
        </Row>
      ) : null}
      {error ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{errorMessage(error)}</Notice></View> : null}
      {!e.past ? (
        <Row style={{ marginTop: space.md }}>
          <Button small label={e.imGoing ? "I'm going ✓" : "I'm going"} variant={e.imGoing ? 'secondary' : 'primary'} onPress={() => go.mutate()} loading={go.isPending} style={{ flex: 1 }} />
          {e.canCancel ? <Button small variant="ghost" label="Cancel" onPress={confirmCancel} /> : null}
        </Row>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  pinned: { alignSelf: 'stretch', marginTop: space.lg, padding: space.md, borderRadius: radius.md, backgroundColor: colors.goldSoft },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, paddingBottom: space.xxl },
});
