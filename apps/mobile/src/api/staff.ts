import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import { useApiMutation } from './hooks';

/** Staff-only reads and writes. Every route here requires the ADMIN role. */

const get = <T>(key: readonly unknown[], path: string, query?: Record<string, string | undefined>, enabled = true) =>
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useQuery<T, Error>({ queryKey: key, queryFn: () => api<T>(path, { query }), enabled });

// ───────────────────────── Verification ─────────────────────────

interface Owner { user: { id: string; email: string } }
export interface StaffAssessment extends Owner { id: string; typeKey: string; rawValue: number; unit: string; score: number; measuredAt: string; source: string; status: string; note: string | null }
export interface StaffActivity extends Owner { id: string; typeKey: string; startedAt: string; durationSec: number; notes: string | null; validationIssues: { message?: string }[] | null }
export interface StaffMilestone extends Owner { id: string; disciplineKey: string; kind: string; label: string; achievedAt: string; verification: string }
export interface VerificationQueue { flaggedAssessments: StaffAssessment[]; flaggedActivities: StaffActivity[]; milestones: StaffMilestone[]; unverifiedAssessments: StaffAssessment[] }

export const useVerificationQueue = (email?: string) => get<VerificationQueue>(['staff-verification', email ?? ''], '/admin/verification', { email: email || undefined });

type Decision = 'accept' | 'reject';
export const useVerifyAssessment = () => useApiMutation<string>((id) => ({ path: `/admin/assessments/${id}/verify`, method: 'POST' }));
export const useReviewAssessment = () => useApiMutation<{ id: string; decision: Decision }>(({ id, decision }) => ({ path: `/admin/assessments/${id}/review`, method: 'POST', body: { decision } }));
export const useVerifyMilestone = () => useApiMutation<string>((id) => ({ path: `/admin/milestones/${id}/verify`, method: 'POST' }));
export const useRejectMilestone = () => useApiMutation<string>((id) => ({ path: `/admin/milestones/${id}/reject`, method: 'POST' }));
export const useReviewActivity = () => useApiMutation<{ id: string; decision: Decision }>(({ id, decision }) => ({ path: `/admin/activities/${id}/review`, method: 'POST', body: { decision } }));

// ───────────────────────── Content ─────────────────────────

export type ContentKind = 'quests' | 'lore' | 'heroes' | 'universes';
export type ContentRow = Record<string, unknown> & { key: string; active: boolean };

export const useStaffContent = (kind: ContentKind) => get<Record<string, ContentRow[]>>(['staff-content', kind], `/admin/${kind}`);
export const useSaveContent = (kind: ContentKind) => useApiMutation<{ key: string; body: Record<string, unknown> }>(({ key, body }) => ({ path: `/admin/${kind}/${key}`, method: 'PUT', body }));
export const useRetireContent = (kind: ContentKind) => useApiMutation<string>((key) => ({ path: `/admin/${kind}/${key}`, method: 'DELETE' }));

// ───────────────────────── Challenges and scheduler ─────────────────────────

export const useCreateCommunityChallenge = () => useApiMutation<Record<string, unknown>, { id: string; title: string; startsOn: string; endsOn: string }>((body) => ({ path: '/admin/challenges', method: 'POST', body }));

export interface SchedulerRun { trigger: string; athletes: number; refreshed: number; failed: number }
export const useRunScheduler = () => useApiMutation<void, SchedulerRun>(() => ({ path: '/admin/scheduler/run', method: 'POST' }));

// ── Creators (influencer codes) ──
export interface CreatorStats { signups: number; signupsLast30Days: number; verified: number; setUp: number; paidEver: number; deleted: number; activeLast30Days: number; payingNow: number; linkTaps: { ios: number; android: number; web: number }; weekly: { week: string; signups: number }[]; payable: { month: string; count: number }[]; payableOnHold: number }
export interface CreatorClub { id: string; name: string; ownerId: string; owner: { profile: { displayName: string } | null }; _count: { members: number } }
export interface Creator { id: string; code: string; name: string; active: boolean; createdAt: string; storeLink: string; stats: CreatorStats; club: CreatorClub | null }
export const useCreators = () => get<Creator[]>(['staff-creators'], '/admin/creators');
export const useCreateCreator = () => useApiMutation<{ code: string; name: string }, Omit<Creator, 'stats'> & { reportUrl: string }>((body) => ({ path: '/admin/creators', method: 'POST', body }));
export const useUpdateCreator = () => useApiMutation<{ id: string; active?: boolean; name?: string }>(({ id, ...body }) => ({ path: `/admin/creators/${id}`, method: 'PATCH', body }));
/** Give a creator their club, owned by the account with this email. */
export const useCreateCreatorClub = () =>
  useApiMutation<{ id: string; email: string; name?: string }, { id: string; name: string; ownerName: string | null }>(({ id, ...body }) => ({ path: `/admin/creators/${id}/club`, method: 'POST', body }));
export const useRotateCreatorLink = () => useApiMutation<string, { reportUrl: string }>((id) => ({ path: `/admin/creators/${id}/report-link`, method: 'POST' }));

// ── Subscriptions (Coach / Organisations) ──
export type PaidFeature = 'coach' | 'organisations';
export interface StaffSubscription { id: string; feature: PaidFeature; source: 'store' | 'comp'; reference: string | null; expiresAt: string | null; createdAt: string; updatedAt: string; active: boolean; user: { id: string; email: string; profile: { displayName: string } | null } }
interface FeatureTotals { total: number; store: number; comp: number }
export interface StaffSubscriptions { enforced: boolean; totals: Record<PaidFeature, FeatureTotals>; subscriptions: StaffSubscription[] }
export const useStaffSubscriptions = (status: 'active' | 'all') => get<StaffSubscriptions>(['staff-subscriptions', status], '/admin/subscriptions', { status });

// ── Staff inbox: counts, snooze, user reports ──
export type StaffKind = 'coach' | 'review' | 'milestone' | 'assessment' | 'activity' | 'report';
export interface StaffCounts { reviews: number; coach: number; verification: number; reports: number; snoozed: number }
export const useStaffCounts = (enabled = true) => get<StaffCounts>(['staff-counts'], '/staff/counts', undefined, enabled);

export type SnoozeDays = 1 | 3 | 7;
export const useSnooze = () => useApiMutation<{ kind: StaffKind; itemId: string; days: SnoozeDays }>((body) => ({ path: '/staff/snooze', method: 'POST', body }));
export const useUnsnooze = () => useApiMutation<{ kind: StaffKind; itemId: string }>(({ kind, itemId }) => ({ path: `/staff/snooze/${kind}/${itemId}`, method: 'DELETE' }));
export interface SnoozedItem { kind: StaffKind; itemId: string; title: string; detail: string; open: boolean; until: string }
export const useSnoozed = () => get<SnoozedItem[]>(['staff-snoozed'], '/staff/snoozed');

interface ReportParty { email: string; player: { name: string } | null }
export interface StaffReport { id: string; reporterId: string; reportedId: string; category: string; details: string | null; status: 'open' | 'triaged' | 'resolved' | 'dismissed'; createdAt: string; resolvedAt: string | null; resolutionNote: string | null; reporter: ReportParty; reported: ReportParty; reportsAgainst: number; activityId: string | null; photoId: string | null; contentRemovedAt: string | null; photoExists: boolean }
export const useStaffReports = (status: 'open' | 'all', enabled = true) => get<StaffReport[]>(['staff-reports', status], '/staff/reports', { status }, enabled);
/** Take down the photo a report is about; resolves every open report on it. */
export const useRemoveReportedPhoto = () => useApiMutation<{ id: string; note?: string }>(({ id, ...body }) => ({ path: `/staff/reports/${id}/remove-photo`, method: 'POST', body }));
export const useReportDecision = () => useApiMutation<{ id: string; status: 'resolved' | 'dismissed'; note?: string }>(({ id, ...body }) => ({ path: `/staff/reports/${id}/decision`, method: 'POST', body }));

export const useRejectCoach = () => useApiMutation<{ id: string; note?: string }>(({ id, note }) => ({ path: `/coach/attestations/${id}/reject`, method: 'POST', body: { note } }));

// ───────────────────────── Global switches and organisations ─────────────────────────

export interface FeatureSwitchRow { key: string; enabled: boolean; message: string | null; defaultMessage: string; updatedAt: string | null }
export const useFeatureSwitches = () => get<{ features: FeatureSwitchRow[] }>(['staff-features'], '/admin/features');
export const useSetFeatureSwitch = () => useApiMutation<{ key: string; enabled: boolean }>(({ key, enabled }) => ({ path: `/admin/features/${key}`, method: 'PUT', body: { enabled } }));

export interface StaffOrganisation { id: string; name: string; kind: string; createdAt: string; creatorClub: boolean; ownerEmail: string; members: number; challenges: number }
export const useStaffOrganisations = (q?: string) => get<StaffOrganisation[]>(['staff-organisations', q ?? ''], '/staff/organisations', { q: q || undefined });
export const useStaffDeleteOrganisation = () => useApiMutation<string>((id) => ({ path: `/staff/organisations/${id}`, method: 'DELETE' }));
