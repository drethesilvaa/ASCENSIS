import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { useMyMealPlans } from '@/api/community';
import { Async, Button, Card, EmptyState, ListItem, Notice, Screen, Section, Segmented, T } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { space } from '@/theme';

const TARGET: Record<string, string> = { kcal: 'Calories', proteinG: 'Protein', carbsG: 'Carbs', fatG: 'Fat', waterL: 'Water' };

type DayType = 'training' | 'rest';
export default function MealPlan() {
  const plans = useMyMealPlans();
  const [day, setDay] = useState<DayType>('training');
  return <Screen title="Food guidance" subtitle="From your coach. It does not replace a nutritionist." back refreshing={plans.isRefetching} onRefresh={() => void plans.refetch()}>
    <Async query={plans}>{(items) => {
      const plan = items[0];
      if (!plan) return <EmptyState icon="leaf" title="No food guidance yet" body="When your coach sends some, it appears here." />;
      const meals = plan.meals.filter((meal) => meal.dayType === 'any' || meal.dayType === day).sort((a, b) => a.order - b.order);
      const target = plan.targets[day];
      return <>
        <Card><T variant="heading">{plan.name}</T>{plan.coach?.profile?.displayName ? <T variant="small">{`By ${plan.coach.profile.displayName}`}</T> : null}{plan.note ? <T variant="small" style={{ marginTop: space.sm }}>{plan.note}</T> : null}</Card>
        <View style={{ marginTop: space.md }}><Notice>This is general guidance from your coach. Talk to a nutritionist for clinical or personal advice.</Notice></View>
        <Segmented<DayType> value={day} onChange={setDay} options={[{ value: 'training', label: 'Training day' }, { value: 'rest', label: 'Rest day' }]} />
        {target ? <Section title="Targets for the day"><T variant="small">{Object.entries(target).map(([key, value]) => `${tr(TARGET[key] ?? key)}: ${value}${key === 'waterL' ? ' L' : key === 'kcal' ? ' kcal' : ' g'}`).join(' · ')}</T></Section> : null}
        <Section title="Meals">{meals.length === 0 ? <EmptyState icon="leaf" title="No meals for this day" /> : <Card style={{ paddingVertical: space.xs }}>{meals.map((meal) => <ListItem key={meal.id} icon="leaf" title={meal.time ? `${meal.time} · ${meal.name}` : meal.name} detail={meal.description} />)}</Card>}</Section>
        <Button label="Log what you ate" variant="secondary" onPress={() => router.push({ pathname: '/log/[type]', params: { type: 'nutrition' } })} style={{ marginTop: space.lg }} />
      </>;
    }}</Async>
  </Screen>;
}
