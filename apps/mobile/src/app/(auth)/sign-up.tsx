import { router } from 'expo-router';
import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { Button, Field, Notice, Screen, T } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { useT } from '@/lib/i18n';
import { space } from '@/theme';

export default function SignUp() {
  const register = useAuth((s) => s.register);
  const { t } = useT();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await register({ displayName: displayName.trim(), email: email.trim(), password });
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const api = error instanceof ApiError ? error : null;
  return (
    <Screen title="Begin your Ascent" back>
      <T variant="small" style={{ marginBottom: space.xl }}>{t('auth.createAccount')}. Your character comes next.</T>
      {error && !api?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Field label="Your name" value={displayName} onChangeText={setDisplayName} autoComplete="name" textContentType="name" error={api?.issueFor('displayName')} hint="How we address you. Your character gets its own name." returnKeyType="next" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" error={api?.issueFor('email')} returnKeyType="next" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" error={api?.issueFor('password')} hint="At least 10 characters." onSubmitEditing={submit} returnKeyType="go" />
      <Button label="Create account" onPress={submit} loading={busy} disabled={!displayName || !email || password.length < 10} />
      <Button label="I already have an account" variant="ghost" onPress={() => router.replace('/sign-in')} style={{ marginTop: space.sm }} />
      <T variant="tiny" center style={{ marginTop: space.xl }}>Ascensis stores the training and health information you choose to log, to calculate your character&apos;s progression. You can export or delete all of it at any time from Settings. {t('auth.verifyEmail')}</T>
    </Screen>
  );
}
