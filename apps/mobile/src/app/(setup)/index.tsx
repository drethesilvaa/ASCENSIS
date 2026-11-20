import { checkProfileBasics, DEFAULT_APPEARANCE, DISCIPLINES, kgFrom, kgTo } from '@ascensis/engine';
import { track } from '@/services/monitoring';
import { useT } from '@/lib/i18n';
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
  const { t } = useT();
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
          <Button label={t('a.setup.signOut')} variant="ghost" onPress={() => void signOut()} />
        </View>
      </Screen>
    );
  }

  if (step === 1) {
    return (
      <Screen title={t('a.setup.aboutTitle')} subtitle={t('a.setup.aboutSubtitle')} footer={<Row><Button label={t('a.setup.back')} variant="ghost" onPress={() => setStep(0)} style={{ flex: 1 }} /><Button label={t('a.setup.continue')} onPress={continueFromProfile} style={{ flex: 2 }} /></Row>}>
        {Object.keys(stepIssues).length ? <Notice tone="danger" title={t('a.setup.checkThese')}>{Object.values(stepIssues).join(' ')}</Notice> : null}
        <T variant="label" style={{ marginBottom: space.xs }}>{t('a.setup.units')}</T>
        <Segmented<'metric' | 'imperial'> value={units} onChange={switchUnits} options={[{ value: 'metric', label: 'kg · cm · km' }, { value: 'imperial', label: 'lb · in · mi' }]} />
        <View style={{ height: space.lg }} />
        <T variant="label" style={{ marginBottom: space.xs }}>{t('a.setup.reference')}</T>
        <Segmented<Sex> value={sex} onChange={setSex} options={[{ value: 'female', label: t('a.setup.female') }, { value: 'male', label: t('a.setup.male') }, { value: 'unspecified', label: t('a.setup.unspecified') }]} />
        <T variant="tiny" style={{ marginTop: space.xs, marginBottom: space.lg }}>{t('a.setup.referenceNote')}</T>
        <NumberField label={t('a.setup.bodyweight')} unit={imperial ? 'lb' : 'kg'} value={bodyweight} onChange={setBodyweight} error={stepIssues.bodyweightKg ?? issues?.issueFor('bodyweightKg')} hint={t('a.setup.bodyweightHint')} />
        <Row align="flex-start">
          <View style={{ flex: 1 }}><NumberField label={t('a.setup.height')} unit={imperial ? 'in' : 'cm'} value={heightCm} onChange={setHeightCm} error={stepIssues.heightCm ?? issues?.issueFor('heightCm')} /></View>
          <View style={{ flex: 1 }}><NumberField label={t('a.setup.birthYear')} value={birthYear} onChange={setBirthYear} decimals={false} error={stepIssues.birthYear ?? issues?.issueFor('birthYear')} placeholder={t('a.setup.birthYearPlaceholder')} /></View>
        </Row>
        <T variant="tiny" style={{ marginBottom: space.md }}>{t('a.setup.ageNote')}</T>
        <Notice>{t('a.setup.private')}</Notice>
      </Screen>
    );
  }

  const chosen = Object.keys(selected);
  return (
    <Screen
      title={t('a.setup.disciplinesTitle')}
      subtitle={t('a.setup.disciplinesSubtitle')}
      footer={<Row><Button label={t('a.setup.back')} variant="ghost" onPress={() => setStep(1)} style={{ flex: 1 }} /><Button label={chosen.length ? t('a.setup.continue') : t('a.setup.skip')} onPress={submit} loading={busy} style={{ flex: 2 }} /></Row>}>
      {error ? (
        <Notice tone="danger" title={issues?.issues.length ? t('a.setup.fix') : undefined}>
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
              <Chip label={primary === key ? t('a.setup.main') : t('a.setup.makeMain')} selected={primary === key} onPress={() => setPrimary(key)} />
            </Row>
            <View style={{ marginTop: space.md }}>
              <NumberField
                label={t('a.setup.years')}
                value={selected[key] ?? null}
                onChange={(v) => setSelected((s) => ({ ...s, [key]: v }))}
                hint={t('a.setup.yearsHint')}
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
  const { t } = useT();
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
      track('character_created');
      await refreshSession();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <Screen title={t('a.setup.characterTitle')} subtitle={copy.createSubtitle} footer={<Button label={copy.createAction} onPress={submit} loading={busy} disabled={name.trim().length < 2 || upload.isPending} />}>
      <View style={{ alignItems: 'center', marginBottom: space.lg }}>
        <Avatar photoUrl={photoPreview} sex={me.data?.profile.sex} size={170} label={t('a.setup.photoLabel')} />
        <Button label={photoPreview ? t('a.setup.changePhoto') : t('a.setup.choosePhoto')} icon="plus" variant="secondary" onPress={() => void choosePhoto()} loading={upload.isPending} disabled={busy} style={{ marginTop: space.md }} />
        <T variant="tiny" center style={{ marginTop: space.sm, maxWidth: 300 }}>{t('a.setup.photoNote')}</T>
        {photoError ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{photoError}</Notice></View> : null}
        <T variant="title" style={{ marginTop: space.sm }}>{name.trim() || t('a.setup.unnamed')}</T>
        <T variant="label" color={colors.textMuted}>{t('a.setup.dormant')}</T>
      </View>
      {error && !issues?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Field label={t('a.setup.name')} value={name} onChangeText={setName} maxLength={24} autoCapitalize="words" error={issues?.issueFor('name')} hint={t('a.setup.nameHint')} />
      <Notice>{t('a.setup.appearanceNote')}</Notice>
    </Screen>
  );
}
