import { checkProfileBasics, DEFAULT_APPEARANCE, DISCIPLINES, kgFrom, kgTo } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { api, ApiError, errorMessage } from '@/api/client';
import { Avatar } from '@/components/art/Avatar';
import { useMe, useUploadPhoto } from '@/api/hooks';
import { Button, Card, Chip, Field, Notice, NumberField, Row, Screen, Segmented, T } from '@/components/ui';
import { pickProfilePhoto } from '@/services/photo';
import { useAuth } from '@/stores/auth';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

type Sex = 'male' | 'female' | 'unspecified';

const PROFILE_FIELDS = ['birthYear', 'heightCm', 'bodyweightKg'];

export default function Setup() {
  const user = useAuth((s) => s.user);
  return user?.onboarded ? <CreateCharacter /> : <Onboarding />;
}

// ───────────────────────── Onboarding ─────────────────────────

function Onboarding() {
  const refreshSession = useAuth((s) => s.refreshSession);
  const signOut = useAuth((s) => s.signOut);
  const [step, setStep] = useState(0);
  const [sex, setSex] = useState<Sex>('unspecified');
  const [birthYear, setBirthYear] = useState<number | null>(null);
  const [heightCm, setHeightCm] = useState<number | null>(null);
  const [bodyweight, setBodyweight] = useState<number | null>(null);
  const [units, setUnits] = useState<'metric' | 'imperial'>('metric');
  const [stepIssues, setStepIssues] = useState<Record<string, string>>({});
  const imperial = units === 'imperial';
  // Typed in the chosen unit; the API always receives metric.
  const bodyweightKg = bodyweight === null ? null : Math.round(kgFrom(bodyweight, imperial ? 'lb' : 'kg') * 10) / 10;
  const heightInCm = heightCm === null ? null : imperial ? Math.round(heightCm * 2.54 * 10) / 10 : heightCm;
  const switchUnits = (next: 'metric' | 'imperial') => {
    if (next === units) return;
    if (bodyweight !== null) setBodyweight(Math.round((next === 'imperial' ? kgTo(bodyweight, 'lb') : kgFrom(bodyweight, 'lb')) * 10) / 10);
    if (heightCm !== null) setHeightCm(Math.round((next === 'imperial' ? heightCm / 2.54 : heightCm * 2.54) * 10) / 10);
    setUnits(next);
  };
  /** Step 2 is checked against the server's own limits before moving on. */
  const continueFromProfile = () => {
    const found = checkProfileBasics({ birthYear, heightCm: heightInCm, bodyweightKg });
    setStepIssues(Object.fromEntries(found.map((i) => [i.field, i.message])));
    if (found.length === 0) setStep(2);
  };
  const [selected, setSelected] = useState<Record<string, number | null>>({});
  const [primary, setPrimary] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const issues = error instanceof ApiError ? error : null;

  const toggle = (key: string) => {
    setSelected((s) => {
      const next = { ...s };
      if (key in next) {
        delete next[key];
        if (primary === key) setPrimary(Object.keys(next)[0] ?? null);
      } else {
        next[key] = null;
        if (!primary) setPrimary(key);
      }
      return next;
    });
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/me/onboarding', {
        method: 'POST',
        body: {
          sex,
          birthYear,
          heightCm: heightInCm,
          bodyweightKg,
          units,
          utcOffsetMinutes: -new Date().getTimezoneOffset(),
          disciplines: Object.entries(selected).map(([key, years]) => ({ key, isPrimary: key === primary, declaredYears: years })),
        },
      });
      await refreshSession();
    } catch (e) {
      setError(e);
      setBusy(false);
      // A problem with a field from the previous screen: take the athlete back to it.
      const fieldIssues = e instanceof ApiError ? e.issues.filter((i) => i.field && PROFILE_FIELDS.includes(i.field)) : [];
      if (fieldIssues.length) {
        setStepIssues(Object.fromEntries(fieldIssues.map((i) => [i.field!, i.message])));
        setStep(1);
      }
    }
  };

  if (step === 0) {
    return (
      <Screen scroll={false} contentStyle={{ justifyContent: 'space-between' }}>
        <Animated.View entering={FadeIn.duration(800)} style={{ flex: 1, justifyContent: 'center' }}>
          <T variant="label" color={colors.gold}>{copy.introEyebrow}</T>
          <T variant="display" style={{ marginTop: space.xs }}>{copy.introTitle}</T>
          {copy.introParagraphs.map((paragraph, i) => (
            <T key={i} variant="lore" style={{ marginTop: i === 0 ? space.xl : space.md }}>{paragraph}</T>
          ))}
        </Animated.View>
        <View style={{ gap: space.sm }}>
          <Button label={copy.introAction} onPress={() => setStep(1)} />
          <Button label="Sign out" variant="ghost" onPress={() => void signOut()} />
        </View>
      </Screen>
    );
  }

  if (step === 1) {
    return (
      <Screen title="About you" subtitle="All optional. It makes your scores fairer." footer={<Row><Button label="Back" variant="ghost" onPress={() => setStep(0)} style={{ flex: 1 }} /><Button label="Continue" onPress={continueFromProfile} style={{ flex: 2 }} /></Row>}>
        {Object.keys(stepIssues).length ? <Notice tone="danger" title="Check these before continuing">{Object.values(stepIssues).join(' ')}</Notice> : null}
        <T variant="label" style={{ marginBottom: space.xs }}>Units</T>
        <Segmented<'metric' | 'imperial'> value={units} onChange={switchUnits} options={[{ value: 'metric', label: 'kg · cm · km' }, { value: 'imperial', label: 'lb · in · mi' }]} />
        <View style={{ height: space.lg }} />
        <T variant="label" style={{ marginBottom: space.xs }}>Reference group</T>
        <Segmented<Sex> value={sex} onChange={setSex} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'unspecified', label: 'Rather not say' }]} />
        <T variant="tiny" style={{ marginTop: space.xs, marginBottom: space.lg }}>Used only to choose the benchmark table a result is scored against, so equal efforts earn equal scores. If you would rather not say, you are scored against the midpoint.</T>
        <NumberField label="Bodyweight" unit={imperial ? 'lb' : 'kg'} value={bodyweight} onChange={setBodyweight} error={stepIssues.bodyweightKg ?? issues?.issueFor('bodyweightKg')} hint="Lifts are scored relative to bodyweight. Without it they are recorded but cannot be scored." />
        <Row align="flex-start">
          <View style={{ flex: 1 }}><NumberField label="Height" unit={imperial ? 'in' : 'cm'} value={heightCm} onChange={setHeightCm} error={stepIssues.heightCm ?? issues?.issueFor('heightCm')} /></View>
          <View style={{ flex: 1 }}><NumberField label="Birth year" value={birthYear} onChange={setBirthYear} decimals={false} error={stepIssues.birthYear ?? issues?.issueFor('birthYear')} placeholder="e.g. 1994" /></View>
        </Row>
        <T variant="tiny" style={{ marginBottom: space.md }}>Scores use open (all-ages) tables. With your birth year, each result also shows an age-graded score beside it — your power and rank never drop because of age alone.</T>
        <Notice>This stays private. It is never shown to other athletes.</Notice>
      </Screen>
    );
  }

  const chosen = Object.keys(selected);
  return (
    <Screen
      title="Your disciplines"
      subtitle="Pick what you practise. You can change this at any time — the Ascent has many roads."
      footer={<Row><Button label="Back" variant="ghost" onPress={() => setStep(1)} style={{ flex: 1 }} /><Button label={chosen.length ? 'Continue' : 'Skip for now'} onPress={submit} loading={busy} style={{ flex: 2 }} /></Row>}>
      {error ? (
        <Notice tone="danger" title={issues?.issues.length ? 'Some details need fixing' : undefined}>
          {issues?.issues.length ? issues.issues.map((i) => i.message).join(' ') : errorMessage(error)}
        </Notice>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {DISCIPLINES.map((d) => (
          <Chip key={d.key} label={d.name} selected={d.key in selected} onPress={() => toggle(d.key)} />
        ))}
      </View>
      {chosen.map((key) => {
        const d = DISCIPLINES.find((x) => x.key === key)!;
        return (
          <Card key={key} style={{ marginTop: space.md }} accent={primary === key ? colors.goldDeep : undefined}>
            <Row>
              <View style={{ flex: 1 }}>
                <T variant="heading">{d.name}</T>
                <T variant="lore" style={{ fontSize: 15, lineHeight: 20 }}>{d.pathName}</T>
              </View>
              <Chip label={primary === key ? 'Main' : 'Make main'} selected={primary === key} onPress={() => setPrimary(key)} />
            </Row>
            <View style={{ marginTop: space.md }}>
              <NumberField
                label="Years of experience so far"
                value={selected[key] ?? null}
                onChange={(v) => setSelected((s) => ({ ...s, [key]: v }))}
                hint="Recognised as your history. It never raises a score — what you can do today is shown by what you log."
              />
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

// ───────────────────────── Character creation ─────────────────────────

function CreateCharacter() {
  const refreshSession = useAuth((s) => s.refreshSession);
  const me = useMe();
  const upload = useUploadPhoto();
  const [name, setName] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const issues = error instanceof ApiError ? error : null;

  const choosePhoto = async () => {
    setPhotoError(null);
    try {
      const picked = await pickProfilePhoto();
      if (!picked) return;
      setPhotoPreview(picked.uri);
      await upload.mutateAsync(picked.base64);
    } catch (e) {
      setPhotoError(errorMessage(e));
      setPhotoPreview(null);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/character', { method: 'POST', body: { name: name.trim(), appearance: DEFAULT_APPEARANCE } });
      await refreshSession();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <Screen title="Your character" subtitle={copy.createSubtitle} footer={<Button label={copy.createAction} onPress={submit} loading={busy} disabled={name.trim().length < 2 || upload.isPending} />}>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <Avatar photoUrl={photoPreview} sex={me.data?.profile.sex} size={170} label="Your profile photo" />
        <Button label={photoPreview ? 'Change profile photo' : 'Choose profile photo'} icon="plus" variant="secondary" onPress={() => void choosePhoto()} loading={upload.isPending} disabled={busy} style={{ marginTop: space.md }} />
        <T variant="tiny" center style={{ marginTop: space.sm, maxWidth: 300 }}>Use a photo of yourself, or skip for now and add one later from your profile.</T>
        {photoError ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{photoError}</Notice></View> : null}
        <T variant="title" style={{ marginTop: space.sm }}>{name.trim() || 'Unnamed'}</T>
        <T variant="label" color={colors.textMuted}>Human · Dormant · Level 1</T>
      </View>
      {error && !issues?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Field label="Character name" value={name} onChangeText={setName} maxLength={24} autoCapitalize="words" error={issues?.issueFor('name')} hint="2–24 characters. Shown to other athletes." />
      <Notice>Character appearance controls are paused while Ascensis uses real profile photos. Your progression traits remain private and will not be exposed as internal codes.</Notice>
    </Screen>
  );
}
