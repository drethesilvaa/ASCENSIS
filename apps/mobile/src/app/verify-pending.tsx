import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { api, errorMessage } from '@/api/client';
import { Button, Notice, Screen, T } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { space } from '@/theme';

/**
 * Where a new account waits until its email is verified. Nothing else in the
 * app is reachable (the API refuses it too). Opening the link verifies the
 * email, in the app or in a browser; coming back to the app checks again.
 */
export default function VerifyPending() {
  const user = useAuth((s) => s.user);
  const refreshSession = useAuth((s) => s.refreshSession);
  const signOut = useAuth((s) => s.signOut);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  // The link is often opened in a browser or mail app: check again whenever the app comes back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshSession().catch(() => undefined);
    });
    return () => sub.remove();
  }, [refreshSession]);

  const check = async () => {
    setChecking(true);
    try {
      await refreshSession();
      if (useAuth.getState().user?.mustVerifyEmail) setNotice({ tone: 'warning', text: 'Your email is not verified yet. Open the link in the email we sent, then try again.' });
    } catch (e) {
      setNotice({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setChecking(false);
    }
  };

  const resend = async () => {
    setSending(true);
    try {
      const result = await api<{ sent: boolean; alreadyVerified: boolean; limited?: boolean }>('/auth/resend-verification', { method: 'POST' });
      if (result.alreadyVerified) { await refreshSession(); return; }
      setNotice(result.sent
        ? { tone: 'success', text: `A new link is on its way to ${user?.email ?? 'your email'}. It can take a minute, and may land in spam.` }
        : { tone: 'danger', text: result.limited ? 'You asked for several emails in a short time. Wait an hour and try again.' : 'We could not send the email right now. Please try again in a few minutes.' });
    } catch (e) {
      setNotice({ tone: 'danger', text: errorMessage(e) });
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen title="Verify your email">
      <T variant="body">We sent a link to <T variant="bodyStrong">{user?.email}</T>. Open it to finish creating your account.</T>
      <T variant="small" style={{ marginTop: space.sm }}>You can use Ascensis as soon as your email is verified.</T>
      {notice ? <View style={{ marginTop: space.lg }}><Notice tone={notice.tone}>{notice.text}</Notice></View> : null}
      <Button label="I have verified my email" loading={checking} onPress={() => void check()} style={{ marginTop: space.xl }} />
      <Button label="Send the email again" variant="secondary" icon="refresh" loading={sending} onPress={() => void resend()} style={{ marginTop: space.md }} />
      <Button label="Use a different email" variant="ghost" onPress={() => void signOut()} style={{ marginTop: space.md }} />
      <T variant="tiny" style={{ marginTop: space.xs }}>Signs you out so you can create the account again with another address.</T>
    </Screen>
  );
}
