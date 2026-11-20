import { APPEARANCE_OPTIONS } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useGuild } from '@/api/hooks';
import type { GuildDetail } from '@/api/types';
import { Emblem } from '@/components/art/Crest';
import { Async, Button, Field, Notice, Row, Screen, T, Toggle } from '@/components/ui';
import { colors, space } from '@/theme';

/** Leaders change the guild's description, emblem and who can join. Name and tag stay as founded. */
export default function EditGuild() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guild = useGuild(id);
  return (
    <Screen title="Edit guild" back>
      <Async query={guild}>
        {(d) => (d.guild && d.myRole === 'leader' ? <Form id={id} detail={d} /> : <Notice tone="warning">Only the guild leader can edit the guild.</Notice>)}
      </Async>
    </Screen>
  );
}

function Form({ id, detail }: { id: string; detail: GuildDetail }) {
  const g = detail.guild!;
  const save = useApiMutation<Record<string, unknown>, GuildDetail>((body) => ({ path: `/guilds/${id}`, method: 'PATCH', body }));
  const [description, setDescription] = useState(g.description ?? '');
  const [sigil, setSigil] = useState(g.emblem.sigil);
  const [color, setColor] = useState(g.emblem.color);
  const [isOpen, setIsOpen] = useState(g.isOpen);

  return (
    <>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <Emblem sigil={sigil} color={color} size={88} />
        <T variant="title" style={{ marginTop: space.sm }}>{`${g.name} [${g.tag}]`}</T>
        <T variant="tiny">The name and tag cannot be changed.</T>
      </View>
      {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
      <Field label="Description" value={description} onChangeText={setDescription} maxLength={400} multiline style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />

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
      <Toggle label="Open to anyone" description={isOpen ? 'Any athlete can join.' : 'Joining needs your invite code.'} value={isOpen} onChange={setIsOpen} />
      <Button label="Save changes" loading={save.isPending} onPress={() => save.mutate({ description: description.trim(), emblem: { sigil, color }, isOpen }, { onSuccess: () => router.back() })} style={{ marginTop: space.lg }} />
    </>
  );
}
