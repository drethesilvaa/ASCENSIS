import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/api/client';
import { useAuth } from '@/stores/auth';
import { Button, Notice, Screen, T } from '@/components/ui';
import { space } from '@/theme';

/**
 * Opened from the email link (via the https link page). It lives outside the
 * signed-in and signed-out route groups because people usually tap it while
 * signed in, right after creating their account.
 */
export default function VerifyEmail() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const signedIn = useAuth((s) => s.status === 'signedIn');
  const alreadyVerified = useAuth((s) => s.user?.emailVerified === true);
  const refreshSession = useAuth((s) => s.refreshSession);
  const next = () => router.replace(signedIn ? '/' : '/sign-in');
  const [state, setState] = useState<'working' | 'done' | 'error'>(() => token ? 'working' : 'error');
  // One request per token: a re-render (the session refreshing after success) must not send it again.
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!token || sent.current === token) return;
    sent.current = token;
    void api('/auth/verify-email', { method: 'POST', body: { token }, anonymous: true })
      .then(() => { setState('done'); void refreshSession().catch(() => undefined); })
      .catch(() => setState('error'));
  }, [token, refreshSession]);
  // A signed-in account that is already verified never needs the error, whatever happened to this link.
  if (state === 'error' && alreadyVerified) return <Screen title="Verify your email"><Notice tone="success">Your email is verified.</Notice><Button label="Continue" onPress={next} style={{ marginTop: space.lg }} /></Screen>;
  return <Screen title="Verify your email">
    {state === 'working' ? <T variant="small">Checking your verification link…</T> : null}
    {state === 'done' ? <><Notice tone="success">{signedIn ? 'Your email is verified.' : 'Your email is verified. You can sign in now.'}</Notice><Button label={signedIn ? 'Continue' : 'Sign in'} onPress={next} style={{ marginTop: space.lg }} /></> : null}
    {state === 'error' ? <><Notice tone="danger">{signedIn ? 'This verification link is invalid or has expired. You can send a new one from the app.' : 'This verification link is invalid or has expired. Sign in to send a new one.'}</Notice><Button label={signedIn ? 'Continue' : 'Back to sign in'} variant="ghost" onPress={next} style={{ marginTop: space.lg }} /></> : null}
  </Screen>;
}
