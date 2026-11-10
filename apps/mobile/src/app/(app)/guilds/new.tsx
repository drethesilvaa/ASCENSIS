import { APPEARANCE_OPTIONS } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation } from '@/api/hooks';
import type { GuildDetail } from '@/api/types';
import { Emblem } from '@/components/art/Crest';
import { Button, Field, Notice, Row, Screen, T, Toggle } from '@/components/ui';
import { colors, space } from '@/theme';

export default function NewGuild() {
  const create = useApiMutation<Record<string, unknown>, GuildDetail>((body) => ({ path: '/guilds', method: 'POST', body }));
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [description, setDescription] = useState('');
  const [sigil, setSigil] = useState('spire');
  const [color, setColor] = useState('lume');
  const [isOpen, setIsOpen] = useState(true);
  const issues = create.error instanceof ApiError ? create.error : null;

  return (
    <Screen
      title="Found a guild"
      back
      footer={<Button label="Raise the banner" loading={create.isPending} disabled={name.trim().length < 3 || !/^[A-Za-z0-9]{2,5}$/.test(tag)} onPress={() => create.mutate({ name: name.trim(), tag, description: description.trim(), emblem: { sigil, color }, isOpen }, { onSuccess: (g) => router.replace(`/guilds/${g.guild!.id}`) })} />}>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <Emblem sigil={sigil} color={color} size={88} />
        <T variant="title" style={{ marginTop: space.sm }}>{name.trim() || 'Your guild'}{tag ? ` [${tag.toUpperCase()}]` : ''}</T>
      </View>
      {create.error && !issues?.issues.length ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
      <Field label="Name" value={name} onChangeText={setName} maxLength={32} error={issues?.issueFor('name')} />
      <Field label="Tag" value={tag} onChangeText={(t) => setTag(t.replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase())} autoCapitalize="characters" hint="2–5 letters or digits, shown beside members' names." error={issues?.issueFor('tag')} />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={400} multiline style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />

      <T variant="label" style={{ marginBottom: space.sm }}>Emblem</T>
      <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.md }}>
        {APPEARANCE_OPTIONS.sigil.map((s) => (
          <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={`Sigil: ${s.name}`} accessibilityState={{ selected: sigil === s.key }} onPress={() => setSigil(s.key)} style={{ opacity: sigil === s.key ? 1 : 0.45 }}>
            <Emblem sigil={s.key} color={color} size={44} />
          </Pressable>
        ))}
      </Row>
      <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.lg }}>
        {APPEARANCE_OPTIONS.accentColor.map((c) => (
          <Pressable key={c.key} accessibilityRole="button" accessibilityLabel={`Colour: ${c.name}`} accessibilityState={{ selected: color === c.key }} onPress={() => setColor(c.key)} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: color === c.key ? colors.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.color }} />
          </Pressable>
        ))}
      </Row>
      <Toggle label="Open to anyone" description={isOpen ? 'Any climber can join.' : 'Joining needs your invite code.'} value={isOpen} onChange={setIsOpen} />
    </Screen>
  );
}
