import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { api, ApiError, errorMessage } from '@/api/client';
import { Button, Field, Notice, Screen, T } from '@/components/ui';
import { space } from '@/theme';

export default function ResetPassword() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async () => {
    setBusy(true); setError(null);
    try { await api('/auth/reset-password', { method: 'POST', body: { token, password }, anonymous: true }); setDone(true); }
    catch (e) { setError(e); }
    finally { setBusy(false); }
  };
  const issue = error instanceof ApiError ? error : null;
  return <Screen title="Reset password" back>
    {done ? <><Notice tone="success">Your password has been changed. You can sign in now.</Notice><Button label="Sign in" onPress={() => router.replace('/sign-in')} style={{ marginTop: space.lg }} /></> : <>
      <T variant="small" style={{ marginBottom: space.xl }}>Choose a new password for your Ascensis account.</T>
      {!token ? <Notice tone="danger">This reset link is missing or invalid.</Notice> : null}
      {error && !issue?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" error={issue?.issueFor('password')} />
      <Field label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" error={password && confirm && password !== confirm ? 'Passwords do not match.' : undefined} />
      <Button label="Change password" onPress={submit} loading={busy} disabled={!token || password.length < 10 || password !== confirm} />
    </>}
  </Screen>;
}
