import { getDiscipline } from '@ascensis/engine';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useCoachClients, type CoachClientSummary } from '@/api/community';
import { Button, Card, EmptyState, Field, ListItem, Screen, Section, Segmented, T } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { PaidGate } from '@/components/billing/PaidGate';

type AssignmentKind = 'workout' | 'plan' | 'meals';

const options: { value: AssignmentKind; label: string; icon: 'bolt' | 'scroll' | 'leaf'; title: string; body: string }[] = [
  { value: 'workout', label: 'Workout', icon: 'bolt', title: 'Send a workout', body: 'One session for a specific day.' },
  { value: 'plan', label: 'Plan', icon: 'scroll', title: 'Send a plan', body: 'Workouts on their days, over several weeks' },
  { value: 'meals', label: 'Food', icon: 'leaf', title: 'Send food guidance', body: 'Meals and targets for training and rest days.' },
];

function AssignCoaching() {
  const clients = useCoachClients();
  const [kind, setKind] = useState<AssignmentKind>('workout');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return (clients.data ?? []).filter((client) => !needle || client.athleteName.toLocaleLowerCase().includes(needle));
  }, [clients.data, query]);
  const selectedClients = (clients.data ?? []).filter((client) => selected.includes(client.clientId));
  const current = options.find((item) => item.value === kind) ?? options[0]!;

  const toggle = (clientId: string) => setSelected((currentSelection) => currentSelection.includes(clientId)
    ? currentSelection.filter((id) => id !== clientId)
    : [...currentSelection, clientId]);

  const continueToEditor = () => {
    const athleteIds = selected.join(',');
    if (!athleteIds) return;
    if (kind === 'workout') router.push({ pathname: '/coaching/workout', params: { athleteIds } });
    if (kind === 'plan') router.push({ pathname: '/coaching/plan', params: { athleteIds } });
    if (kind === 'meals') router.push({ pathname: '/coaching/meal-plan', params: { athleteIds } });
  };

  return (
    <Screen title="Send to athletes" subtitle="Choose what to send and who gets it." back footer={<Button label={selected.length === 1 ? 'Continue with 1 athlete' : `Continue with ${selected.length} athletes`} icon="chevronRight" disabled={!selected.length} onPress={continueToEditor} />}>
      <Section title="1. What do you want to send?" style={{ marginTop: 0 }}>
        <Segmented<AssignmentKind> options={options.map(({ value, label }) => ({ value, label }))} value={kind} onChange={setKind} />
        <Card style={{ marginTop: space.sm }}>
          <ListItem icon={current.icon} title={current.title} detail={current.body} />
        </Card>
      </Section>

      <Section title="2. Who gets it?">
        <Field label="Search your athletes" placeholder="Athlete name" value={query} onChangeText={setQuery} autoCapitalize="words" returnKeyType="search" />
        {clients.isLoading ? <T variant="small">Loading athletes…</T> : null}
        {!clients.isLoading && visible.length === 0 ? <EmptyState icon="users" title="No athletes found" body="Try another name." /> : null}
        {visible.length > 0 ? (
          <Card style={{ paddingVertical: space.xs }}>
            {visible.map((client) => <AthleteChoice key={client.clientId} client={client} selected={selected.includes(client.clientId)} onPress={() => toggle(client.clientId)} />)}
          </Card>
        ) : null}
        {kind !== 'meals' ? <Button label="Send to an organisation instead" icon="users" variant="ghost" small onPress={() => router.push(kind === 'plan' ? '/coaching/plan' : '/coaching/workout')} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} /> : null}
      </Section>
      {selectedClients.length > 0 ? <T variant="tiny" color={colors.textMuted}>You write the content on the next screen.</T> : null}
    </Screen>
  );
}

export default function Assign() { return <PaidGate feature="coach"><AssignCoaching /></PaidGate>; }

function AthleteChoice({ client, selected, onPress }: { client: CoachClientSummary; selected: boolean; onPress: () => void }) {
  const attention = client.needsAttention.length > 0;
  return (
    <ListItem
      icon={selected ? 'check' : 'users'}
      title={client.athleteName}
      detail={[...client.coach.disciplineKeys.map((key) => tr(getDiscipline(key)?.name ?? key)), ...(attention ? [tr('Needs attention')] : [])].join(' · ')}
      onPress={onPress}
      right={selected ? <T variant="small" color={colors.success}>Selected</T> : undefined}
    />
  );
}
