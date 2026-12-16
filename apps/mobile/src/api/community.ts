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
export const useReport = () => useApiMutation<{ userId: string; category: ReportCategory; details?: string; activityId?: string; photoId?: string }>((body) => ({ path: '/safety/report', method: 'POST', body }));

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
export interface CoachClientSummary {
  clientId: string;
  athleteName: string;
  id: string;
  character: { name: string; level: number; rankKey: string; overallPower: number } | null;
  coach: { coachId: string; disciplineKey: string; disciplineKeys: string[]; relationshipCreatedAt: string };
  profile: { status: 'active' | 'paused' | 'ended'; goals: string; tags: string[]; startedOn: string | null };
  sessionAccess: boolean;
  needsAttention: string[];
}
export interface CoachClientProfile {
  athlete: { id: string; profile: { displayName: string } | null; character: { name: string; level: number; rankKey: string; overallPower: number } | null };
  relationship: { disciplineKey: string; disciplineKeys: string[]; createdAt: string };
  profile: { coachId: string; athleteId: string; status: 'active' | 'paused' | 'ended'; goals: string; privateNotes: string; tags: string[]; startedOn: string | null };
  sessionAccess: boolean;
  workouts: { id: string; name: string; dueOn: string | null; status: string; completedAt: string | null }[];
  needsAttention: string[];
}
export interface CoachCheckIn { id: string; athleteId: string; weekStart: string; energy: number; sleep: number; soreness: number; stress: number; adherence: number | null; bodyweightKg: number | null; win: string | null; struggle: string | null; note: string | null; createdAt: string; updatedAt: string; comments?: { id: string; body: string; createdAt: string; draftedBy: string }[] }
export const useCoachClients = (enabled = true) => get<CoachClientSummary[]>(['coach-clients'], '/coach/clients', undefined, enabled);
export const useCoachClientProfile = (clientId: string | undefined) => get<CoachClientProfile>(['coach-client-profile', clientId], `/coach/clients/${clientId}/profile`, undefined, !!clientId);
export const useUpdateCoachClientProfile = (clientId: string) => useApiMutation<Partial<CoachClientProfile['profile']>, CoachClientProfile['profile']>((body) => ({ path: `/coach/clients/${clientId}/profile`, method: 'PATCH', body }));
export const useMyCheckIns = () => get<{ hasCoach: boolean; currentWeek: string; current: CoachCheckIn | null; items: CoachCheckIn[] }>(['my-check-ins'], '/coach/me/check-ins');
export const useCoachCheckIns = (clientId: string | undefined) => get<{ items: CoachCheckIn[] }>(['coach-check-ins', clientId], `/coach/clients/${clientId}/check-ins`, undefined, !!clientId);
export const useSaveCheckIn = (weekStart: string) => useApiMutation<Omit<CoachCheckIn, 'id' | 'athleteId' | 'weekStart' | 'createdAt' | 'updatedAt' | 'comments'>, CoachCheckIn>((body) => ({ path: `/coach/me/check-ins/${weekStart}`, method: 'PUT', body }));
export const useCommentOnCheckIn = () => useApiMutation<{ id: string; body: string }, CoachCheckIn['comments']>((body) => ({ path: `/coach/check-ins/${body.id}/comments`, method: 'POST', body: { body: body.body } }));
export interface CoachMeal { id: string; planId: string; dayType: 'training' | 'rest' | 'any'; order: number; name: string; description: string; time: string | null; alternatives: string[] }
export interface CoachMealPlan { id: string; coachId: string; athleteId: string; name: string; note: string | null; targets: { training?: Record<string, number>; rest?: Record<string, number> }; active: boolean; meals: CoachMeal[]; coach?: { id: string; profile: { displayName: string } | null } }
export const useMyMealPlans = () => get<CoachMealPlan[]>(['my-meal-plans'], '/coach/me/meal-plan');
export const useCoachMealPlans = (athleteId?: string) => get<CoachMealPlan[]>(['coach-meal-plans', athleteId], '/coach/meal-plans', athleteId ? { athleteId } : undefined);
export const useSendMealPlan = () => useApiMutation<{ athleteIds: string[]; plan: { name: string; note?: string | null; targets: CoachMealPlan['targets']; meals: Omit<CoachMeal, 'id' | 'planId'>[] } }, { sent: number }>((body) => ({ path: '/coach/meal-plans', method: 'POST', body }));
export interface ProgressPhoto { id: string; athleteId: string; takenOn: string; label: string | null; mimeType: string; byteSize: number; createdAt: string; imageData: string | null; shares?: string[] }
export const useMyProgressPhotos = () => get<ProgressPhoto[]>(['my-progress-photos'], '/me/progress-photos');
export const useCoachProgressPhotos = (clientId: string | undefined) => get<ProgressPhoto[]>(['coach-progress-photos', clientId], `/coach/clients/${clientId}/progress-photos`, undefined, !!clientId);
export const useUploadProgressPhoto = () => useApiMutation<{ takenOn: string; label?: string | null; mimeType: 'image/jpeg'; data: string }, ProgressPhoto>((body) => ({ path: '/me/progress-photos', method: 'POST', body }));
export const useShareProgressPhoto = () => useApiMutation<{ photoId: string; coachId: string }, unknown>(({ photoId, coachId }) => ({ path: `/me/progress-photos/${photoId}/share/${coachId}`, method: 'POST' }));
export const useUnshareProgressPhoto = () => useApiMutation<{ photoId: string; coachId: string }, unknown>(({ photoId, coachId }) => ({ path: `/me/progress-photos/${photoId}/share/${coachId}`, method: 'DELETE' }));
export const useDeleteProgressPhoto = () => useApiMutation<string, unknown>((id) => ({ path: `/me/progress-photos/${id}`, method: 'DELETE' }));
export const useCoachClientActivities = (clientId: string | undefined, enabled = true) =>
  get<{ clientId: string; items: CoachClientActivity[] }>(['coach-client', clientId], `/coach/clients/${clientId}/activities`, undefined, !!clientId && enabled);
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
  /** Set on a creator club, which fans join with the creator's code. `clubUrl` is its share link (older API builds omit it). */
  creator: { code: string; name: string; active: boolean; clubUrl?: string } | null;
  /** The club's face: bio, social handles, brand colour and photo. Older API builds omit it. */
  profile?: ClubProfile;
  memberCount?: number;
  /** You chose to appear on the club leaderboard. */
  shownOnLeaderboard?: boolean;
  pinnedPost?: ClubPost | null;
  /** You signed up with the creator's code. */
  foundingMember: boolean;
  /** Creator-club members see the organisers only, not each other. */
  membersHidden: boolean;
  myRole: string;
  isOwner: boolean;
  canManage: boolean;
  members: { userId: string; role: string; joinedAt: string; isOwner: boolean; founding: boolean; player: PlayerCard | null }[];
  templates: { id: string; title: string; description: string; objective: OrganisationObjective; rewardXp: number; prize?: string; createdAt: string }[];
  challenges: OrganisationChallenge[];
  invitations: { id: string; userId: string; role: string; createdAt: string; player: PlayerCard | null }[];
  /** Creator clubs: guilds linked to the club, best score this week first. Older API builds omit it. */
  guilds?: { id: string; name: string; tag: string; emblem: { sigil: string; color: string }; photoUrl?: string | null; frame: string; level: number; members: number; isOpen: boolean; weekScore: number }[];
}
export interface OrganisationChallenge {
  id: string;
  title: string;
  startsOn: string;
  endsOn: string;
  participants: number;
  /** Newer API builds: */
  description?: string;
  objective?: OrganisationObjective;
  rewardXp?: number;
  prize?: string;
  target?: number;
  state?: 'upcoming' | 'running' | 'ended';
  myStatus?: 'joined' | 'completed' | 'invited' | null;
  myProgress?: number;
}
export interface ClubLinks { instagram?: string; tiktok?: string; youtube?: string; website?: string }
export interface ClubProfile { bio: string; links: ClubLinks; accentColor: string | null; photoUrl: string | null }
export interface ClubPost { id: string; body: string; pinned: boolean; createdAt: string; author: PlayerCard | null; reactions: number; reacted: boolean }
export interface ClubLeaderboard {
  week: { start: string; end: string };
  shown: boolean;
  /** How many members are on the table this week. */
  ranked: number;
  entries: { position: number; xp: number; isMe: boolean; player: PlayerCard }[];
  /** Where you are, or would be if you turned it on (null with no XP yet this week). */
  me: { position: number | null; xp: number; shown: boolean; player: PlayerCard | null };
}
export interface ClubInsights {
  members: number;
  newThisWeek: number;
  activeThisWeek: number;
  activeRate: number;
  sessionsLast30Days: number;
  leaderboardOptIns: number;
  growth: { weekStart: string; joined: number; members: number }[];
  challenges: { id: string; title: string; startsOn: string; endsOn: string; participants: number; completed: number; completionRate: number }[];
  bestChallenge: ClubInsights['challenges'][number] | null;
  averageReactions: number | null;
}
/** What anyone sees of a creator club before joining (from its code). */
export interface ClubPreview { valid: boolean; code: string; name: string | null; club: { id?: string; name: string; bio?: string; photoUrl?: string | null; accentColor?: string | null; members?: number } | null }

export interface OrganisationTotals { members: number; challenges: number; participants: number; totalProgress: number }

export const useMyOrganisations = () => get<MyOrganisation[]>(['organisations'], '/organisations/mine');
export const useOrganisation = (id: string | undefined) => get<OrganisationDetail>(['organisation', id], `/organisations/${id}`, undefined, !!id);
export const useOrganisationTotals = (id: string | undefined) => get<OrganisationTotals>(['organisation-totals', id], `/organisations/${id}/totals`, undefined, !!id);
export const useCreateOrganisation = () =>
  useApiMutation<{ name: string; kind: string }, { organisation: { id: string } }>((body) => ({ path: '/organisations', method: 'POST', body }));
/** Join a creator's club with their code; `showOnLeaderboard` is the member's own choice. */
export const useJoinCreatorClub = () =>
  useApiMutation<{ code: string; showOnLeaderboard?: boolean }, { organisationId: string; organisation: { id: string; name: string } }>((body) => ({ path: '/organisations/join', method: 'POST', body }));
export const useClubPreview = (code: string | undefined) =>
  useQuery<ClubPreview, Error>({ queryKey: ['club-preview', code], queryFn: () => api<ClubPreview>(`/creators/codes/${encodeURIComponent(code ?? '')}`, { anonymous: true }), enabled: !!code && /^[A-Z0-9]{3,20}$/.test(code) });
export const useClubLeaderboard = (id: string | undefined) => get<ClubLeaderboard>(['club-leaderboard', id], `/organisations/${id}/leaderboard`, undefined, !!id);
export interface WodBoard {
  shown: boolean;
  boards: { key: string; category?: 'female' | 'male' | 'unspecified'; label: string; unit: string; better: string; entries: { position: number; value: number; isMe: boolean; player: { name: string } }[] }[];
}
export const useWodBoard = (id: string | undefined) => get<WodBoard>(['wod-board', id], `/organisations/${id}/wod-board`, undefined, !!id);
export const useSetWodBoard = (id: string) => useApiMutation<boolean, { shown: boolean }>((show) => ({ path: `/organisations/${id}/wod-board`, method: 'PUT', body: { show } }));
export const useSetClubLeaderboard = (id: string) => useApiMutation<boolean, { shown: boolean }>((show) => ({ path: `/organisations/${id}/leaderboard`, method: 'PUT', body: { show } }));
export const useClubPosts = (id: string | undefined) => get<{ posts: ClubPost[]; canPost: boolean; next: string | null }>(['club-posts', id], `/organisations/${id}/posts`, undefined, !!id);
export const useCreateClubPost = (id: string) => useApiMutation<{ body: string; pinned: boolean; notify: boolean }, ClubPost>((body) => ({ path: `/organisations/${id}/posts`, method: 'POST', body }));
export const usePinClubPost = (id: string) => useApiMutation<{ postId: string; pinned: boolean }>(({ postId, pinned }) => ({ path: `/organisations/${id}/posts/${postId}`, method: 'PATCH', body: { pinned } }));
export const useDeleteClubPost = (id: string) => useApiMutation<string>((postId) => ({ path: `/organisations/${id}/posts/${postId}`, method: 'DELETE' }));
export const useReactToClubPost = (id: string) =>
  useApiMutation<{ postId: string; on: boolean }, { reacted: boolean; reactions: number }>(({ postId, on }) => ({ path: `/organisations/${id}/posts/${postId}/reaction`, method: on ? 'PUT' : 'DELETE' }));
export const useClubInsights = (id: string | undefined, enabled: boolean) => get<ClubInsights>(['club-insights', id], `/organisations/${id}/insights`, undefined, !!id && enabled);
export const useUpdateClubProfile = (id: string) =>
  useApiMutation<{ bio?: string; links?: ClubLinks; accentColor?: string | null }, ClubProfile>((body) => ({ path: `/organisations/${id}/profile`, method: 'PATCH', body }));
export const useUploadClubPhoto = (id: string) => useApiMutation<string, { photoUrl: string }>((data) => ({ path: `/organisations/${id}/photo`, method: 'PUT', body: { mimeType: 'image/jpeg', data } }));
export const useRemoveClubPhoto = (id: string) => useApiMutation<void>(() => ({ path: `/organisations/${id}/photo`, method: 'DELETE' }));
export const useInviteMember = (id: string) =>
  useApiMutation<{ userId: string; role: 'member' | 'organiser' }>((body) => ({ path: `/organisations/${id}/members`, method: 'POST', body }));
export const useRemoveMember = (id: string) => useApiMutation<string>((userId) => ({ path: `/organisations/${id}/members/${userId}`, method: 'DELETE' }));
export const useDeleteOrganisation = (id: string) => useApiMutation<void>(() => ({ path: `/organisations/${id}`, method: 'DELETE' }));
export const useCreateTemplate = (id: string) =>
  useApiMutation<{ title: string; description: string; objective: OrganisationObjective; rewardXp: number; prize?: string }>((body) => ({ path: `/organisations/${id}/templates`, method: 'POST', body }));
export const useRetireTemplate = (id: string) => useApiMutation<string>((templateId) => ({ path: `/organisations/${id}/templates/${templateId}`, method: 'DELETE' }));
export const useLaunchTemplate = (id: string) =>
  useApiMutation<{ templateId: string; startsOn: string; durationDays: number }, { id: string }>(({ templateId, ...body }) => ({ path: `/organisations/${id}/templates/${templateId}/launch`, method: 'POST', body }));

// ───────────────────────── Progress logs ─────────────────────────

export interface XpEntry { id: string; amount: number; sourceType: string; sourceId: string; localDate: string; reason: string; createdAt: string }
export interface ProgressionEventRow { id: string; type: string; payload: Record<string, unknown>; createdAt: string; seenAt: string | null }

export const useXpLog = (days: number) => get<{ entries: XpEntry[]; days: { date: string; total: number }[] }>(['xp-log', days], '/progression/xp', { days });
export const useProgressionEvents = () => get<{ events: ProgressionEventRow[] }>(['progression-events'], '/progression/events', { limit: 100 });
