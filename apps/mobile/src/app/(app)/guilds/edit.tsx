import { isAllowedGuildChat } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useMyOrganisations } from '@/api/community';
import { useApiMutation, useGuild, useRemoveGuildPhoto, useUploadGuildPhoto } from '@/api/hooks';
import type { GuildDetail } from '@/api/types';
import { ChoiceChips, COUNTRIES, EmblemPicker, FocusPicker, GuildEmblem, LANGUAGES } from '@/components/game/Guild';
import { Async, Button, Chip, Field, Icon, Notice, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { pickProfilePhoto } from '@/services/photo';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/** Leaders shape the guild: look, who can join, what it trains for, its note and chat. Name and tag stay as founded. Officers can change the photo and the note. */
export default function EditGuild() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guild = useGuild(id);
  return (
    <Screen title="Edit guild" back>
      <Async query={guild}>
        {(d) => (d.guild && d.myRole === 'leader' ? <Form id={id} detail={d} /> : d.guild && d.myRole === 'officer' ? <PinOnly id={id} detail={d} /> : <Notice tone="warning">Only the guild leader and officers can edit the guild.</Notice>)}
      </Async>
    </Screen>
  );
}

function Form({ id, detail }: { id: string; detail: GuildDetail }) {
  const g = detail.guild!;
  const save = useApiMutation<Record<string, unknown>, GuildDetail>((body) => ({ path: `/guilds/${id}`, method: 'PATCH', body }));
  const clubs = useMyOrganisations();
  const [description, setDescription] = useState(g.description ?? '');
  const [sigil, setSigil] = useState(g.emblem.sigil);
  const [color, setColor] = useState(g.emblem.color);
  const [frame, setFrame] = useState(g.frame ?? 'plain');
  const [isOpen, setIsOpen] = useState(g.isOpen);
  const [focus, setFocus] = useState<string[]>(g.focus ?? []);
  const [country, setCountry] = useState<string | null>(g.country ?? null);
  const [language, setLanguage] = useState<string | null>(g.language ?? null);
  const [pinned, setPinned] = useState(g.pinnedMessage ?? '');
  const [chatUrl, setChatUrl] = useState(g.chatUrl ?? '');
  const [clubId, setClubId] = useState<string | null>(g.organisation?.id ?? null);
  const issues = save.error instanceof ApiError ? save.error : null;
  const chatIssue = chatUrl.trim() && !isAllowedGuildChat(chatUrl.trim()) ? 'Paste an https invite link from WhatsApp, Discord, Telegram, Signal or GroupMe.' : undefined;
  const creatorClubs = (clubs.data ?? []).map((m) => m.organisation).filter((o) => o.kind === 'creator');

  const submit = () => save.mutate(
    { description: description.trim(), emblem: { sigil, color }, frame, isOpen, focus, country, language, pinnedMessage: pinned.trim(), chatUrl: chatUrl.trim() || null, organisationId: clubId },
    { onSuccess: () => router.back() },
  );

  return (
    <>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <GuildPhotoEditor id={id} photoUrl={g.photoUrl ?? null} emblem={{ sigil, color }} frame={frame} />
        <T variant="title" style={{ marginTop: space.sm }}>{`${g.name} [${g.tag}]`}</T>
        <T variant="tiny">The name and tag cannot be changed.</T>
      </View>
      {save.error && !issues?.issues.length ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}

      <Section title="About" style={{ marginTop: 0 }}>
        <Field label="Description" value={description} onChangeText={setDescription} maxLength={400} multiline style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />
        <Field label="Pinned note" value={pinned} onChangeText={setPinned} maxLength={280} multiline placeholder={trMaybe('Long run Sunday 8am at the park gates')} hint="Shown at the top of the guild. Officers can change it too." style={{ minHeight: 56, paddingTop: space.md, textAlignVertical: 'top' }} />
        <Field label="Group chat link (optional)" value={chatUrl} onChangeText={setChatUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={trMaybe('https://chat.whatsapp.com/…')} hint="Only members see it." error={issues?.issueFor('chatUrl') ?? chatIssue} />
        <Toggle label="Open to anyone" description={isOpen ? 'Anyone can join straight away.' : 'People join with your invite code, or ask and you accept.'} value={isOpen} onChange={setIsOpen} />
      </Section>

      <Section title="Discovery">
        <FocusPicker value={focus} onChange={setFocus} />
        <ChoiceChips label="Country" options={COUNTRIES} value={country} onChange={setCountry} />
        <ChoiceChips label="Language" options={LANGUAGES} value={language} onChange={setLanguage} />
      </Section>

      <Section title="Emblem">
        {g.photoUrl ? <T variant="small" style={{ marginBottom: space.sm }}>The guild photo is shown instead of the sigil. Remove the photo to show the sigil again; its colour still tints the frame.</T> : null}
        <EmblemPicker sigil={sigil} color={color} onSigil={setSigil} onColor={setColor} />
        <T variant="label" style={{ marginBottom: space.sm }}>Banner frame</T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap', marginBottom: space.lg }}>
          {(detail.unlocks?.frames ?? [{ key: 'plain', name: 'Plain', level: 1, unlocked: true }]).map((f) => (
            <Pressable key={f.key} disabled={!f.unlocked} onPress={() => setFrame(f.key)} accessibilityRole="button" accessibilityLabel={trMaybe(f.unlocked ? `Frame: ${f.name}` : `${f.name} frame, unlocks at level ${f.level}`)} accessibilityState={{ selected: frame === f.key, disabled: !f.unlocked }}
              style={{ alignItems: 'center', width: 68, opacity: f.unlocked ? 1 : 0.45 }}>
              <View style={{ borderRadius: 32, borderWidth: 2, borderColor: frame === f.key ? colors.text : 'transparent', padding: 2 }}>
                <GuildEmblem emblem={{ sigil, color }} photoUrl={g.photoUrl} frame={f.key} size={52} />
              </View>
              <T variant="tiny" center numberOfLines={1}>{f.unlocked ? f.name : `Level ${f.level}`}</T>
              {!f.unlocked ? <View style={{ position: 'absolute', top: 2, right: 6 }}><Icon name="lock" size={12} color={colors.textMuted} /></View> : null}
            </Pressable>
          ))}
        </Row>
      </Section>

      {creatorClubs.length || clubId ? (
        <Section title="Creator club">
          <T variant="small" style={{ marginBottom: space.sm }}>Link the guild to a creator club you belong to. It shows on the club’s page, ranked against the club’s other guilds each week.</T>
          <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
            <Chip label="None" selected={clubId === null} onPress={() => setClubId(null)} />
            {creatorClubs.map((o) => <Chip key={o.id} label={o.name} selected={clubId === o.id} onPress={() => setClubId(o.id)} />)}
          </Row>
        </Section>
      ) : null}

      <Button label="Save changes" loading={save.isPending} disabled={!!chatIssue} onPress={submit} style={{ marginTop: space.xl }} />
    </>
  );
}

/** Officers can change the pinned note and nothing else. */
function PinOnly({ id, detail }: { id: string; detail: GuildDetail }) {
  const save = useApiMutation<Record<string, unknown>>((body) => ({ path: `/guilds/${id}`, method: 'PATCH', body }));
  const g = detail.guild!;
  const [pinned, setPinned] = useState(g.pinnedMessage ?? '');
  return (
    <>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <GuildPhotoEditor id={id} photoUrl={g.photoUrl ?? null} emblem={g.emblem} frame={g.frame ?? 'plain'} />
      </View>
      {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
      <Field label="Pinned note" value={pinned} onChangeText={setPinned} maxLength={280} multiline hint="Shown at the top of the guild." style={{ minHeight: 72, paddingTop: space.md, textAlignVertical: 'top' }} />
      <Button label="Save note" loading={save.isPending} onPress={() => save.mutate({ pinnedMessage: pinned.trim() }, { onSuccess: () => router.back() })} />
    </>
  );
}

/**
 * The guild photo, saved as soon as it is chosen (separate from the form).
 * Leaders and officers can set it; it replaces the sigil inside the frame.
 */
function GuildPhotoEditor({ id, photoUrl, emblem, frame }: { id: string; photoUrl: string | null; emblem: { sigil: string; color: string }; frame: string }) {
  const upload = useUploadGuildPhoto(id);
  const remove = useRemoveGuildPhoto(id);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = upload.isPending || remove.isPending;

  const choose = async () => {
    setProblem(null);
    try {
      const picked = await pickProfilePhoto();
      if (!picked) return;
      setPreview(picked.uri);
      await upload.mutateAsync(picked.base64);
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setPreview(null);
    }
  };
  const clear = async () => {
    setProblem(null);
    try {
      await remove.mutateAsync();
    } catch (e) {
      setProblem(errorMessage(e));
    }
  };

  return (
    <View style={{ alignItems: 'center' }}>
      <GuildEmblem emblem={emblem} photoUrl={preview ?? photoUrl} frame={frame} size={92} />
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Button label={photoUrl ? 'Change photo' : 'Add a guild photo'} icon="plus" variant="secondary" onPress={() => void choose()} loading={upload.isPending} disabled={busy} />
        {photoUrl ? <Button label="Remove" variant="ghost" onPress={() => void clear()} loading={remove.isPending} disabled={busy} /> : null}
      </Row>
      <T variant="tiny" center style={{ marginTop: space.sm, maxWidth: 300 }}>Optional. Anyone browsing guilds sees it in place of the sigil. Location data is removed from the photo.</T>
      {problem ? <Notice tone="danger">{problem}</Notice> : null}
    </View>
  );
}
