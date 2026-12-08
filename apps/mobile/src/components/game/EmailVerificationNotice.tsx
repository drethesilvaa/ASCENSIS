import { useState } from 'react';
import { View } from 'react-native';
import { api, errorMessage } from '@/api/client';
import { Button, Notice } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { space } from '@/theme';

/** Shown while the account email is unverified, with a way to send the email again and see whether it went out. */
export function EmailVerificationNotice() {
  const user = useAuth((s) => s.user);
  const refreshSession = useAuth((s) => s.refreshSession);
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'sent' | 'failed'; message?: string }>({ kind: 'idle' });
  if (!user || user.emailVerified) return null;

  const resend = async () => {
    setState({ kind: 'sending' });
    try {
      const result = await api<{ sent: boolean; alreadyVerified: boolean; limited?: boolean }>('/auth/resend-verification', { method: 'POST' });
      if (result.alreadyVerified) { await refreshSession(); return; }
      setState(result.sent ? { kind: 'sent' } : { kind: 'failed', message: result.limited ? 'You asked for several emails in a short time. Wait an hour and try again.' : 'We could not send the email right now. Please try again in a few minutes.' });
    } catch (e) {
      setState({ kind: 'failed', message: errorMessage(e) });
    }
  };

  return (
    <View style={{ marginBottom: space.lg }}>
      {state.kind === 'sent' ? (
        <Notice tone="success" title="Email sent">Check {user.email} for a new link. It can take a minute, and may land in spam.</Notice>
      ) : state.kind === 'failed' ? (
        <Notice tone="danger" title="Not sent">{state.message}</Notice>
      ) : (
        <Notice tone="warning" title="Verify your email">We sent a link to {user.email}. Verifying lets you recover your account if you lose access.</Notice>
      )}
      {state.kind !== 'sent' ? <Button label="Send the email again" variant="ghost" small icon="refresh" loading={state.kind === 'sending'} onPress={() => void resend()} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
    </View>
  );
}
