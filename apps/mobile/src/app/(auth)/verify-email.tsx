import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { Button, Notice, Screen, T } from '@/components/ui';
import { space } from '@/theme';

export default function VerifyEmail() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [state, setState] = useState<'working' | 'done' | 'error'>(() => token ? 'working' : 'error');
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void api('/auth/verify-email', { method: 'POST', body: { token }, anonymous: true })
      .then(() => { if (!cancelled) setState('done'); })
      .catch(() => { if (!cancelled) setState('error'); });
    return () => { cancelled = true; };
  }, [token]);
  return <Screen title="Verify your email" back>
    {state === 'working' ? <T variant="small">Checking your verification link…</T> : null}
    {state === 'done' ? <><Notice tone="success">Your email is verified. You can sign in now.</Notice><Button label="Sign in" onPress={() => router.replace('/sign-in')} style={{ marginTop: space.lg }} /></> : null}
    {state === 'error' ? <><Notice tone="danger">This verification link is invalid or has expired.</Notice><Button label="Back to sign in" variant="ghost" onPress={() => router.replace('/sign-in')} style={{ marginTop: space.lg }} /></> : null}
  </Screen>;
}
