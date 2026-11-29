import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/api/client';
import { homeHref } from '@/lib/homeHref';
import { useAuth } from '@/stores/auth';
import { Button, Notice, Screen, T } from '@/components/ui';
import { space } from '@/theme';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A failure that says nothing about the link: no connection, the server waking up or busy. */
const transient = (error: unknown) =>
  !(error instanceof ApiError) || error.isNetwork || error.status >= 500 || error.status === 429;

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
  // Read the account at tap time: the session refreshes after the link is accepted.
  const next = () => {
    const { status, user } = useAuth.getState();
    router.replace(status === 'signedIn' && user ? homeHref(user) : '/sign-in');
  };
  const [state, setState] = useState<'working' | 'done' | 'error' | 'offline'>(() => token ? 'working' : 'error');
  // One request per token: a re-render (the session refreshing after success) must not send it again.
  const sent = useRef<string | null>(null);

  const verify = useCallback(async (value: string) => {
    setState('working');
    // The app has usually just come back from the mail app, and the first request after that
    // often fails on the way (a stale connection, the server waking up). Those say nothing
    // about the link, so try again before telling anyone it is broken.
    let failure: unknown;
    for (const delay of [0, 1200, 3000]) {
      if (delay) await wait(delay);
      try {
        await api('/auth/verify-email', { method: 'POST', body: { token: value }, anonymous: true });
        setState('done');
        void refreshSession().catch(() => undefined);
        return;
      } catch (error) {
        failure = error;
        if (!transient(error)) break;
      }
    }
    // Before showing an error, ask the server: another open of this link may already have verified the account.
    await refreshSession().catch(() => undefined);
    if (useAuth.getState().user?.emailVerified) { setState('done'); return; }
    setState(transient(failure) ? 'offline' : 'error');
  }, [refreshSession]);

  useEffect(() => {
    if (!token || sent.current === token) return;
    sent.current = token;
    void verify(token);
  }, [token, verify]);

  // A signed-in account that is already verified never needs an error, whatever happened to this link.
  if ((state === 'error' || state === 'offline') && alreadyVerified) return <Screen title="Verify your email"><Notice tone="success">Your email is verified.</Notice><Button label="Continue" onPress={next} style={{ marginTop: space.lg }} /></Screen>;
  return <Screen title="Verify your email">
    {state === 'working' ? <T variant="small">Checking your verification link…</T> : null}
    {state === 'done' ? <><Notice tone="success">{signedIn ? 'Your email is verified.' : 'Your email is verified. You can sign in now.'}</Notice><Button label={signedIn ? 'Continue' : 'Sign in'} onPress={next} style={{ marginTop: space.lg }} /></> : null}
    {state === 'offline' && token ? <><Notice tone="warning">We could not reach Ascensis to confirm your email. Check your connection and try again.</Notice><Button label="Try again" icon="refresh" onPress={() => void verify(token)} style={{ marginTop: space.lg }} /><Button label={signedIn ? 'Continue' : 'Back to sign in'} variant="ghost" onPress={next} style={{ marginTop: space.md }} /></> : null}
    {state === 'error' ? <><Notice tone="danger">{signedIn ? 'This verification link is invalid or has expired. You can send a new one from the app.' : 'This verification link is invalid or has expired. Sign in to send a new one.'}</Notice><Button label={signedIn ? 'Continue' : 'Back to sign in'} variant="ghost" onPress={next} style={{ marginTop: space.lg }} /></> : null}
  </Screen>;
}
