import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation } from '@/api/hooks';
import type { GuildDetail } from '@/api/types';
import { ChoiceChips, COUNTRIES, EmblemPicker, FocusPicker, GuildEmblem } from '@/components/game/Guild';
import { Button, Field, Notice, Screen, T, Toggle } from '@/components/ui';
import { space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const NAME = /^[\p{L}\p{N}][\p{L}\p{N} '-]*$/u;

export default function NewGuild() {
  const create = useApiMutation<Record<string, unknown>, GuildDetail>((body) => ({ path: '/guilds', method: 'POST', body }));
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [description, setDescription] = useState('');
  const [sigil, setSigil] = useState('spire');
  const [color, setColor] = useState('lume');
  const [focus, setFocus] = useState<string[]>([]);
  const [country, setCountry] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(true);
  const issues = create.error instanceof ApiError ? create.error : null;

  // Say what is missing instead of silently greying out the button.
  const trimmed = name.trim();
  const nameIssue = trimmed.length > 0 && trimmed.length < 3 ? 'At least 3 characters.' : trimmed && !NAME.test(trimmed) ? 'Letters, numbers, spaces, apostrophes and hyphens only.' : undefined;
  const tagIssue = tag.length === 1 ? 'At least 2 characters.' : undefined;
  const ready = trimmed.length >= 3 && !nameIssue && /^[A-Z0-9]{2,5}$/.test(tag);

  return (
    <Screen
      title="Found a guild"
      back
      footer={<Button label="Found the guild" loading={create.isPending} disabled={!ready} onPress={() => create.mutate({ name: trimmed, tag, description: description.trim(), emblem: { sigil, color }, isOpen, focus, country }, { onSuccess: (g) => router.replace(`/guilds/${g.guild!.id}`) })} />}>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <GuildEmblem emblem={{ sigil, color }} size={88} />
        <T variant="title" style={{ marginTop: space.sm }}>{trimmed || 'Your guild'}{tag ? ` [${tag}]` : ''}</T>
        <T variant="tiny" center>New guilds start in the Bronze league with room for 25. Banner frames and more room unlock as you level up.</T>
      </View>
      {create.error && !issues?.issues.length ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}
      <Field label="Name" value={name} onChangeText={setName} maxLength={32} error={issues?.issueFor('name') ?? nameIssue} hint="Shown on leaderboards. It cannot be changed later." />
      <Field label="Tag" value={tag} onChangeText={(v) => setTag(v.replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase())} autoCapitalize="characters" hint="2–5 letters or digits, shown beside members' names." error={issues?.issueFor('tag') ?? tagIssue} />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={400} multiline placeholder={trMaybe('When you train, what you\'re working toward, who\'s welcome')} style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />
      <FocusPicker value={focus} onChange={setFocus} />
      <ChoiceChips label="Where you are (optional)" options={COUNTRIES} value={country} onChange={setCountry} />
      <EmblemPicker sigil={sigil} color={color} onSigil={setSigil} onColor={setColor} />
      <Toggle label="Open to anyone" description={isOpen ? 'Anyone can join straight away.' : 'People join with your invite code, or ask and you accept.'} value={isOpen} onChange={setIsOpen} />
    </Screen>
  );
}
