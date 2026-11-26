import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { useCreateTemplate, type OrganisationObjective } from '@/api/community';
import { Button, Chip, Field, Notice, NumberField, Row, Screen, Section, T } from '@/components/ui';
import { OBJECTIVE_TEMPLATES } from '@/lib/objectives';
import { space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/** A reusable organisation challenge. Launched later with a start date and length. */
export default function NewTemplate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const create = useCreateTemplate(id);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [goalKey, setGoalKey] = useState(OBJECTIVE_TEMPLATES[0]!.key);
  const goal = OBJECTIVE_TEMPLATES.find((g) => g.key === goalKey)!;
  const [target, setTarget] = useState<number | null>(goal.weeklyDefault * 2);
  const [rewardXp, setRewardXp] = useState<number | null>(30);
  const [prize, setPrize] = useState('');
  const apiError = create.error instanceof ApiError ? create.error : null;

  const valid = title.trim().length >= 3 && !!target && target > 0 && rewardXp !== null && rewardXp >= 0 && rewardXp <= 50;
  const save = () =>
    create.mutate(
      { title: title.trim(), description: description.trim(), objective: goal.build(target ?? 0) as unknown as OrganisationObjective, rewardXp: rewardXp ?? 0, prize: prize.trim() },
      { onSuccess: () => router.back() },
    );

  return (
    <Screen title="New challenge template" back footer={<Button label="Save template" disabled={!valid} loading={create.isPending} onPress={save} />}>
      {create.error ? <Notice tone="danger" title={errorMessage(create.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : 'Nothing was saved.'}</Notice> : null}
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={60} placeholder={trMaybe('Spring mileage')} />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={400} multiline style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />

      <Section title="Goal for each member" style={{ marginTop: 0 }}>
        <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.md }}>
          {OBJECTIVE_TEMPLATES.map((g) => <Chip key={g.key} label={g.label} selected={goalKey === g.key} onPress={() => { setGoalKey(g.key); setTarget(g.weeklyDefault * 2); }} />)}
        </Row>
        <NumberField label="Target" unit={goal.unit} value={target} onChange={setTarget} decimals={false} hint="For the whole challenge. Ascensis refuses targets that are not healthy for the length you launch it with." />
      </Section>

      <NumberField label="Reward (XP)" value={rewardXp} onChange={setRewardXp} decimals={false} error={rewardXp !== null && rewardXp > 50 ? 'At most 50 XP.' : undefined} hint="0 to 50 XP for members who complete it." />
      <Field label="Your prize (optional)" value={prize} onChangeText={setPrize} maxLength={120} placeholder={trMaybe('Top 3 get a shout-out on my stories')}
        hint="What you offer the best finishers. You deliver it yourself; Ascensis only shows it." style={{ marginTop: space.lg }} />
      <T variant="tiny" style={{ marginTop: space.sm }}>Launch the template from the organisation page, choosing when it starts and how long it runs.</T>
    </Screen>
  );
}
