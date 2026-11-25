import { addDays, challengeTargetRange } from '@ascensis/engine';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useChallenges, useFriends, useMyGuilds } from '@/api/hooks';
import type { ChallengeDetail } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Button, Card, Chip, Dotted, Field, Icon, Notice, NumberField, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { amount, localToday } from '@/lib/challenges';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { describeObjective, OBJECTIVE_TEMPLATES } from '@/lib/objectives';
import { colors, space } from '@/theme';

type Scope = 'individual' | 'friends' | 'guild';
type Start = '0' | '1';
const DURATIONS = [7, 14, 21, 28];
const MAX_INVITES = 20;
const REWARD_XP = 50;
const FRIEND_SEARCH_FROM = 8;

/** One tap fills the form with a sensible challenge; everything stays editable. */
const PRESETS: { label: string; templateKey: string; days: number; target: number }[] = [
  { label: 'Run 20 km in a week', templateKey: 'run_km', days: 7, target: 20 },
  { label: 'Train 8 days in two weeks', templateKey: 'active_days', days: 14, target: 8 },
  { label: '5 good nights of sleep', templateKey: 'sleep', days: 7, target: 5 },
  { label: 'Mobility twice a week for a month', templateKey: 'mobility', days: 28, target: 8 },
];

const templateFor = (key: string) => OBJECTIVE_TEMPLATES.find((t) => t.key === key) ?? OBJECTIVE_TEMPLATES[0]!;
const rangeFor = (key: string, days: number) => challengeTargetRange(templateFor(key).build(1), days) ?? { min: 1, max: 1 };
const clamp = (n: number, r: { min: number; max: number }) => Math.max(r.min, Math.min(r.max, n));
const defaultTarget = (key: string, days: number) => clamp(Math.round(templateFor(key).weeklyDefault * (days / 7)), rangeFor(key, days));

function NewChallengeScreen() {
  const friends = useFriends();
  const myGuilds = useMyGuilds();
  const board = useChallenges();
  const guilds = myGuilds.data?.guilds ?? [];
  const create = useApiMutation<Record<string, unknown>, ChallengeDetail>((body) => ({ path: '/challenges', method: 'POST', body }));

  const [templateKey, setTemplateKey] = useState(OBJECTIVE_TEMPLATES[0]!.key);
  const [days, setDays] = useState(7);
  const [start, setStart] = useState<Start>('0');
  const [target, setTarget] = useState<number | null>(defaultTarget(OBJECTIVE_TEMPLATES[0]!.key, 7));
  // Once the athlete types a target, changing the goal or length keeps it (within the new limits) instead of resetting it.
  const [targetTouched, setTargetTouched] = useState(false);
  const [scope, setScope] = useState<Scope>('individual');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [invited, setInvited] = useState<string[]>([]);
  const [friendQuery, setFriendQuery] = useState('');
  const [pickedGuild, setPickedGuild] = useState<string | null>(null);
  const guildId = pickedGuild ?? guilds[0]?.id ?? null;
  const guild = guilds.find((g) => g.id === guildId);

  const template = templateFor(templateKey);
  const range = rangeFor(templateKey, days);
  const objective = template.build(target ?? 0);
  const suggestedTitle = tr(describeObjective(template.build(target ?? range.min)));
  const finalTitle = title.trim() || suggestedTitle;
  const startsOn = addDays(localToday(), Number(start));
  const endsOn = addDays(startsOn, days - 1);
  const capacity = board.data?.capacity;
  const full = !!capacity && capacity.used >= capacity.max;
  const apiError = create.error instanceof ApiError ? create.error : null;

  const targetError = target === null ? undefined : target > range.max ? `At most ${range.max} ${template.unit} for a ${days}-day challenge.` : target < range.min ? `At least ${range.min} ${template.unit} for a ${days}-day challenge.` : undefined;
  // The first reason the challenge cannot be created yet, said out loud rather than a silently disabled button.
  const blocker = full
    ? 'You are in three challenges already. A place frees up when one ends.'
    : !target ? 'Set a target.'
    : targetError ? targetError
    : scope === 'friends' && invited.length === 0 ? 'Invite at least one friend.'
    : scope === 'guild' && !guildId ? 'Join a guild to create a guild challenge.'
    : finalTitle.length < 3 ? 'Give it a title of at least 3 characters.'
    : null;

  const pickTemplate = (key: string, nextDays = days) => {
    setTemplateKey(key);
    setTarget((t) => (targetTouched && t !== null && key === templateKey ? clamp(t, rangeFor(key, nextDays)) : defaultTarget(key, nextDays)));
    if (key !== templateKey) setTargetTouched(false);
  };
  const pickDays = (d: number) => {
    setDays(d);
    setTarget((t) => (targetTouched && t !== null ? clamp(t, rangeFor(templateKey, d)) : defaultTarget(templateKey, d)));
  };
  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setTemplateKey(p.templateKey);
    setDays(p.days);
    setTarget(clamp(p.target, rangeFor(p.templateKey, p.days)));
    setTargetTouched(true);
    setTitle(tr(p.label));
  };

  const visibleFriends = useMemo(() => {
    const list = friends.data?.friends ?? [];
    const q = friendQuery.trim().toLowerCase();
    return q ? list.filter((f) => f.player.name.toLowerCase().includes(q)) : list;
  }, [friends.data, friendQuery]);
  const friendCount = friends.data?.friends.length ?? 0;

  const submit = () =>
    create.mutate(
      { scope, title: finalTitle, description: description.trim(), objective, durationDays: days, startsIn: Number(start), inviteUserIds: scope === 'friends' ? invited : [], ...(scope === 'guild' && guildId ? { guildId } : {}) },
      { onSuccess: (c) => router.replace(`/challenges/${c.challenge.id}`) },
    );

  const who = scope === 'individual' ? 'Just you' : scope === 'friends' ? (invited.length === 1 ? 'You and 1 friend' : `You and ${invited.length} friends`) : guild ? `${guild.name} [${guild.tag}]` : 'Your guild';

  return (
    <Screen
      title="New challenge"
      back
      footer={
        <View>
          {blocker ? <T variant="tiny" center color={colors.warning} style={{ marginBottom: space.xs }}>{blocker}</T> : null}
          <Button label="Create challenge" onPress={submit} loading={create.isPending} disabled={!!blocker} />
        </View>
      }>
      {create.error ? <Notice tone="danger" title={errorMessage(create.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : 'Nothing was created.'}</Notice> : null}
      {full ? <View style={{ marginBottom: space.md }}><Notice tone="warning">You are in three challenges already. A place frees up when one ends.</Notice></View> : null}

      <T variant="label" style={{ marginBottom: space.sm }}>Quick start</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
        {PRESETS.map((p) => <Chip key={p.label} label={p.label} icon="sparkle" onPress={() => applyPreset(p)} />)}
      </View>

      <T variant="label" style={{ marginBottom: space.sm }}>Goal</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
        {OBJECTIVE_TEMPLATES.map((t) => <Chip key={t.key} label={t.label} icon={t.icon} selected={templateKey === t.key} onPress={() => pickTemplate(t.key)} />)}
      </View>

      <T variant="label" style={{ marginBottom: space.sm }}>Length</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
        {DURATIONS.map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => pickDays(d)} />)}
      </View>

      <T variant="label" style={{ marginBottom: space.xs }}>Starts</T>
      <Segmented<Start> value={start} onChange={setStart} options={[{ value: '0', label: 'Today' }, { value: '1', label: 'Tomorrow' }]} />
      <T variant="tiny" style={{ marginTop: space.xs, marginBottom: space.lg }}>{start === '1' ? 'Everyone gets the same full days.' : 'Anything you have logged today already counts.'}</T>

      <NumberField
        label="Target"
        unit={template.unit}
        value={target}
        onChange={(v) => { setTarget(v); setTargetTouched(true); }}
        decimals={false}
        error={targetError}
        hint={`Between ${range.min} and ${range.max} ${template.unit}. Challenges are kept within healthy limits and always leave room for rest.`}
      />

      <T variant="label" style={{ marginBottom: space.xs }}>Who is it for</T>
      <Segmented<Scope> value={scope} onChange={setScope} options={[{ value: 'individual', label: 'Personal' }, { value: 'friends', label: 'Friends' }, { value: 'guild', label: guilds.length > 1 ? 'A guild' : 'My guild' }]} />
      {scope === 'guild' && !guilds.length ? <View style={{ marginTop: space.md }}><Notice tone="warning">Join a guild to create a guild challenge.</Notice></View> : null}
      {scope === 'guild' && guilds.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
          {guilds.map((g) => <Chip key={g.id} label={`${g.name} [${g.tag}]`} selected={guildId === g.id} onPress={() => setPickedGuild(g.id)} />)}
        </View>
      ) : null}

      {scope === 'friends' ? (
        <Section title="Invite friends" action={friendCount > 0 ? `${invited.length} of ${Math.min(MAX_INVITES, friendCount)}` : undefined} style={{ marginTop: space.md }}>
          {friendCount === 0 ? (
            <Card onPress={() => router.push('/friends')}><T variant="small" center>You have no friends added yet. Find some first.</T></Card>
          ) : (
            <>
              {friendCount > FRIEND_SEARCH_FROM ? <Field label="Search friends" value={friendQuery} onChangeText={setFriendQuery} autoCapitalize="none" autoCorrect={false} /> : null}
              <Card style={{ paddingVertical: space.xs }}>
                {visibleFriends.map((f) => {
                  const on = invited.includes(f.player.userId);
                  const capped = !on && invited.length >= MAX_INVITES;
                  return <PlayerRow key={f.player.userId} player={f.player} highlight={on} onPress={capped ? () => {} : () => setInvited(on ? invited.filter((x) => x !== f.player.userId) : [...invited, f.player.userId])} right={<Icon name={on ? 'check' : 'plus'} size={18} color={on ? colors.gold : capped ? colors.line : colors.textFaint} />} />;
                })}
                {visibleFriends.length === 0 ? <T variant="small" center style={{ paddingVertical: space.md }}>No friend by that name.</T> : null}
              </Card>
              {invited.length >= MAX_INVITES ? <T variant="tiny" style={{ marginTop: space.xs }}>{`You can invite up to ${MAX_INVITES} friends.`}</T> : null}
            </>
          )}
        </Section>
      ) : null}

      <View style={{ height: space.lg }} />
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={60} placeholder={suggestedTitle} hint={title.trim() ? undefined : 'Leave it empty to use the suggestion.'} error={apiError?.issueFor('title')} />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={400} multiline style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />

      <Section title="Preview" style={{ marginTop: 0 }}>
        <Card accent={colors.lume}>
          <T variant="heading" numberOfLines={2}>{finalTitle}</T>
          <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
            <Pill label={target ? describeObjective(objective) : `${template.label}`} color={colors.lume} icon="flag" />
            <Pill label={`${REWARD_XP} XP`} color={colors.gold} />
          </Row>
          <T variant="tiny" style={{ marginTop: space.sm }}><Dotted parts={[`${formatDate(startsOn, false)} → ${formatDate(endsOn, false)}`, `${days} days`]} /></T>
          <T variant="tiny">{who}</T>
          {target ? <T variant="tiny">{`About ${amount(target / (days / 7), template.unit)} a week`}</T> : null}
        </Card>
      </Section>

      <Notice>Completing a challenge you created pays a flat 50 XP. Progress is counted by the server from your logged activities.</Notice>
    </Screen>
  );
}

export default function NewChallenge() {
  return <NewChallengeScreen />;
}
