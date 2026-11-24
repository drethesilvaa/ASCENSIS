/**
 * Belt journey: belts, stripes and degrees for disciplines with a belt ladder
 * (jiu-jitsu, judo, karate), the coach's promotion and the academy roster.
 */
import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import { useApiMutation } from './hooks';
import type { PlayerCard, Progress } from './types';

export interface BeltMark {
  id: string;
  stripes: number;
  label: string;
  achievedAt: string;
  verified: boolean;
  flagged: boolean;
  /** Set when a coach recorded it. */
  coachName: string | null;
}

export interface BeltJourney {
  disciplineKey: string;
  disciplineName: string;
  rulesSource: string | null;
  current: { stepKey: string; stripes: number; label: string; since: string; lastMarkAt: string; verified: boolean; flagged: boolean; milestoneId?: string } | null;
  outlook: {
    monthsAtBelt: number;
    monthsSinceLastMark: number;
    next: { kind: 'mark' | 'belt'; stepKey: string; stripes: number } | null;
    minimumMonths: number | null;
    minimumMetAt: string | null;
  } | null;
  matHoursAtBelt: number;
  matHoursTotal: number;
  youthTransitionDue: boolean;
  timeline: { stepKey: string; name: string; from: string; to: string | null; marks: BeltMark[] }[];
}

export interface GradeIssue { code: string; severity: 'flag' | 'note'; message: string }

export interface BeltWriteResponse {
  milestone: { id: string; label: string };
  issues: GradeIssue[];
  progress?: Progress;
}

export interface AcademyBeltMember {
  userId: string;
  role: string;
  player: PlayerCard | null;
  belt: { stepKey: string; stripes: number; label: string; level: number; verified: boolean; flagged: boolean; since: string } | null;
  monthsAtBelt: number | null;
  monthsSinceLastMark: number | null;
  next: { kind: 'mark' | 'belt'; stepKey: string; stripes: number; label: string; name: string } | null;
  minimumMonths: number | null;
  minimumMetAt: string | null;
  dueReason: string | null;
  /** Only for members who share their sessions with you as their coach. */
  matHoursAtBelt: number | null;
  canPromote: boolean;
}

export interface AcademyBelts {
  discipline: { key: string; name: string; rulesSource: string | null };
  disciplines: { key: string; name: string }[];
  members: AcademyBeltMember[];
  dueCount: number;
}

export const useBelts = () => useQuery<{ birthYear: number | null; items: BeltJourney[] }, Error>({ queryKey: ['belts'], queryFn: () => api('/belts') });

export const useAcademyBelts = (organisationId: string | undefined, discipline: string) =>
  useQuery<AcademyBelts, Error>({ queryKey: ['academy-belts', organisationId, discipline], queryFn: () => api(`/organisations/${organisationId}/belts`, { query: { discipline } }), enabled: !!organisationId });

/** Record your own belt, stripe or degree. */
export const useRecordBelt = () =>
  useApiMutation<{ disciplineKey: string; key: string; stripes: number; achievedAt: string; federation?: string; details?: string }, BeltWriteResponse>((body) => ({ path: '/milestones', method: 'POST', body: { ...body, kind: 'belt' } }));

/** A verified coach records a promotion for their athlete (verified at once). */
export const usePromoteAthlete = () =>
  useApiMutation<{ athleteId: string; disciplineKey: string; stepKey: string; stripes: number; achievedAt: string; federation?: string; details?: string }, { milestone: { id: string; label: string; verification: string }; issues: GradeIssue[] }>((body) => ({ path: '/coach/belt-promotions', method: 'POST', body }));
