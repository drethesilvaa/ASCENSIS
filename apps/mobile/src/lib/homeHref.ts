import type { Href } from 'expo-router';
import type { SessionUser } from '@/api/types';

/**
 * The screen an account in this state belongs on. Use it instead of `/`: three
 * route groups have an index (`(auth)`, `(setup)`, `(app)/(tabs)`), so `/` can
 * resolve to a group the root layout's guards currently block, and the router's
 * own fallback then picks the shortest open route (the `join` link page).
 */
export function homeHref(user: Pick<SessionUser, 'mustVerifyEmail' | 'onboarded' | 'hasCharacter'> | null | undefined): Href {
  if (!user) return '/(auth)';
  if (user.mustVerifyEmail) return '/verify-pending';
  if (!user.onboarded || !user.hasCharacter) return '/(setup)';
  return '/(app)/(tabs)';
}
