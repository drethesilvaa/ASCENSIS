import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useFriends, useMyGuilds } from '@/api/hooks';
import type { ChallengeDetail } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Button, Card, Chip, Field, Icon, Notice, NumberField, Screen, Section, Segmented, T } from '@/components/ui';
import { OBJECTIVE_TEMPLATES } from '@/lib/objectives';
import { colors, space } from '@/theme';
import { PaidGate } from '@/components/billing/PaidGate';

type Scope = 'individual' | 'friends' | 'guild';
const DURATIONS = [7, 14, 21, 28];

function NewChallengeScreen() {
  const friends = useFriends();
  const myGuilds = useMyGuilds();
  const guilds = myGuilds.data?.guilds ?? [];
  const create = useApiMutation<Record<string, unknown>, ChallengeDetail>((body) => ({ path: '/challenges', method: 'POST', body }));

  const [scope, setScope] = useState<Scope>('individual');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [templateKey, setTemplateKey] = useState(OBJECTIVE_TEMPLATES[0]!.key);
  const [days, setDays] = useState(7);
  const [target, setTarget] = useState<number | null>(OBJECTIVE_TEMPLATES[0]!.weeklyDefault);
  const [invited, setInvited] = useState<string[]>([]);
  const [pickedGuild, setPickedGuild] = useState<string | null>(null);
  const guildId = pickedGuild ?? guilds[0]?.id ?? null;

  const template = OBJECTIVE_TEMPLATES.find((t) => t.key === templateKey)!;
  // Multi-week challenges are checked against the monthly ceiling on the server: four weeks' worth.
  const max = days <= 7 ? template.weeklyMax : template.weeklyMax * 4;
  const overLimit = target !== null && target > max;
  const apiError = create.error instanceof ApiError ? create.error : null;

  const submit = () =>
    create.mutate(
      { scope, title: title.trim(), description: description.trim(), objective: template.build(target ?? 0), durationDays: days, inviteUserIds: scope === 'friends' ? invited : [], ...(scope === 'guild' && guildId ? { guildId } : {}) },
      { onSuccess: (c) => router.replace(`/challenges/${c.challenge.id}`) },
    );

  return (
    <Screen title="New challenge" back footer={<Button label="Create challenge" onPress={submit} loading={create.isPending} disabled={title.trim().length < 3 || !target || overLimit || (scope === 'friends' && invited.length === 0) || (scope === 'guild' && !guildId)} />}>
      {create.error ? <Notice tone="danger" title={errorMessage(create.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : 'Nothing was created.'}</Notice> : null}

      <T variant="label" style={{ marginBottom: space.xs }}>Who is it for</T>
      <Segmented<Scope> value={scope} onChange={setScope} options={[{ value: 'individual', label: 'Just me' }, { value: 'friends', label: 'Friends' }, { value: 'guild', label: guilds.length > 1 ? 'A guild' : 'My guild' }]} />
      {scope === 'guild' && !guilds.length ? <View style={{ marginTop: space.md }}><Notice tone="warning">Join a guild to create a guild challenge.</Notice></View> : null}
      {scope === 'guild' && guilds.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
          {guilds.map((g) => <Chip key={g.id} label={`${g.name} [${g.tag}]`} selected={guildId === g.id} onPress={() => setPickedGuild(g.id)} />)}
        </View>
      ) : null}

      <View style={{ height: space.lg }} />
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={60} placeholder="Twenty before the snow" error={apiError?.issueFor('title')} />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={400} multiline style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />

      <T variant="label" style={{ marginBottom: space.sm }}>Goal</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
        {OBJECTIVE_TEMPLATES.map((t) => <Chip key={t.key} label={t.label} selected={templateKey === t.key} onPress={() => { setTemplateKey(t.key); setTarget(Math.round(t.weeklyDefault * (days / 7))); }} />)}
      </View>

      <T variant="label" style={{ marginBottom: space.sm }}>Length</T>
      <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.lg }}>
        {DURATIONS.map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => { setDays(d); setTarget(Math.round(template.weeklyDefault * (d / 7))); }} />)}
      </View>

      <NumberField label="Target" unit={template.unit} value={target} onChange={setTarget} decimals={false} error={overLimit ? `At most ${max} ${template.unit} for a ${days}-day challenge.` : undefined} hint={`Up to ${max} ${template.unit}. Challenges are kept within healthy limits and always leave room for rest.`} />

      {scope === 'friends' ? (
        <Section title="Invite friends" style={{ marginTop: 0 }}>
          {(friends.data?.friends.length ?? 0) === 0 ? (
            <Card onPress={() => router.push('/friends')}><T variant="small" center>You have no friends added yet. Find some first.</T></Card>
          ) : (
            <Card style={{ paddingVertical: space.xs }}>
              {friends.data!.friends.map((f) => {
                const on = invited.includes(f.player.userId);
                return <PlayerRow key={f.player.userId} player={f.player} highlight={on} onPress={() => setInvited(on ? invited.filter((x) => x !== f.player.userId) : [...invited, f.player.userId])} right={<Icon name={on ? 'check' : 'plus'} size={18} color={on ? colors.gold : colors.textFaint} />} />;
              })}
            </Card>
          )}
        </Section>
      ) : null}

      <Notice>Completing a challenge you created pays a flat 50 XP. Progress is counted by the server from your logged activities.</Notice>
    </Screen>
  );
}

export default function NewChallenge() {
  return <PaidGate feature="challenges"><NewChallengeScreen /></PaidGate>;
}
