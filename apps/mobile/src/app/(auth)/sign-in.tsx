import { router } from 'expo-router';
import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { Button, Field, Notice, Screen, T } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { space } from '@/theme';

export default function SignIn() {
  const signIn = useAuth((s) => s.signIn);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      // The root layout swaps to the app as soon as the session exists.
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const api = error instanceof ApiError ? error : null;
  return (
    <Screen title="Welcome back" back>
      <T variant="small" style={{ marginBottom: space.xl }}>Sign in to return to your character.</T>
      {error && !api?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" error={api?.issueFor('email')} returnKeyType="next" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" error={api?.issueFor('password')} onSubmitEditing={submit} returnKeyType="go" />
      <Button label="Sign in" onPress={submit} loading={busy} disabled={!email || !password} />
      <Button label="Forgot password?" variant="ghost" onPress={() => router.push('/forgot-password')} style={{ marginTop: space.sm }} />
      <Button label="Create an account instead" variant="ghost" onPress={() => router.replace('/sign-up')} style={{ marginTop: space.sm }} />
    </Screen>
  );
}
