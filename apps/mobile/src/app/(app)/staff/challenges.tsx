import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useUniverses } from '@/api/hooks';
import { useCreateCommunityChallenge } from '@/api/staff';
import { Button, Chip, Field, Notice, NumberField, Screen, T } from '@/components/ui';
import { OBJECTIVE_TEMPLATES } from '@/lib/objectives';
import { space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const DURATIONS = [7, 14, 21, 28, 31];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function StaffChallenges() {
  const universes = useUniverses();
  const create = useCreateCommunityChallenge();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [templateKey, setTemplateKey] = useState(OBJECTIVE_TEMPLATES[0]!.key);
  const [days, setDays] = useState(7);
  const [target, setTarget] = useState<number | null>(OBJECTIVE_TEMPLATES[0]!.weeklyDefault);
  const [rewardXp, setRewardXp] = useState<number | null>(150);
  const [startsOn, setStartsOn] = useState('');
  const [universeKey, setUniverseKey] = useState<string | null>(null);

  const template = OBJECTIVE_TEMPLATES.find((t) => t.key === templateKey)!;
  const apiError = create.error instanceof ApiError ? create.error : null;
  const badDate = startsOn.trim() !== '' && !DATE.test(startsOn.trim());

  const reset = () => { setTitle(''); setDescription(''); setStartsOn(''); };
  const submit = () =>
    create.mutate(
      { title: title.trim(), description: description.trim(), objective: template.build(target ?? 0), durationDays: days, rewardXp: rewardXp ?? 0, ...(startsOn.trim() ? { startsOn: startsOn.trim() } : {}), ...(universeKey ? { universeKey } : {}) },
      { onSuccess: reset },
    );

  return (
    <Screen title="Community challenge" subtitle="Open to every athlete, with a reward you set" back footer={<Button label="Create challenge" loading={create.isPending} disabled={title.trim().length < 3 || !target || rewardXp === null || badDate} onPress={submit} />}>
      {create.data ? <Notice tone="success" title={`“${create.data.title}” is live`}>{`Runs ${create.data.startsOn} to ${create.data.endsOn}.`}</Notice> : null}
      {create.error ? <Notice tone="danger" title={errorMessage(create.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : 'Nothing was created.'}</Notice> : null}

      <Field label="Title" value={title} onChangeText={setTitle} maxLength={60} placeholder={trMaybe('The long thaw')} error={apiError?.issueFor('title')} />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={400} multiline style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />

      <T variant="label" style={{ marginBottom: space.sm }}>Goal</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
        {OBJECTIVE_TEMPLATES.map((t) => <Chip key={t.key} label={t.label} selected={templateKey === t.key} onPress={() => { setTemplateKey(t.key); setTarget(Math.round(t.weeklyDefault * (days / 7))); }} />)}
      </View>

      <T variant="label" style={{ marginBottom: space.sm }}>Length</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
        {DURATIONS.map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => { setDays(d); setTarget(Math.round(template.weeklyDefault * (d / 7))); }} />)}
      </View>

      <NumberField label="Target" unit={template.unit} value={target} onChange={setTarget} decimals={false} error={apiError?.issueFor('objective')} hint="The server rejects targets above the healthy limits and tells you why." />
      <NumberField label="Reward" unit="XP" value={rewardXp} onChange={setRewardXp} decimals={false} error={apiError?.issueFor('rewardXp')} />
      <Field label="Starts on (optional)" value={startsOn} onChangeText={setStartsOn} placeholder={trMaybe('YYYY-MM-DD, today if empty')} autoCapitalize="none" error={badDate ? 'Use the format YYYY-MM-DD.' : apiError?.issueFor('startsOn')} />

      <T variant="label" style={{ marginBottom: space.sm }}>Realm</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg }}>
        <Chip label="Common realm" selected={universeKey === null} onPress={() => setUniverseKey(null)} />
        {(universes.data?.universes ?? []).filter((u) => u.key !== 'common_realm').map((u) => <Chip key={u.key} label={u.name} selected={universeKey === u.key} onPress={() => setUniverseKey(u.key)} />)}
      </View>
    </Screen>
  );
}
