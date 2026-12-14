import { DISCIPLINES } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useMe, useOverview, useRemovePhoto, useUploadPhoto } from '@/api/hooks';
import type { Me } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { BANNER_NAMES, useMyBanner } from '@/components/art/banners';
import { sportHeaderArt } from '@/components/art/sportHeaders';
import { BannerPicker } from '@/components/game/BannerPicker';
import { pickProfilePhoto } from '@/services/photo';
import { Button, Card, Chip, ErrorState, Field, Icon, Loading, Notice, NumberField, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { groupDisciplines } from '@/lib/disciplineFamilies';
import { removed, tick } from '@/lib/cycleHaptics';
import { colors, isDark, radius, space } from '@/theme';

type Sex = 'male' | 'female' | 'unspecified';

export default function EditProfile() {
  const me = useMe();
  const overview = useOverview();
  if (me.isLoading || overview.isLoading) return <Screen title="Edit profile" back><Loading /></Screen>;
  if (!me.data) return <Screen title="Edit profile" back><ErrorState error={me.error} onRetry={() => void me.refetch()} /></Screen>;
  // Mounted once the profile has loaded, so the form starts from the saved values.
  return <ProfileForm me={me.data} characterName={overview.data?.character.name ?? null} />;
}

function ProfileForm({ me: m, characterName: savedCharacterName }: { me: Me; characterName: string | null }) {
  const saveProfile = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));
  const saveCharacter = useApiMutation<{ name: string }>((body) => ({ path: '/character', method: 'PATCH', body }));
  const saveDisciplines = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/disciplines', method: 'PUT', body }));

  const p = m.profile;
  const [displayName, setDisplayName] = useState(p.displayName);
  const [characterName, setCharacterName] = useState(savedCharacterName ?? '');
  const [sex, setSex] = useState<Sex>(p.sex);
  const [birthYear, setBirthYear] = useState<number | null>(p.birthYear);
  const [heightCm, setHeightCm] = useState<number | null>(p.heightCm);
  const [bodyweightKg, setBodyweightKg] = useState<number | null>(p.bodyweightKg);
  // "Add to paths" from the Disciplines page opens the editor with that path already in the draft.
  const { add: addParam } = useLocalSearchParams<{ add?: string }>();
  const add = addParam && DISCIPLINES.some((d) => d.key === addParam) ? addParam : null;
  const [selected, setSelected] = useState<Record<string, number | null>>(() => {
    const saved: Record<string, number | null> = Object.fromEntries(m.disciplines.map((d) => [d.disciplineKey, d.declaredYears]));
    return add && !(add in saved) ? { ...saved, [add]: null } : saved;
  });
  const [primary, setPrimary] = useState<string | null>(m.disciplines.find((d) => d.isPrimary)?.disciplineKey ?? add);
  // Removing a discipline only changes this draft; Save sends it. Each removal stacks; Undo puts back the latest one, then the one before.
  const [undo, setUndo] = useState<{ key: string; name: string; years: number | null; wasPrimary: boolean }[]>([]);
  const [askedPrimary, setAskedPrimary] = useState(false);
  // Derived, so it never outlives the problem: shown after a Save attempt while paths remain and none is main.
  const missingPrimary = Object.keys(selected).length > 0 && (!primary || !(primary in selected));
  const needsPrimary = askedPrimary && missingPrimary;
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);

  const toggleDiscipline = (key: string, name: string, on: boolean) => {
    if (on) {
      setUndo((u) => [...u.filter((r) => r.key !== key), { key, name, years: selected[key] ?? null, wasPrimary: primary === key }]);
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndo([]), 6000);
      removed();
      const next = { ...selected };
      delete next[key];
      setSelected(next);
      // Never pick a new main path for the athlete: they choose one at Save.
      if (primary === key) setPrimary(null);
    } else {
      // The very first path becomes the main one; otherwise the main path stays a choice.
      if (Object.keys(selected).length === 0) setPrimary(key);
      setSelected({ ...selected, [key]: null });
      // Added back by hand: nothing left to undo for it.
      setUndo((u) => u.filter((r) => r.key !== key));
      tick();
    }
  };

  const undoRemoval = () => {
    const last = undo.at(-1);
    if (!last) return;
    // Only that removal is undone; other edits stay. Earlier removals stay undoable, with a fresh 6 s.
    setSelected((s) => ({ ...s, [last.key]: last.years }));
    if (last.wasPrimary) setPrimary((p) => (p && p in selected ? p : last.key));
    const rest = undo.slice(0, -1);
    setUndo(rest);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    if (rest.length) undoTimer.current = setTimeout(() => setUndo([]), 6000);
  };

  const error = saveProfile.error ?? saveCharacter.error ?? saveDisciplines.error;
  const characterIssues = saveCharacter.error instanceof ApiError ? saveCharacter.error : null;
  const characterChanged = savedCharacterName !== null && characterName.trim() !== savedCharacterName;
  const issues = saveProfile.error instanceof ApiError ? saveProfile.error : null;

  const save = async () => {
    // The API would quietly make the first one main; ask instead.
    if (missingPrimary) {
      setAskedPrimary(true);
      return;
    }
    try {
      await saveProfile.mutateAsync({ displayName: displayName.trim(), sex, birthYear, heightCm, bodyweightKg });
      if (characterChanged) await saveCharacter.mutateAsync({ name: characterName.trim() });
      await saveDisciplines.mutateAsync({
        disciplines: Object.entries(selected).map(([key, years]) => ({ key, isPrimary: key === primary, declaredYears: years })),
        // Named outright, so a discipline enrolled by logging goes too and stays gone.
        remove: m.disciplines.map((d) => d.disciplineKey).filter((key) => !(key in selected)),
      });
      router.back();
    } catch {
      // The error is shown from mutation state.
    }
  };

  return (
    <Screen title="Edit profile" back footer={<>
      {undo.length ? (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line }}>
          <T variant="small" style={{ flex: 1 }}>{undo.length === 1 ? tr('{name} removed from draft. Not saved yet.', { name: tr(undo[0]!.name) }) : tr('{count} removed from draft: {names}. Not saved yet.', { count: undo.length, names: undo.map((r) => tr(r.name)).join(', ') })}</T>
          <Button label={undo.length > 1 ? tr('Undo {name}', { name: tr(undo.at(-1)!.name) }) : 'Undo'} variant="ghost" small onPress={undoRemoval} />
        </View>
      ) : null}
      {needsPrimary ? (
        <View accessibilityLiveRegion="assertive" style={{ marginBottom: space.sm }}>
          <Notice tone="warning" title="Choose your main path">Your main path was removed. Pick one in Disciplines with “Make main”, then save.</Notice>
        </View>
      ) : null}
      <Button label="Save" onPress={() => void save()} loading={saveProfile.isPending || saveCharacter.isPending || saveDisciplines.isPending} disabled={displayName.trim().length < 2 || (savedCharacterName !== null && characterName.trim().length < 2)} />
    </>}>
      <>
            {error && !issues?.issues.length && !characterIssues?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
            <PhotoEditor photoUrl={m.photoUrl} sex={m.profile.sex} />
            {savedCharacterName !== null ? <BannerEditor /> : null}
            <Field label="Your name" value={displayName} onChangeText={setDisplayName} maxLength={40} error={issues?.issueFor('displayName')} />
            <T variant="tiny" style={{ marginTop: -space.sm, marginBottom: space.lg }}>{m.email}</T>
            {savedCharacterName !== null ? <Field label="Character name" value={characterName} onChangeText={setCharacterName} maxLength={24} autoCorrect={false} error={characterIssues?.issueFor('name')} hint="The name your character goes by in the game. 2 to 24 letters, numbers, spaces, apostrophes or hyphens." /> : null}

            <T variant="label" style={{ marginBottom: space.xs }}>Reference group</T>
            <Segmented<Sex> value={sex} onChange={setSex} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'unspecified', label: 'Rather not say' }]} />
            <T variant="tiny" style={{ marginTop: space.xs, marginBottom: space.lg }}>Chooses the benchmark table results are scored against. It applies to results recorded from now on.</T>

            <NumberField label="Bodyweight" unit="kg" value={bodyweightKg} onChange={setBodyweightKg} error={issues?.issueFor('bodyweightKg')} hint="Used to score lifts relative to bodyweight, and for your daily water target. Each result keeps the bodyweight it was recorded with." />
            <Row align="flex-start">
              <View style={{ flex: 1 }}><NumberField label="Height" unit="cm" value={heightCm} onChange={setHeightCm} error={issues?.issueFor('heightCm')} /></View>
              <View style={{ flex: 1 }}><NumberField label="Birth year" value={birthYear} onChange={setBirthYear} decimals={false} error={issues?.issueFor('birthYear')} /></View>
            </Row>

            <Section title="Disciplines">
              {groupDisciplines(DISCIPLINES).map((group) => (
                <View key={group.key} style={{ marginBottom: space.md }}>
                  <T variant="tiny" style={{ marginBottom: space.xs }}>{group.title}</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {group.items.map((d) => {
                      const on = d.key in selected;
                      return (
                        <Chip
                          key={d.key}
                          label={d.name}
                          selected={on}
                          icon={on ? 'check' : undefined}
                          accessibilityLabel={`${tr(d.name)}, ${tr(on ? 'selected' : 'not selected')}`}
                          haptic={false}
                          onPress={() => toggleDiscipline(d.key, d.name, on)}
                        />
                      );
                    })}
                  </View>
                </View>
              ))}
              <T variant="tiny" style={{ marginTop: space.xs }}>Tap a discipline to add or remove it. Changes are kept when you save. Removing one never erases your history; logging that sport again brings it back.</T>
              {needsPrimary ? <View style={{ marginTop: space.md }}><Notice tone="warning" title="Choose your main path">Your main path was removed. Pick one below with “Make main”, then save.</Notice></View> : null}
              {Object.keys(selected).map((key) => {
                const d = DISCIPLINES.find((x) => x.key === key);
                if (!d) return null;
                return (
                  <Card key={key} style={{ marginTop: space.md }} accent={primary === key ? colors.goldDeep : undefined}>
                    <Row style={{ marginBottom: space.md }}>
                      <T variant="heading" style={{ flex: 1 }}>{d.name}</T>
                      <Chip label={primary === key ? 'Main' : 'Make main'} selected={primary === key} onPress={() => setPrimary(key)} />
                    </Row>
                    <NumberField label="Years of practice before Ascensis" value={selected[key] ?? null} onChange={(v) => setSelected((s) => ({ ...s, [key]: v }))} hint="Count active practice only; do not count breaks. Recognised as history; it never raises a score." />
                  </Card>
                );
              })}
            </Section>
      </>
    </Screen>
  );
}

/** The profile photo, saved as soon as it is chosen, separate from the form below. */
function PhotoEditor({ photoUrl, sex }: { photoUrl: string | null; sex: 'male' | 'female' | 'unspecified' }) {
  const upload = useUploadPhoto();
  const remove = useRemovePhoto();
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = upload.isPending || remove.isPending;
  const shown = preview ?? photoUrl;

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
    <View style={{ alignItems: 'center', marginBottom: space.xl }}>
      <Avatar photoUrl={shown} sex={sex} size={112} label="Your profile photo" />
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Button label={photoUrl ? 'Change photo' : 'Add a photo'} icon="plus" variant="secondary" onPress={() => void choose()} loading={upload.isPending} disabled={busy} />
        {photoUrl ? <Button label="Remove" variant="ghost" onPress={() => void clear()} loading={remove.isPending} disabled={busy} /> : null}
      </Row>
      <T variant="tiny" center style={{ marginTop: space.sm, maxWidth: 300 }}>Friends, rivals and guildmates see this next to your name. Location data is removed from the photo.</T>
      {problem ? <Notice tone="danger">{problem}</Notice> : null}
    </View>
  );
}

/** The profile banner, also saved as soon as it is chosen. The same photo heads Home. */
function BannerEditor() {
  const { banner, chosen, mainSport } = useMyBanner();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginBottom: space.xl }}>
      <T variant="label" style={{ marginBottom: space.xs }}>Profile banner</T>
      <Pressable accessibilityRole="button" accessibilityLabel={tr('Change banner')} onPress={() => setOpen(true)} style={({ pressed }) => [{ borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }, pressed ? { opacity: 0.8 } : null]}>
        <Image source={sportHeaderArt(banner, isDark ? 'dark' : 'light')} style={{ width: '100%', height: 88 }} resizeMode="cover" accessibilityIgnoresInvertColors />
        <Row style={{ paddingHorizontal: space.md, minHeight: 48 }}>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong" numberOfLines={1}>{chosen ? tr(BANNER_NAMES[chosen]) : tr('Follow my main sport')}</T>
            <T variant="tiny">Shown at the top of your profile and Home.</T>
          </View>
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </Row>
      </Pressable>
      <BannerPicker open={open} chosen={chosen} mainSport={mainSport} onClose={() => setOpen(false)} />
    </View>
  );
}
