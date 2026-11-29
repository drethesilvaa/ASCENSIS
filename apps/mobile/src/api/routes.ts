/**
 * Saved routes (api/modules/routes): routes the athlete keeps to run again,
 * from their own sessions or a friend's shared one. The watch gets a copy.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

/** Share of a route a session must cover to count for its best time (same as the server). */
export const ROUTE_COMPLETE_SHARE = 0.9;

export interface SavedRoute {
  id: string;
  name: string;
  typeKey: string;
  /** Google encoded polyline. */
  polyline: string;
  distanceM: number;
  elevationGainM: number | null;
  sourceActivityId: string | null;
  fromFriend: boolean;
  createdAt: string;
  attempts: number;
  /** Fastest session that covered at least 90 % of it. */
  bestSec: number | null;
  bestActivityId: string | null;
  lastAt: string | null;
}

export interface SavedRouteDetail extends SavedRoute {
  recent: { activityId: string; startedAt: string; durationSec: number; distanceM: number | null }[];
}

export const useSavedRoutes = (enabled = true) => useQuery<{ items: SavedRoute[] }, Error>({ queryKey: ['routes'], queryFn: () => api('/routes'), enabled });
export const useSavedRoute = (id: string | undefined) => useQuery<SavedRouteDetail, Error>({ queryKey: ['routes', id], queryFn: () => api(`/routes/${id}`), enabled: !!id });

export function useSaveRoute() {
  const qc = useQueryClient();
  return useMutation<SavedRoute, Error, { activityId: string; name?: string }>({
    mutationFn: (body) => api('/routes', { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['routes'] });
      void qc.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

export function useRenameRoute() {
  const qc = useQueryClient();
  return useMutation<SavedRoute, Error, { id: string; name: string }>({
    mutationFn: ({ id, name }) => api(`/routes/${id}`, { method: 'PATCH', body: { name } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['routes'] }),
  });
}

export function useDeleteRoute() {
  const qc = useQueryClient();
  return useMutation<{ deleted: boolean }, Error, string>({
    mutationFn: (id) => api(`/routes/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['routes'] });
      void qc.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}
