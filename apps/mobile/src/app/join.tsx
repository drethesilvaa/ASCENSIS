import { Redirect, useLocalSearchParams } from 'expo-router';
import { homeHref } from '@/lib/homeHref';
import { useAuth } from '@/stores/auth';

/**
 * A creator club link (…://join?code=NIA). Signed in, it opens the club's join
 * screen; signed out, sign-up with the code filled in (and the club offered).
 * Not behind the app's sign-in guard, so it works in either state.
 */
export default function JoinLink() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const clean = typeof code === 'string' ? code.trim().toUpperCase() : '';
  if (status === 'loading') return null;
  if (status !== 'signedIn' || !user) return <Redirect href={{ pathname: '/sign-up', params: clean ? { code: clean } : {} }} />;
  if (user.mustVerifyEmail || !user.onboarded || !user.hasCharacter) return <Redirect href={homeHref(user)} />;
  return <Redirect href={{ pathname: '/organisations/join', params: clean ? { code: clean } : {} }} />;
}
