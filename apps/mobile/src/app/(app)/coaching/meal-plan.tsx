import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { useSendMealPlan } from '@/api/community';
import { PaidGate } from '@/components/billing/PaidGate';
import { tr } from '@/lib/i18n';
import { Button, Field, Notice, NumberField, Screen, Section, Segmented } from '@/components/ui';

function Builder() {
  const { athleteIds } = useLocalSearchParams<{ athleteIds?: string }>();
  const send = useSendMealPlan();
  const [name, setName] = useState(() => tr('Food guidance'));
  const [note, setNote] = useState('');
  const [mealName, setMealName] = useState(() => tr('Breakfast'));
  const [description, setDescription] = useState('');
  const [dayType, setDayType] = useState<'training' | 'rest' | 'any'>('any');
  const [kcal, setKcal] = useState<number | null>(null);
  const [proteinG, setProteinG] = useState<number | null>(null);
  const recipients = (athleteIds ?? '').split(',').filter(Boolean);
  return <Screen title="Send food guidance" subtitle="Keep it simple and clear." back footer={<Button label="Send" loading={send.isPending} disabled={!recipients.length || !description.trim()} onPress={() => send.mutate({ athleteIds: recipients, plan: { name, note: note || null, targets: { training: { ...(kcal ? { kcal } : {}), ...(proteinG ? { proteinG } : {}) } }, meals: [{ dayType, order: 0, name: mealName, description, time: null, alternatives: [] }] } }, { onSuccess: () => router.back() })} />}>
    {send.error ? <Notice tone="danger">{errorMessage(send.error)}</Notice> : null}
    <Section title="Plan"><Field label="Name" value={name} onChangeText={setName} /><Field label="Note to the athlete" value={note} onChangeText={setNote} multiline /></Section>
    <Section title="First meal"><Segmented<'training' | 'rest' | 'any'> value={dayType} onChange={setDayType} options={[{ value: 'any', label: 'Every day' }, { value: 'training', label: 'Training' }, { value: 'rest', label: 'Rest' }]} /><Field label="Meal name" value={mealName} onChangeText={setMealName} /><Field label="What to eat" value={description} onChangeText={setDescription} multiline hint="For example: yoghurt, oats and fruit." /></Section>
    <Section title="Optional targets"><NumberField label="Calories" unit="kcal" value={kcal} onChange={setKcal} decimals={false} /><NumberField label="Protein" unit="g" value={proteinG} onChange={setProteinG} decimals={false} /></Section>
  </Screen>;
}

export default function MealPlanBuilder() { return <PaidGate feature="coach"><Builder /></PaidGate>; }
