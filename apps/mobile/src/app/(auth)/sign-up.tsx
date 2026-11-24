import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { api as request, ApiError, errorMessage } from '@/api/client';
import { Button, Field, Notice, Screen, T, Toggle } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { useT } from '@/lib/i18n';
import { space } from '@/theme';

export default function SignUp() {
  const register = useAuth((s) => s.register);
  const { t } = useT();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const mismatch = !!password && !!confirm && password !== confirm;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // A creator's link can open sign-up with their code filled in: …://sign-up?code=MARIA
  const params = useLocalSearchParams<{ code?: string }>();
  const [referralCode, setReferralCode] = useState(() => (typeof params.code === 'string' ? params.code.toUpperCase() : ''));
  const code = referralCode.trim().toUpperCase();
  const [codeCheck, setCodeCheck] = useState<{ code: string; valid: boolean; name: string | null; club: { name: string } | null } | null>(null);
  // Off until the person turns it on: joining shows their character name to the creator.
  const [joinClub, setJoinClub] = useState(false);

  // Say whose code it is (or that it is wrong) while it is typed, instead of only on submit.
  useEffect(() => {
    if (!/^[A-Z0-9]{3,20}$/.test(code)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void request<{ valid: boolean; code: string; name: string | null; club: { name: string } | null }>(`/creators/codes/${encodeURIComponent(code)}`, { anonymous: true })
        .then((result) => { if (!cancelled) setCodeCheck(result); })
        .catch(() => undefined);
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [code]);
  const checked = codeCheck?.code === code ? codeCheck : null;
  const codeFormatError = code && !/^[A-Z0-9]{3,20}$/.test(code) ? 'Creator codes are 3–20 letters and digits.' : undefined;

  const submit = async () => {
    if (password.length < 10 || password !== confirm) return;
    setBusy(true);
    setError(null);
    try {
      await register({ displayName: displayName.trim(), email: email.trim(), password, ...(code ? { referralCode: code, joinCreatorClub: joinClub && !!checked?.club } : {}) });
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const api = error instanceof ApiError ? error : null;
  const codeRejected = api?.code === 'REFERRAL_CODE_NOT_FOUND';
  const codeError = codeFormatError ?? (checked && !checked.valid ? 'That creator code was not found. Check it, or leave it empty.' : undefined) ?? (codeRejected ? errorMessage(error) : undefined) ?? api?.issueFor('referralCode');
  return (
    <Screen title="Begin your Ascent" back>
      <T variant="small" style={{ marginBottom: space.xl }}>{t('auth.createAccount')}. Your character comes next.</T>
      {error && !api?.issues.length && !codeRejected ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Field label="Your name" value={displayName} onChangeText={setDisplayName} autoComplete="name" textContentType="name" error={api?.issueFor('displayName')} hint="How we address you. Your character gets its own name." returnKeyType="next" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" error={api?.issueFor('email')} returnKeyType="next" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" error={api?.issueFor('password')} hint="At least 10 characters." returnKeyType="next" />
      <Field label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" textContentType="newPassword" error={mismatch ? 'Passwords do not match.' : undefined} onSubmitEditing={submit} returnKeyType="go" />
      <Field label="Creator code (optional)" value={referralCode} onChangeText={(v) => setReferralCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} autoComplete="off" error={codeError} hint={checked?.valid ? `Code from ${checked.name}. You get a "Joined with ${checked.name}" badge on your profile.` : 'Got a code from a creator? Enter it to support them and get a badge on your profile. It can only be added in your first week.'} returnKeyType="go" onSubmitEditing={submit} />
      {checked?.valid && checked.club ? (
        <Toggle label={`Join ${checked.club.name}`} description={`Members-only challenges from ${checked.name}. ${checked.name} sees your character name; other members don’t.`} value={joinClub} onChange={setJoinClub} />
      ) : null}
      <Button label="Create account" onPress={submit} loading={busy} disabled={!displayName || !email || password.length < 10 || password !== confirm || !!codeFormatError || (!!checked && !checked.valid)} />
      <Button label="I already have an account" variant="ghost" onPress={() => router.replace('/sign-in')} style={{ marginTop: space.sm }} />
      <T variant="tiny" center style={{ marginTop: space.xl }}>Ascensis stores the training and health information you choose to log, to calculate your character&apos;s progression. You can export or delete all of it at any time from Settings. {t('auth.verifyEmail')}</T>
    </Screen>
  );
}
