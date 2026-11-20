import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { trackWrite } from '@/services/monitoring';
import { api, type RequestOptions } from './client';
import type {
  Achievement,
  ActivityDetail,
  ActivityPhoto,
  ActivityWriteResponse,
  Activity,
  AttributeDetail,
  CalculationRun,
  ChallengeBoard,
  ChallengeDetail,
  GameEvent,
  GameSolveResponse,
  GamesOverview,
  GuildDetail,
  GuildSummary,
  MyGuild,
  HealthStatus,
  ImportJob,
  Hero,
  Leaderboard,
  LoreEntry,
  Me,
  Milestone,
  NotificationItem,
  OrganisationInvitation,
  Overview,
  PlayerCard,
  PublicJourneySummary,
  PowerDetail,
  Progress,
  QuestBoard,
  RivalryBoard,
  RivalryView,
  Universe,
  Assessment,
  ReviewQueueItem,
} from './types';
import type { AssessmentTypeDef } from '@ascensis/engine';
import { useCelebrations } from '@/stores/celebrations';

type Opts<T> = Omit<UseQueryOptions<T, Error>, 'queryKey' | 'queryFn'>;
const get = <T>(key: readonly unknown[], path: string, query?: RequestOptions['query'], opts?: Opts<T>) =>
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useQuery<T, Error>({ queryKey: key, queryFn: () => api<T>(path, { query }), ...opts });

// ───────────────────────── queries ─────────────────────────

export const useMe = () => get<Me>(['me'], '/me');
export const useOverview = (opts?: Opts<Overview>) => get<Overview>(['overview'], '/progression', undefined, opts);
export const useAttribute = (key: string) => get<AttributeDetail>(['attribute', key], `/progression/attributes/${encodeURIComponent(key)}`);
export const usePower = () => get<PowerDetail>(['power'], '/progression/power');
export const useHistory = () => get<{ runs: CalculationRun[] }>(['history'], '/progression/history', { limit: 40 });
export const useRecords = () => get<{ bests: { id: string; key: string; label: string; value: number; unit: string; achievedAt: string }[]; recent: { id: string; label: string; value: number; unit: string; achievedAt: string }[] }>(['records'], '/progression/records');
export const useDaily = (days = 7) => get<{ days: { date: string; sessions: number; trainingMinutes: number; logs: number; xp: number }[] }>(['daily', days], '/activities/daily', { days });
export const useActivities = (filter: { category?: string; typeKey?: string } = {}) =>
  get<{ items: Activity[]; nextCursor: string | null }>(['activities', filter], '/activities', { ...filter, limit: 60 });
export const useActivity = (id: string | undefined) => get<ActivityDetail>(['activity', id], `/activities/${id}`, undefined, { enabled: !!id });
export const useMyEventPhotos = () => get<ActivityPhoto[]>(['my-event-photos'], '/me/event-photos');
export const useActivityPhoto = (photoId: string | undefined) => get<{ photoId: string; mimeType: string; data: string }>(['activity-photo', photoId], `/activities/photos/${photoId}`, undefined, { enabled: !!photoId, staleTime: Infinity });
export const useQuests = () => get<QuestBoard>(['quests'], '/quests');
export const useAchievements = () => get<{ unlocked: number; total: number; items: Achievement[] }>(['achievements'], '/achievements');
export const useAssessmentCatalog = () => get<{ types: (AssessmentTypeDef & { latest: Assessment | null })[] }>(['assessment-catalog'], '/assessments/catalog');
export const useMilestones = () => get<{ items: Milestone[] }>(['milestones'], '/milestones');
export const useCharacterHistory = () =>
  get<{ createdAt: string; evolutions: { id: string; from: string; to: string; reattunement: boolean; createdAt: string }[]; ranks: { id: string; name: string; tier: number; achievedAt: string; revokedAt: string | null }[]; classes: { id: string; name: string; selectedAt: string; endedAt: string | null }[] }>(['character-history'], '/character/history');
export const useTitles = () => get<{ current: string | null; titles: { title: string; source: string }[] }>(['titles'], '/character/titles');
export const useGuilds = (q?: string) => get<{ guilds: GuildSummary[] }>(['guilds', q ?? ''], '/guilds', { q });
export const useMyGuilds = () => get<{ guilds: MyGuild[]; limit: number }>(['guild', 'mine'], '/guilds/mine');
export const useGuild = (id: string | undefined) => get<GuildDetail>(['guild', id], `/guilds/${id}`, undefined, { enabled: !!id });
export const useFriends = () =>
  get<{ friends: { id: string; player: PlayerCard }[]; incoming: { id: string; player: PlayerCard }[]; outgoing: { id: string; player: PlayerCard }[] }>(['friends'], '/friends');
export const usePlayerSearch = (q: string) => get<{ players: PlayerCard[] }>(['players', q], '/players/search', { q }, { enabled: q.trim().length >= 2 });
export const usePlayer = (id: string | undefined) =>
  get<{ player: PlayerCard; isMe: boolean; friendship: { id: string; status: string; outgoing: boolean } | null; headToHead: { won: number; lost: number; drawn: number }; publicSummary: PublicJourneySummary | null }>(['player', id], `/players/${id}`, undefined, { enabled: !!id });
export const useRivalries = () => get<RivalryBoard>(['rivalries'], '/rivalries');
export const useRivalry = (id: string | undefined) => get<RivalryView>(['rivalry', id], `/rivalries/${id}`, undefined, { enabled: !!id });
export const useChallenges = () => get<ChallengeBoard>(['challenges'], '/challenges');
export const useChallenge = (id: string | undefined) => get<ChallengeDetail>(['challenge', id], `/challenges/${id}`, undefined, { enabled: !!id });
export const useLeaderboard = (params: { metric: string; universe?: string; discipline?: string; scope: string; bracket?: string; ageBracket?: string; guildId?: string }) =>
  get<Leaderboard>(['leaderboard', params], '/leaderboards', params);
export const useUniverses = () => get<{ universes: Universe[] }>(['universes'], '/universes');
export const useHeroes = () => get<{ heroes: Hero[]; closest: string | null; notice: string }>(['heroes'], '/heroes');
export const useGames = () => get<GamesOverview>(['games'], '/games');
export const useLore = () => get<{ entries: LoreEntry[] }>(['lore'], '/lore');
export const useNotifications = () => get<{ items: NotificationItem[]; unread: number }>(['notifications'], '/notifications');
export const useOrganisationInvitations = () => get<OrganisationInvitation[]>(['organisation-invitations'], '/organisations/invitations');
export const useNotificationPrefs = () => get<{ preferences: { category: string; inApp: boolean; push: boolean }[] }>(['notification-prefs'], '/notifications/preferences');
export const useHealthStatus = () => get<HealthStatus>(['health'], '/integrations/health');
export const useImportJobs = () => get<ImportJob[]>(['imports'], '/imports');
export const useReviewQueue = () => get<ReviewQueueItem[]>(['staff-reviews'], '/staff/reviews');
export const useReviewDecision = () => useApiMutation<{ id: string; status: 'approved' | 'rejected'; note?: string }, ReviewQueueItem>((input) => ({ path: `/staff/reviews/${input.id}/decision`, method: 'POST', body: { status: input.status, note: input.note } }));

// ───────────────────────── mutations ─────────────────────────

/**
 * A write to the API. On success every cached read is invalidated (one write
 * can move XP, quests, power, leaderboards…), and any progression events in
 * the response are queued for celebration.
 */
export function useApiMutation<TInput = void, TOutput = unknown>(build: (input: TInput) => { path: string } & RequestOptions) {
  const client = useQueryClient();
  const celebrate = useCelebrations((s) => s.enqueue);
  return useMutation<TOutput, Error, TInput>({
    mutationFn: (input) => {
      const { path, ...options } = build(input);
      return api<TOutput>(path, options).then((result) => {
        trackWrite(options.method, path, options.body);
        return result;
      });
    },
    onSuccess: (data) => {
      void client.invalidateQueries();
      const events = (data as { progress?: Progress; events?: GameEvent[] } | null)?.progress?.events ?? (data as { events?: GameEvent[] } | null)?.events;
      if (Array.isArray(events)) celebrate(events);
    },
  });
}

export const useLogActivity = () => useApiMutation<Record<string, unknown>, ActivityWriteResponse>((body) => ({ path: '/activities', method: 'POST', body }));
export const useUpdateActivity = (id: string) => useApiMutation<Record<string, unknown>, ActivityWriteResponse>((body) => ({ path: `/activities/${id}`, method: 'PATCH', body }));
export const useDeleteActivity = () => useApiMutation<string, { progress: Progress }>((id) => ({ path: `/activities/${id}`, method: 'DELETE' }));
export const useUploadPhoto = () => useApiMutation<string, { photoUrl: string }>((data) => ({ path: '/me/photo', method: 'PUT', body: { mimeType: 'image/jpeg', data } }));
export const useSetFeaturedBadge = () => useApiMutation<'profile' | 'class'>((featuredBadge) => ({ path: '/character', method: 'PATCH', body: { featuredBadge } }));
export const useRemovePhoto = () => useApiMutation<void>(() => ({ path: '/me/photo', method: 'DELETE' }));
export const useUploadActivityPhoto = () => useApiMutation<{ id: string; data: string; caption?: string }, { photo: ActivityPhoto }>((input) => ({ path: `/activities/${input.id}/photos`, method: 'POST', body: { mimeType: 'image/jpeg', data: input.data, caption: input.caption } }));
export const useReplaceActivityPhoto = () => useApiMutation<{ id: string; data: string }, { photo: ActivityPhoto }>((input) => ({ path: `/activities/${input.id}/photo`, method: 'PUT', body: { mimeType: 'image/jpeg', data: input.data } }));
export const useRemoveActivityPhoto = () => useApiMutation<{ id: string; photoId: string }>((input) => ({ path: `/activities/${input.id}/photos/${input.photoId}`, method: 'DELETE' }));
export const useSolveSudoku = () =>
  useApiMutation<{ level: string; puzzle: string; solution: string; durationSeconds: number }, GameSolveResponse>((body) => ({ path: '/games/sudoku/solves', method: 'POST', body }));
export const useClaimQuest = () => useApiMutation<string, { claimed: { xp: number; title: string }; progress: Progress }>((id) => ({ path: `/quests/${id}/claim`, method: 'POST' }));
export const useAcceptOrganisationInvitation = () => useApiMutation<string, unknown>((id) => ({ path: `/organisations/invitations/${id}/accept`, method: 'POST' }));
export const useDeclineOrganisationInvitation = () => useApiMutation<string, unknown>((id) => ({ path: `/organisations/invitations/${id}/decline`, method: 'POST' }));
