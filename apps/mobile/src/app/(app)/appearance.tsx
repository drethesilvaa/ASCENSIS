import type { Appearance } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useOverview, useTitles } from '@/api/hooks';
import { Portrait } from '@/components/art/Portrait';
import { AppearanceEditor } from '@/components/game/AppearanceEditor';
import { Button, Chip, ErrorState, Field, Loading, Notice, Screen, Section, T } from '@/components/ui';
import { space } from '@/theme';

export default function EditAppearance() {
  const overview = useOverview();
  if (overview.isLoading) return <Screen title="Appearance and title" back><Loading /></Screen>;
  if (!overview.data) return <Screen title="Appearance and title" back><ErrorState error={overview.error} onRetry={() => void overview.refetch()} /></Screen>;
  const c = overview.data.character;
  // Mounted once the character has loaded, so the form starts from the saved values.
  return <AppearanceForm name={c.name} appearance={c.appearance} title={c.title} raceKey={c.raceKey} />;
}

function AppearanceForm(initial: { name: string; appearance: Appearance; title: string | null; raceKey: string }) {
  const titles = useTitles();
  const save = useApiMutation<Record<string, unknown>>((body) => ({ path: '/character', method: 'PATCH', body }));
  const [name, setName] = useState(initial.name);
  const [appearance, setAppearance] = useState<Appearance>(initial.appearance);
  const [title, setTitle] = useState<string | null>(initial.title);

  const issues = save.error instanceof ApiError ? save.error : null;
  return (
    <Screen title="Appearance and title" back footer={<Button label="Save" loading={save.isPending} disabled={name.trim().length < 2} onPress={() => save.mutate({ name: name.trim(), appearance, title }, { onSuccess: () => router.back() })} />}>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <Portrait appearance={appearance} raceKey={initial.raceKey} size={170} painted={false} />
      </View>
      {save.error && !issues?.issues.length ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
      <Field label="Character name" value={name} onChangeText={setName} maxLength={24} error={issues?.issueFor('name')} />
      <Section title="Title" style={{ marginTop: 0, marginBottom: space.lg }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Chip label="None" selected={title === null} onPress={() => setTitle(null)} />
          {[...new Set((titles.data?.titles ?? []).map((t) => t.title))].map((t) => <Chip key={t} label={t} selected={title === t} onPress={() => setTitle(t)} />)}
        </View>
        <T variant="tiny" style={{ marginTop: space.sm }}>Titles are earned: every rank you have held and every achievement you have unlocked.</T>
      </Section>
      <AppearanceEditor value={appearance} onChange={setAppearance} />
    </Screen>
  );
}
