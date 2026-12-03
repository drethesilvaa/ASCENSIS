/**
 * Sport hubs (engine sports/hubs.ts): "Your lifts", "Your running" and the
 * hybrid view. BJJ has its own endpoints (api/bjj.ts).
 */
import type { HybridSummary, PublicHybrid, PublicRunning, PublicStrength, RunningSummary, StrengthSummary } from '@ascensis/engine';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';

export type HubSport = 'strength' | 'running' | 'hybrid' | 'crossfit';

interface Summaries { strength: StrengthSummary; running: RunningSummary; hybrid: HybridSummary; crossfit: never }
interface Publics { strength: PublicStrength; running: PublicRunning; hybrid: PublicHybrid; crossfit: never }

export const useSportSummary = <S extends HubSport>(sport: S, enabled = true) =>
  useQuery<Summaries[S], Error>({ queryKey: ['sports', sport, 'summary'], queryFn: () => api(`/sports/${sport}/summary`), enabled });

/** A friend's hub in its public shape. `shared` is false when they keep their training summary private. */
export const useSportPlayer = <S extends HubSport>(sport: S, userId: string | undefined, enabled = true) =>
  useQuery<{ shared: boolean; game: Publics[S] | null }, Error>({ queryKey: ['sports', sport, 'player', userId], queryFn: () => api(`/sports/${sport}/players/${userId}`), enabled: enabled && !!userId });
