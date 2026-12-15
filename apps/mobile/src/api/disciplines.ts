/**
 * The Disciplines overview (API: GET /disciplines/overview): every path in one
 * call, composed on the server from enrolments, progression, belts and milestones.
 */
import type { MatchRecord } from '@ascensis/engine';
import type { Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';

export type DestinationKind = 'hub' | 'belt' | 'milestone' | 'detail';
/** `historical`: the path is not active; open it read-only. */
export interface Destination { kind: DestinationKind; key: string; historical?: boolean }

export interface DisciplineEntry {
  discipline: string;
  name: string;
  pathName: string;
  isPrimary: boolean;
  isRemoved: boolean;
  removedAt: string | null;
  power: number | null;
  masteryHours: number | null;
  masteryTier: string | null;
  lastPracticedAt: string | null;
  sessionsThisWeek: number;
  attributes: { key: string; name: string; current: number | null }[];
  hasBeltLadder: boolean;
  beltProgress: { label: string; achievedAt: string } | null;
  milestones: { id: string; kind: string; label: string; achievedAt: string }[];
  recentActivity: { id: string; typeKey: string; localDate: string }[];
  destination: Destination;
}

export interface RecentProgressionItem {
  eventId: string;
  discipline: string;
  eventType: 'belt' | 'milestone' | 'power';
  occurredAt: string;
  title: string;
  delta?: number;
  destination: Destination;
}

export interface DisciplinesOverview {
  today: string;
  weekStart: string;
  active: DisciplineEntry[];
  other: DisciplineEntry[];
  recentProgression: RecentProgressionItem[];
}

export const useDisciplinesOverview = () =>
  useQuery<DisciplinesOverview, Error>({ queryKey: ['disciplines', 'overview'], queryFn: () => api('/disciplines/overview') });

/** Where a destination opens. `historical`: a removed path always opens the read-only detail view, which explains how it comes back and still links on to its hub or belt page. */
export function destinationHref(d: Destination, historical = false): Href {
  if (historical || d.historical) return { pathname: '/disciplines/[key]', params: { key: d.key, history: '1' } };
  switch (d.kind) {
    case 'hub':
      return d.key === 'bjj' ? '/bjj' : { pathname: '/sports/[sport]', params: { sport: d.key } };
    case 'belt':
      return { pathname: '/belt/[discipline]', params: { discipline: d.key } };
    case 'milestone':
      return { pathname: '/milestones/[id]', params: { id: d.key } };
    default:
      return { pathname: '/disciplines/[key]', params: { key: d.key } };
  }
}

/** The explicit action label on a card. */
export function destinationLabel(d: Destination): string {
  return d.kind === 'hub' ? 'Open hub' : d.kind === 'belt' ? 'View belt path' : d.kind === 'milestone' ? 'View milestone' : 'View path';
}

/** The profile editor with this path already added to its draft. */
export const addToPathsHref = (key: string): Href => ({ pathname: '/profile/edit', params: { add: key } });

/** Win/loss record of a match sport (API: GET /disciplines/:key/record); `record` is null without sessions. */
export const useMatchRecord = (key: string, enabled = true) =>
  useQuery<{ record: MatchRecord | null }, Error>({ queryKey: ['match-record', key], queryFn: () => api(`/disciplines/${key}/record`), enabled });
