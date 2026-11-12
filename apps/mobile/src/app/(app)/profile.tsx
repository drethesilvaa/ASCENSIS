import { DISCIPLINES, getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useMe, useMyEventPhotos, useRemovePhoto, useUploadPhoto } from '@/api/hooks';
import type { Me } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { EventPhoto } from '@/components/game';
import { pickProfilePhoto } from '@/services/photo';
import { formatDate } from '@/lib/format';
import { Button, Card, Chip, ErrorState, Field, Loading, Notice, NumberField, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';

type Sex = 'male' | 'female' | 'unspecified';

export default function Profile() {
  const me = useMe();
  if (me.isLoading) return <Screen title="Profile" back><Loading /></Screen>;
  if (!me.data) return <Screen title="Profile" back><ErrorState error={me.error} onRetry={() => void me.refetch()} /></Screen>;
  // Mounted once the profile has loaded, so the form starts from the saved values.
  return <ProfileForm me={me.data} />;
}

function ProfileForm({ me: m }: { me: Me }) {
  const saveProfile = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));
  const saveDisciplines = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/disciplines', method: 'PUT', body }));

  const p = m.profile;
  const eventPhotos = useMyEventPhotos();
  const [displayName, setDisplayName] = useState(p.displayName);
  const [sex, setSex] = useState<Sex>(p.sex);
  const [birthYear, setBirthYear] = useState<number | null>(p.birthYear);
  const [heightCm, setHeightCm] = useState<number | null>(p.heightCm);
  const [bodyweightKg, setBodyweightKg] = useState<number | null>(p.bodyweightKg);
  const [selected, setSelected] = useState<Record<string, number | null>>(() => Object.fromEntries(m.disciplines.map((d) => [d.disciplineKey, d.declaredYears])));
  const [primary, setPrimary] = useState<string | null>(m.disciplines.find((d) => d.isPrimary)?.disciplineKey ?? null);

  const practised = new Set(m.disciplines.filter((d) => d.origin === 'practised').map((d) => d.disciplineKey));
  const error = saveProfile.error ?? saveDisciplines.error;
  const issues = saveProfile.error instanceof ApiError ? saveProfile.error : null;

  const save = async () => {
    try {
      await saveProfile.mutateAsync({ displayName: displayName.trim(), sex, birthYear, heightCm, bodyweightKg });
      await saveDisciplines.mutateAsync({ disciplines: Object.entries(selected).map(([key, years]) => ({ key, isPrimary: key === primary, declaredYears: years })) });
      router.back();
    } catch {
      // The error is shown from mutation state.
    }
  };

  return (
    <Screen title="Profile" back footer={<Button label="Save" onPress={() => void save()} loading={saveProfile.isPending || saveDisciplines.isPending} disabled={displayName.trim().length < 2} />}>
      <>
            {error && !issues?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
            <PhotoEditor photoUrl={m.photoUrl} sex={m.profile.sex} />
            <Section title="Event photos">
              <Card>
                <T variant="tiny" style={{ marginBottom: space.md }}>Photos attached to your completed fitness and sport events.</T>
                {eventPhotos.data && eventPhotos.data.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                    {eventPhotos.data.map((photo) => (
                      <View key={photo.id} style={{ width: '31%', minWidth: 88 }}>
                        <EventPhoto photoId={photo.photoId} width={96} height={96} label={`Event photo from ${formatDate(photo.activity.startedAt, false)}`} />
                        <T variant="tiny" numberOfLines={1} style={{ marginTop: space.xs }}>{getActivityType(photo.activity.typeKey)?.name ?? photo.activity.typeKey}</T>
                      </View>
                    ))}
                  </View>
                ) : <T variant="small">Add a photo from an activity and it will appear here.</T>}
              </Card>
            </Section>
            <Field label="Your name" value={displayName} onChangeText={setDisplayName} maxLength={40} error={issues?.issueFor('displayName')} />
            <T variant="tiny" style={{ marginTop: -space.sm, marginBottom: space.lg }}>{m.email}</T>

            <T variant="label" style={{ marginBottom: space.xs }}>Reference group</T>
            <Segmented<Sex> value={sex} onChange={setSex} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'unspecified', label: 'Rather not say' }]} />
            <T variant="tiny" style={{ marginTop: space.xs, marginBottom: space.lg }}>Chooses the benchmark table results are scored against. It applies to results recorded from now on.</T>

            <NumberField label="Bodyweight" unit="kg" value={bodyweightKg} onChange={setBodyweightKg} error={issues?.issueFor('bodyweightKg')} hint="Used to score lifts relative to bodyweight, and for your daily water target. Each result keeps the bodyweight it was recorded with." />
            <Row align="flex-start">
              <View style={{ flex: 1 }}><NumberField label="Height" unit="cm" value={heightCm} onChange={setHeightCm} error={issues?.issueFor('heightCm')} /></View>
              <View style={{ flex: 1 }}><NumberField label="Birth year" value={birthYear} onChange={setBirthYear} decimals={false} error={issues?.issueFor('birthYear')} /></View>
            </Row>

            <Section title="Disciplines">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {DISCIPLINES.map((d) => {
                  const on = d.key in selected;
                  return (
                    <Chip
                      key={d.key}
                      label={d.name}
                      selected={on}
                      onPress={() => {
                        if (on && practised.has(d.key)) return; // practised disciplines stay on record
                        setSelected((s) => {
                          const next = { ...s };
                          if (on) delete next[d.key];
                          else next[d.key] = null;
                          return next;
                        });
                        if (!on && !primary) setPrimary(d.key);
                        if (on && primary === d.key) setPrimary(null);
                      }}
                    />
                  );
                })}
              </View>
              <T variant="tiny" style={{ marginTop: space.sm }}>Changing sport never erases your history. A discipline you have logged activity in stays on record; you can add others at any time.</T>
              {Object.keys(selected).map((key) => {
                const d = DISCIPLINES.find((x) => x.key === key);
                if (!d) return null;
                return (
                  <Card key={key} style={{ marginTop: space.md }} accent={primary === key ? colors.goldDeep : undefined}>
                    <Row style={{ marginBottom: space.md }}>
                      <T variant="heading" style={{ flex: 1 }}>{d.name}</T>
                      <Chip label={primary === key ? 'Main' : 'Make main'} selected={primary === key} onPress={() => setPrimary(key)} />
                    </Row>
                    <NumberField label="Years of experience before Ascensis" value={selected[key] ?? null} onChange={(v) => setSelected((s) => ({ ...s, [key]: v }))} hint="Recognised as history. It never raises a score." />
                  </Card>
                );
              })}
            </Section>
      </>
    </Screen>
  );
}

/** The profile photo, saved as soon as it is chosen — separate from the form below. */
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
