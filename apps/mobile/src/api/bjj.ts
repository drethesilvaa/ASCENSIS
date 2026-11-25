/**
 * Brazilian Jiu-Jitsu: your game, rolls with a friend, the class recap and
 * the rolls of a session (imported sessions included).
 */
import type { BjjGameSummary, BjjSession, PublicBjj, PublicBjjGame } from '@ascensis/engine';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import { useApiMutation } from './hooks';
import type { PlayerCard } from './types';

export type BjjSummary = Omit<BjjGameSummary, 'partners'> & {
  belt: { stepKey: string; stripes: number } | null;
  partners: (BjjGameSummary['partners'][number] & { player: PlayerCard | null })[];
};

export interface BjjTogether { sessions: number; rolls: number; since: string | null; last: string | null }

export interface BjjClassRecap {
  organisation: { id: string; name: string };
  attendees: { player: PlayerCard; activityId: string; session: PublicBjj | null }[];
  techniques: string[];
  rolls: number;
}

export const useBjjSummary = (enabled = true) => useQuery<BjjSummary, Error>({ queryKey: ['bjj', 'summary'], queryFn: () => api('/bjj/summary'), enabled });

/** A friend's game in counts (`publicBjjGame`). `shared` is false when they keep their training summary private. */
export interface BjjPlayerGame { shared: boolean; game: PublicBjjGame | null; belt: { stepKey: string; stripes: number } | null }
export const useBjjPlayerGame = (userId: string | undefined, enabled = true) =>
  useQuery<BjjPlayerGame, Error>({ queryKey: ['bjj', 'player', userId], queryFn: () => api(`/bjj/players/${userId}`), enabled: enabled && !!userId });

export const useBjjTogether = (userId: string | undefined, enabled = true) =>
  useQuery<BjjTogether, Error>({ queryKey: ['bjj', 'together', userId], queryFn: () => api(`/bjj/together/${userId}`), enabled: !!userId && enabled });

export const useBjjClass = (activityId: string | undefined, enabled = true) =>
  useQuery<{ recap: BjjClassRecap | null }, Error>({ queryKey: ['bjj', 'class', activityId], queryFn: () => api(`/bjj/class/${activityId}`), enabled: !!activityId && enabled });

/** Replace a session's rolls, gi and competition details. */
export const useSetBjj = (activityId: string) => useApiMutation<BjjSession, unknown>((bjj) => ({ path: `/activities/${activityId}/bjj`, method: 'PUT', body: { bjj } }));
