import type { MatchDetails } from '@ascensis/engine';
import { useApiMutation } from './hooks';

/** Sets (or, with null, clears) how a match went. Works on imported sessions too. */
export const useSetMatch = (activityId: string) =>
  useApiMutation<MatchDetails | null, unknown>((match) => ({ path: `/activities/${activityId}/match`, method: 'PUT', body: { match } }));
