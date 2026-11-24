import { router } from 'expo-router';
import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { useCreateOrganisation } from '@/api/community';
import { PaidGate } from '@/components/billing/PaidGate';
import { Button, Chip, Field, Notice, Row, Screen, Section, T } from '@/components/ui';
import { space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const KINDS = [
  { value: 'club', label: 'Club' },
  { value: 'team', label: 'Team' },
  { value: 'school', label: 'School' },
  { value: 'company', label: 'Company' },
  { value: 'gym', label: 'Gym' },
  { value: 'other', label: 'Other' },
];

/** Starting an organisation needs the Organisations subscription; joining one is free. */
export default function NewOrganisation() {
  return <PaidGate feature="organisations"><NewOrganisationScreen /></PaidGate>;
}

function NewOrganisationScreen() {
  const create = useCreateOrganisation();
  const [name, setName] = useState('');
  const [kind, setKind] = useState('club');
  const valid = name.trim().length >= 2;

  return (
    <Screen
      title="New organisation"
      back
      footer={<Button label="Create" disabled={!valid} loading={create.isPending} onPress={() => create.mutate({ name: name.trim(), kind }, { onSuccess: ({ organisation }) => router.replace(`/organisations/${organisation.id}`) })} />}>
      {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
      <Field label="Name" value={name} onChangeText={setName} maxLength={100} placeholder={trMaybe('North Star Running Club')} />
      <Section title="Type" style={{ marginTop: 0 }}>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {KINDS.map((k) => <Chip key={k.value} label={k.label} selected={kind === k.value} onPress={() => setKind(k.value)} />)}
        </Row>
      </Section>
      <T variant="small" style={{ marginTop: space.lg }}>You become its organiser. You can invite athletes, run shared challenges and export a roster of names and roles. Members never see each other’s training data.</T>
    </Screen>
  );
}
