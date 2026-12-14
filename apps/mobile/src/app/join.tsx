import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { homeHref } from '@/lib/homeHref';
import { savePendingJoin } from '@/lib/pendingJoin';
import { useAuth } from '@/stores/auth';

/**
 * A creator club link (…://join?code=NIA). Signed in, it opens the club's join
 * screen; signed out, sign-up with the code filled in (and the club offered).
 * Until the account can join, the code waits (lib/pendingJoin).
 * Not behind the app's sign-in guard, so it works in either state.
 */
export default function JoinLink() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const clean = typeof code === 'string' ? code.trim().toUpperCase() : '';
  const ready = status === 'signedIn' && !!user && !user.mustVerifyEmail && user.onboarded && user.hasCharacter;
  const waiting = status !== 'loading' && !ready;
  useEffect(() => {
    if (waiting && clean) void savePendingJoin(clean);
  }, [waiting, clean]);
  if (status === 'loading') return null;
  if (status !== 'signedIn' || !user) return <Redirect href={{ pathname: '/sign-up', params: clean ? { code: clean } : {} }} />;
  if (user.mustVerifyEmail || !user.onboarded || !user.hasCharacter) return <Redirect href={homeHref(user)} />;
  return <Redirect href={{ pathname: '/organisations/join', params: clean ? { code: clean } : {} }} />;
}
