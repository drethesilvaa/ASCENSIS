/**
 * Safety (block, mute, report), result reviews, coaching, organisations and
 * the progress logs. Kept apart from hooks.ts so each area reads on its own.
 */
import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import { useApiMutation } from './hooks';
import type { PlayerCard } from './types';

const get = <T>(key: readonly unknown[], path: string, query?: Record<string, string | number | boolean | undefined>, enabled = true) =>
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useQuery<T, Error>({ queryKey: key, queryFn: () => api<T>(path, { query }), enabled });

// ───────────────────────── Safety ─────────────────────────

export interface SafetyEntry { userId: string; since: string; player: PlayerCard | null }
export interface SafetyLists { blocked: SafetyEntry[]; muted: SafetyEntry[] }
export type ReportCategory = 'harassment' | 'spam' | 'unsafe' | 'impersonation' | 'other';

export const REPORT_CATEGORIES: { value: ReportCategory; label: string; detail: string }[] = [
  { value: 'harassment', label: 'Harassment or bullying', detail: 'Insults, threats or repeated unwanted contact.' },
  { value: 'spam', label: 'Spam', detail: 'Ads, scams or repeated junk.' },
  { value: 'unsafe', label: 'Unsafe or inappropriate', detail: 'Nudity, violence, self-harm or dangerous advice.' },
  { value: 'impersonation', label: 'Pretending to be someone', detail: 'Using another person’s name or photos.' },
  { value: 'other', label: 'Something else', detail: 'Tell us what happened below.' },
];

export const useSafety = () => get<SafetyLists>(['safety'], '/safety');
export const useBlock = () => useApiMutation<string>((userId) => ({ path: '/safety/block', method: 'POST', body: { userId } }));
export const useUnblock = () => useApiMutation<string>((userId) => ({ path: `/safety/block/${userId}`, method: 'DELETE' }));
export const useMute = () => useApiMutation<string>((userId) => ({ path: '/safety/mute', method: 'POST', body: { userId } }));
export const useUnmute = () => useApiMutation<string>((userId) => ({ path: `/safety/mute/${userId}`, method: 'DELETE' }));
export const useReport = () => useApiMutation<{ userId: string; category: ReportCategory; details?: string }>((body) => ({ path: '/safety/report', method: 'POST', body }));

// ───────────────────────── Result reviews ─────────────────────────

export type ProofKind = 'video' | 'race_link' | 'document' | 'other';
export const PROOF_KINDS: { value: ProofKind; label: string }[] = [
  { value: 'race_link', label: 'Race result link' },
  { value: 'video', label: 'Video' },
  { value: 'document', label: 'Document' },
  { value: 'other', label: 'Other link' },
];

export interface ReviewProof { id: string; kind: string; uri: string; note: string | null; createdAt: string }
export interface MyReview {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  reason: string;
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
  activityId: string | null;
  assessmentId: string | null;
  proofs: ReviewProof[];
  activity: { id: string; typeKey: string; startedAt: string; status: string } | null;
  assessment: { id: string; typeKey: string; rawValue: number; unit: string; measuredAt: string; status: string } | null;
}

export const useMyReviews = () => get<MyReview[]>(['my-reviews'], '/me/reviews');
export const useRequestReview = () =>
  useApiMutation<{ activityId?: string; assessmentId?: string; reason: string }, { review: MyReview; next: string }>((body) => ({ path: '/me/reviews', method: 'POST', body }));
export const useAddProof = () =>
  useApiMutation<{ reviewId: string; kind: ProofKind; uri: string; note?: string }, ReviewProof>(({ reviewId, ...body }) => ({ path: `/me/reviews/${reviewId}/proof`, method: 'POST', body }));

// ───────────────────────── Coaching ─────────────────────────

export interface CoachRelationship {
  id: string;
  coachId: string;
  athleteId: string;
  disciplineKey: string;
  note: string | null;
  status: 'pending' | 'accepted' | 'verified' | 'declined' | 'rejected' | string;
  /** Staff's note when they could not verify the relationship. */
  decisionNote?: string | null;
  expiresAt: string | null;
  createdAt: string;
  role: 'coach' | 'athlete';
  coach: PlayerCard | null;
  athlete: PlayerCard | null;
  /** The athlete lets this coach read their sessions. */
  sessionAccess: boolean;
  expired: boolean;
}
export interface CoachClientActivity {
  id: string; typeKey: string; category: string; startedAt: string; durationSec: number; localDate: string;
  source: string; metrics: Record<string, unknown> | null; status: string; notes: string | null;
}

export const useCoaching = () => get<CoachRelationship[]>(['coaching'], '/coach/attestations');
export const useCoachClientActivities = (clientId: string | undefined) =>
  get<{ clientId: string; items: CoachClientActivity[] }>(['coach-client', clientId], `/coach/clients/${clientId}/activities`, undefined, !!clientId);
export const useInviteAthlete = () =>
  useApiMutation<{ athleteId: string; disciplineKey: string; note?: string }, { emailed: boolean; inviteUrl: string; next: string }>((body) => ({ path: '/coach/attestations/invite', method: 'POST', body }));
export const useRespondToCoach = () =>
  useApiMutation<{ id: string; decision: 'accept' | 'decline' }>(({ id, decision }) => ({ path: `/coach/attestations/${id}/respond`, method: 'POST', body: { decision } }));
export const useAcceptCoachLink = () => useApiMutation<string>((token) => ({ path: '/coach/attestations/accept', method: 'POST', body: { token } }));
export const useGrantCoachAccess = () => useApiMutation<string>((coachId) => ({ path: '/coach/consent', method: 'POST', body: { coachId } }));
export const useRevokeCoachAccess = () => useApiMutation<string>((coachId) => ({ path: `/coach/consent/${coachId}/revoke`, method: 'POST' }));
export const useSubmitCompetitionResult = () =>
  useApiMutation<{ athleteId: string; disciplineKey: string; key: string; label: string; achievedAt: string; eventName: string; placing?: number; federation?: string; details?: string }, { next: string }>((body) => ({ path: '/coach/competition-results', method: 'POST', body }));

/** Staff only. */
export const useCoachVerificationQueue = (enabled: boolean) =>
  get<(Pick<CoachRelationship, 'id' | 'coachId' | 'athleteId' | 'disciplineKey' | 'note' | 'createdAt' | 'coach' | 'athlete'>)[]>(['coach-verification'], '/coach/attestations/review', undefined, enabled);
export const useVerifyCoach = () => useApiMutation<string>((id) => ({ path: `/coach/attestations/${id}/attest`, method: 'POST' }));

// ───────────────────────── Organisations ─────────────────────────

export interface MyOrganisation {
  organisationId: string;
  role: string;
  joinedAt: string;
  organisation: { id: string; name: string; kind: string; ownerId: string; _count: { members: number; challenges: number } };
}
export interface OrganisationObjective { kind: string; target: number; [key: string]: unknown }
export interface OrganisationDetail {
  organisation: { id: string; name: string; kind: string; createdAt: string };
  /** Set on a creator club, which fans join with the creator's code. */
  creator: { code: string; name: string; active: boolean } | null;
  /** You signed up with the creator's code. */
  foundingMember: boolean;
  /** Creator-club members see the organisers only, not each other. */
  membersHidden: boolean;
  myRole: string;
  isOwner: boolean;
  canManage: boolean;
  members: { userId: string; role: string; joinedAt: string; isOwner: boolean; founding: boolean; player: PlayerCard | null }[];
  templates: { id: string; title: string; description: string; objective: OrganisationObjective; rewardXp: number; createdAt: string }[];
  challenges: { id: string; title: string; startsOn: string; endsOn: string; participants: number }[];
  invitations: { id: string; userId: string; role: string; createdAt: string; player: PlayerCard | null }[];
  /** Creator clubs: guilds linked to the club, best score this week first. Older API builds omit it. */
  guilds?: { id: string; name: string; tag: string; emblem: { sigil: string; color: string }; photoUrl?: string | null; frame: string; level: number; members: number; isOpen: boolean; weekScore: number }[];
}
export interface OrganisationTotals { members: number; challenges: number; participants: number; totalProgress: number }

export const useMyOrganisations = () => get<MyOrganisation[]>(['organisations'], '/organisations/mine');
export const useOrganisation = (id: string | undefined) => get<OrganisationDetail>(['organisation', id], `/organisations/${id}`, undefined, !!id);
export const useOrganisationTotals = (id: string | undefined) => get<OrganisationTotals>(['organisation-totals', id], `/organisations/${id}/totals`, undefined, !!id);
export const useCreateOrganisation = () =>
  useApiMutation<{ name: string; kind: string }, { organisation: { id: string } }>((body) => ({ path: '/organisations', method: 'POST', body }));
/** Join a creator's club with their code. */
export const useJoinCreatorClub = () =>
  useApiMutation<{ code: string }, { organisationId: string; organisation: { id: string; name: string } }>((body) => ({ path: '/organisations/join', method: 'POST', body }));
export const useInviteMember = (id: string) =>
  useApiMutation<{ userId: string; role: 'member' | 'organiser' }>((body) => ({ path: `/organisations/${id}/members`, method: 'POST', body }));
export const useRemoveMember = (id: string) => useApiMutation<string>((userId) => ({ path: `/organisations/${id}/members/${userId}`, method: 'DELETE' }));
export const useCreateTemplate = (id: string) =>
  useApiMutation<{ title: string; description: string; objective: OrganisationObjective; rewardXp: number }>((body) => ({ path: `/organisations/${id}/templates`, method: 'POST', body }));
export const useRetireTemplate = (id: string) => useApiMutation<string>((templateId) => ({ path: `/organisations/${id}/templates/${templateId}`, method: 'DELETE' }));
export const useLaunchTemplate = (id: string) =>
  useApiMutation<{ templateId: string; startsOn: string; durationDays: number }, { id: string }>(({ templateId, ...body }) => ({ path: `/organisations/${id}/templates/${templateId}/launch`, method: 'POST', body }));

// ───────────────────────── Progress logs ─────────────────────────

export interface XpEntry { id: string; amount: number; sourceType: string; sourceId: string; localDate: string; reason: string; createdAt: string }
export interface ProgressionEventRow { id: string; type: string; payload: Record<string, unknown>; createdAt: string; seenAt: string | null }

export const useXpLog = (days: number) => get<{ entries: XpEntry[]; days: { date: string; total: number }[] }>(['xp-log', days], '/progression/xp', { days });
export const useProgressionEvents = () => get<{ events: ProgressionEventRow[] }>(['progression-events'], '/progression/events', { limit: 100 });
