import { router } from 'expo-router';
import { useState } from 'react';
import { api, ApiError, errorMessage } from '@/api/client';
import { Button, Field, Notice, Screen, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { space } from '@/theme';

export default function ForgotPassword() {
  const { t } = useT();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async () => {
    setBusy(true); setError(null);
    try { await api('/auth/request-password-reset', { method: 'POST', body: { email: email.trim() }, anonymous: true }); setSent(true); }
    catch (e) { setError(e); }
    finally { setBusy(false); }
  };
  const issue = error instanceof ApiError ? error : null;
  return <Screen title={t('auth.forgotPassword')} back>
    <T variant="small" style={{ marginBottom: space.xl }}>Enter your email and we&apos;ll send recovery instructions.</T>
    {sent ? <Notice tone="success">{t('auth.resetSent')}</Notice> : null}
    {error && !issue?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
    <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" error={issue?.issueFor('email')} />
    <Button label="Send instructions" onPress={submit} loading={busy} disabled={!email || sent} />
    <Button label="Back to sign in" variant="ghost" onPress={() => router.replace('/sign-in')} style={{ marginTop: space.sm }} />
  </Screen>;
}
