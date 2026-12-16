import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { trackProgressEvents, trackWrite } from '@/services/monitoring';
import { api, ApiError, type RequestOptions } from './client';
import type {
  Achievement,
  TrophyRoom,
  ActivityTagInvite,
  FeedPage,
  ReactionSummary,
  ActivityDetail,
  ActivityPhoto,
  ActivityWriteResponse,
  Activity,
  AttributeDetail,
  CalculationRun,
  ChallengeBoard,
  ChallengeDetail,
  Entitlements,
  GameEvent,
  DailyBoard,
  GameSolveResponse,
  GamesOverview,
  GuildDetail,
  GuildDuelBoard,
  GuildEventBoard,
  GuildFeedPage,
  GuildGoalOption,
  GuildJoinRequestView,
  GuildLeagueBoard,
  GuildSummary,
  MyGuild,
  GuildInviteOption,
  GuildInviteView,
  HealthStatus,
  DetectedActivities,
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
  RivalryDetail,
  Universe,
  Assessment,
  ReviewQueueItem,
  PlayerProgress,
  ProfileStats,
  Report,
  ActivityFeedItem,
  ClassificationReviewItem,
} from './types';
import { SPORT_STICKERS, type AssessmentTypeDef } from '@ascensis/engine';
import { useCelebrations } from '@/stores/celebrations';
import { useRewards } from '@/stores/rewards';
import { useOutbox } from '@/stores/outbox';
import { notePracticePlayed } from '@/lib/practiceLimit';

type Opts<T> = Omit<UseQueryOptions<T, Error>, 'queryKey' | 'queryFn'>;
const get = <T>(key: readonly unknown[], path: string, query?: RequestOptions['query'], opts?: Opts<T>) =>
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useQuery<T, Error>({ queryKey: key, queryFn: () => api<T>(path, { query }), ...opts });

// ───────────────────────── queries ─────────────────────────

export const useMe = () => get<Me>(['me'], '/me');
/** The creator code this account signed up with, and whether one can still be added (first week only). */
export const useMyReferral = () =>
  get<{ code: string | null; name: string | null; referredAt: string | null; canAdd: boolean; club: { id: string; name: string; member: boolean } | null }>(['me', 'referral'], '/me/referral');
export const useOverview = (opts?: Opts<Overview>) => get<Overview>(['overview'], '/progression', undefined, opts);
export const useAttribute = (key: string) => get<AttributeDetail>(['attribute', key], `/progression/attributes/${encodeURIComponent(key)}`);
export const usePower = () => get<PowerDetail>(['power'], '/progression/power');
export const useHistory = () => get<{ runs: CalculationRun[] }>(['history'], '/progression/history', { limit: 100 });
export const useRecords = () => get<{ bests: { id: string; key: string; label: string; value: number; unit: string; achievedAt: string }[]; recent: { id: string; key: string; label: string; value: number; unit: string; achievedAt: string }[] }>(['records'], '/progression/records');
export const useDaily = (days = 7) => get<{ days: { date: string; sessions: number; trainingMinutes: number; logs: number; xp: number }[] }>(['daily', days], '/activities/daily', { days });
export const useActivities = (filter: { category?: string; typeKey?: string } = {}) =>
  get<{ items: Activity[]; nextCursor: string | null }>(['activities', filter], '/activities', { ...filter, limit: 60 });
export const useActivity = (id: string | undefined) => get<ActivityDetail>(['activity', id], `/activities/${id}`, undefined, { enabled: !!id });
export const useClassificationReview = () => get<ClassificationReviewItem[]>(['activity-classification-review'], '/activities/classification-review');
export const useMyEventPhotos = () => get<ActivityPhoto[]>(['my-event-photos'], '/me/event-photos');
/**
 * An event photo. Photos kept in R2 come back as a signed link (valid for an
 * hour, so it is refreshed before then); older ones still come back as base64.
 */
export const useActivityPhoto = (photoId: string | undefined) => get<{ photoId: string; mimeType: string; data?: string; url?: string; expiresAt?: string }>(['activity-photo', photoId], `/activities/photos/${photoId}?as=url`, undefined, { enabled: !!photoId, staleTime: 45 * 60_000 });
/** Something an <Image> can load, from either kind of answer. */
export const activityPhotoUri = (photo: { mimeType: string; data?: string; url?: string } | undefined): string | null =>
  photo?.url ?? (photo?.data ? `data:${photo.mimeType};base64,${photo.data}` : null);
export const useQuests = () => get<QuestBoard>(['quests'], '/quests');
export const useProfileStats = () => get<ProfileStats>(['profile-stats'], '/me/profile-stats');
export const usePlayerProgress = (id: string | undefined, enabled = true) => get<PlayerProgress>(['player-progress', id], `/players/${id}/progress`, undefined, { enabled: !!id && enabled });
export const useReport = (period: string | undefined) => get<Report>(['report', period ?? 'last'], '/me/report', period ? { period } : undefined);
export const useInvite = () => get<{ url: string; name: string; message: string; /** The code to type at sign-up, with how many accounts used it and how many people opened the link (older API builds omit these). */ code?: string | null; signedUp?: number; taps?: number }>(['invite'], '/me/invite');
/** Earned sport stickers (computed by the API from days per sport and trophies). */
export const useStickers = () => get<{ owned: string[]; progress: Record<string, { current: number; target: number }>; /** Older API builds omit it. */ pinned?: string | null }>(['stickers'], '/me/stickers', undefined, { select: knownStickers });
/** A friend's sticker book; `visible: false` when they keep recognition private. */
export const useFriendStickers = (userId: string) => get<{ visible: false } | { visible: true; owned: string[]; pinned: string | null }>(['stickers', userId], `/players/${userId}/stickers`, undefined, { select: (d) => (d.visible ? knownStickers(d) : d) });
/** The API deploys first, so it can own stickers this build has no art or catalogue entry for: drop them, or counts pass the total. */
const knownStickers = <T extends { owned: string[] }>(data: T): T => ({ ...data, owned: data.owned.filter((id) => SPORT_STICKERS.some((d) => d.id === id)) });
/** Pin an earned sport sticker to the profile, or null to take it off. */
export const usePinSticker = () => useApiMutation<string | null>((id) => ({ path: '/me/stickers/pin', method: 'PUT', body: { id } }));
export const useAchievements = () => get<{ unlocked: number; total: number; items: Achievement[] }>(['achievements'], '/achievements');
/**
 * The test catalogue with the athlete's latest result per type. `lastXpAt`,
 * `standardizedOnRecord` and `xpPaidToday` arrive from API builds after
 * 2026-12-02; older servers omit them, so they are optional.
 */
export interface AssessmentCatalog {
  types: (AssessmentTypeDef & { latest: Assessment | null; lastXpAt?: string | null; standardizedOnRecord?: boolean })[];
  xpPaidToday?: number;
  /** Whether baseline results today may still use the baseline XP cap. */
  baselineXpOpen?: boolean;
}
export const useAssessmentCatalog = () => get<AssessmentCatalog>(['assessment-catalog'], '/assessments/catalog');
/** Friends who share test results and have taken this test, each with their latest score (R9). */
export const useTestFriends = (typeKey: string | undefined, enabled = true) =>
  get<{ count: number; friends: { player: PlayerCard; score: number; measuredAt: string }[] }>(['test-friends', typeKey], `/assessments/${typeKey}/friends`, undefined, { enabled: !!typeKey && enabled });
export const useMilestones = () => get<{ items: Milestone[] }>(['milestones'], '/milestones');
export interface MilestoneWriteResponse { milestone: Milestone; issues: { code: string; severity: 'flag' | 'note'; message: string }[]; progress?: Progress }
export const useCreateMilestone = () => useApiMutation<Record<string, unknown>, MilestoneWriteResponse>((body) => ({ path: '/milestones', method: 'POST', body }));
export const useUpdateMilestone = (id: string) => useApiMutation<Record<string, unknown>, MilestoneWriteResponse>((body) => ({ path: `/milestones/${id}`, method: 'PATCH', body }));
export const useDeleteMilestone = () => useApiMutation<string, { progress: Progress }>((id) => ({ path: `/milestones/${id}`, method: 'DELETE' }));
export const useCharacterHistory = () =>
  get<{ createdAt: string; evolutions: { id: string; fromRaceKey: string; toRaceKey: string; from: string; to: string; reattunement: boolean; createdAt: string }[]; ranks: { id: string; name: string; tier: number; achievedAt: string; revokedAt: string | null }[]; classes: { id: string; classKey: string; name: string; selectedAt: string; endedAt: string | null }[] }>(['character-history'], '/character/history');
export const useTitles = () => get<{ current: string | null; titles: { title: string; source: string }[] }>(['titles'], '/character/titles');
export interface GuildFilter { q?: string; focus?: string; country?: string; open?: 'true'; sort?: 'lifetime' | 'active' | 'new' }
export const useGuilds = (filter: GuildFilter | string = {}) => {
  const f = typeof filter === 'string' ? { q: filter } : filter;
  return get<{ guilds: GuildSummary[] }>(['guilds', f], '/guilds', f as Record<string, string>);
};
export const useSuggestedGuilds = (enabled = true) => get<{ guilds: GuildSummary[] }>(['guilds', 'suggested'], '/guilds/suggested', undefined, { enabled });
export const useGuildLeague = (tier?: number) => get<GuildLeagueBoard>(['guilds', 'league', tier ?? 'mine'], '/guilds/leagues', tier ? { tier } : undefined);
export const useGuildFeed = (id: string | undefined, enabled = true) =>
  useInfiniteQuery<GuildFeedPage, Error>({
    queryKey: ['guild', id, 'feed'],
    queryFn: ({ pageParam }) => api<GuildFeedPage>(`/guilds/${id}/feed`, { query: pageParam ? { cursor: pageParam as string } : {} }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: !!id && enabled,
  });
export const useGuildRequests = (id: string | undefined, enabled = true) => get<{ requests: GuildJoinRequestView[] }>(['guild', id, 'requests'], `/guilds/${id}/requests`, undefined, { enabled: !!id && enabled });
export const useGuildDuels = (id: string | undefined) => get<GuildDuelBoard>(['guild', id, 'duels'], `/guilds/${id}/duels`, undefined, { enabled: !!id });
export const useGuildEvents = (id: string | undefined, enabled = true) => get<GuildEventBoard>(['guild', id, 'events'], `/guilds/${id}/events`, undefined, { enabled: !!id && enabled });
export const useGuildGoalOptions = (id: string | undefined, enabled = true) => get<{ perWeek: number; options: GuildGoalOption[] }>(['guild', id, 'goal-options'], `/guilds/${id}/goal-options`, undefined, { enabled: !!id && enabled });
/** `invites` is missing on older API builds. */
export const useMyGuilds = () => get<{ guilds: MyGuild[]; limit: number; invites?: GuildInviteView[] }>(['guild', 'mine'], '/guilds/mine');
export const useGuildInviteOptions = (id: string | undefined) => get<{ friends: GuildInviteOption[]; guildFull: boolean; inviteDays: number }>(['guild', id, 'invites'], `/guilds/${id}/invites`, undefined, { enabled: !!id });
export const useGuild = (id: string | undefined) => get<GuildDetail>(['guild', id], `/guilds/${id}`, undefined, { enabled: !!id });
export const useFriends = (enabled = true) =>
  get<{ friends: { id: string; player: PlayerCard }[]; incoming: { id: string; player: PlayerCard }[]; outgoing: { id: string; player: PlayerCard }[] }>(['friends'], '/friends', undefined, { enabled });
export const usePlayerSearch = (q: string) => get<{ players: PlayerCard[] }>(['players', q], '/players/search', { q }, { enabled: q.trim().length >= 2 });
export const usePlayer = (id: string | undefined) =>
  get<{ player: PlayerCard; isMe: boolean; friendship: { id: string; status: string; outgoing: boolean } | null; headToHead: { won: number; lost: number; drawn: number }; publicSummary: PublicJourneySummary | null; joinedWith?: { code: string; name: string } | null; organisations?: { id: string; name: string; kind: string }[] }>(['player', id], `/players/${id}`, undefined, { enabled: !!id });
/** One of a friend's sessions in full, photo or not (same shape as a feed item). */
export const usePlayerActivity = (userId: string | undefined, activityId: string | undefined) =>
  get<ActivityFeedItem>(['player-activity', userId, activityId], `/players/${userId}/activities/${activityId}`, { as: 'friend' }, { enabled: !!userId && !!activityId });
/** Friends' recent sessions, newest first; `limit` per page, loading more on demand. */
export const useFeed = (limit = 20) =>
  useInfiniteQuery<FeedPage, Error>({
    queryKey: ['feed', limit],
    queryFn: ({ pageParam }) => api<FeedPage>('/feed', { query: { limit, include: 'daily,tests', ...(pageParam ? { cursor: pageParam as string } : {}) } }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
export const useActivityTags = () => get<{ items: ActivityTagInvite[] }>(['activity-tags'], '/activity-tags');
export const useAcceptActivityTag = () => useApiMutation<string, ActivityWriteResponse & { tagId: string }>((id) => ({ path: `/activity-tags/${id}/accept`, method: 'POST' }));
export const useDeclineActivityTag = () => useApiMutation<string>((id) => ({ path: `/activity-tags/${id}/decline`, method: 'POST' }));
export const useActivityReactions = (id: string | undefined, enabled = true) =>
  get<{ emoji: string[]; summary: ReactionSummary; items: { emoji: string; at: string; player: PlayerCard }[] }>(['activity-reactions', id], `/activities/${id}/reactions`, undefined, { enabled: !!id && enabled });
export const useReact = () =>
  useApiMutation<{ id: string; emoji: string | null }, { reactions: ReactionSummary }>(({ id, emoji }) => (emoji ? { path: `/activities/${id}/reaction`, method: 'PUT', body: { emoji } } : { path: `/activities/${id}/reaction`, method: 'DELETE' }));
export const useTrophyRoom = (userId: string | undefined) => get<TrophyRoom>(['trophies', userId], `/players/${userId}/trophies`, undefined, { enabled: !!userId });
export const useRivalries = () => get<RivalryBoard>(['rivalries'], '/rivalries');
export const useRivalry = (id: string | undefined) => get<RivalryDetail>(['rivalry', id], `/rivalries/${id}`, undefined, { enabled: !!id });
/** Paid features this user can use. Everything is active while billing is not enforced. */
export const useEntitlements = () => get<Entitlements>(['entitlements'], '/me/entitlements');
export const useChallenges = () => get<ChallengeBoard>(['challenges'], '/challenges');
export const useChallenge = (id: string | undefined) => get<ChallengeDetail>(['challenge', id], `/challenges/${id}`, undefined, { enabled: !!id });
export const useLeaderboard = (params: { metric: string; universe?: string; discipline?: string; scope: string; bracket?: string; ageBracket?: string; guildId?: string; belt?: string }, enabled = true) =>
  // Keeps the last board on screen while a new filter loads, so the layout does not jump.
  get<Leaderboard>(['leaderboard', params], '/leaderboards', params, { enabled, placeholderData: keepPreviousData });
export const useUniverses = () => get<{ universes: Universe[] }>(['universes'], '/universes');
export const useHeroes = () => get<{ heroes: Hero[]; closest: string | null; minAssessed: number; notice: string }>(['heroes'], '/heroes');
export const useGames = (opts?: Opts<GamesOverview>) => get<GamesOverview>(['games'], '/games', undefined, opts);
export const useDailyBoard = (gameKey: string) => get<DailyBoard>(['games', 'daily', gameKey], `/games/${gameKey}/daily`);
export const useLore = () => get<{ entries: LoreEntry[] }>(['lore'], '/lore');
export const useNotifications = () => get<{ items: NotificationItem[]; unread: number }>(['notifications'], '/notifications');
export const useOrganisationInvitations = () => get<OrganisationInvitation[]>(['organisation-invitations'], '/organisations/invitations');
export const useNotificationPrefs = () => get<{ preferences: { category: string; inApp: boolean; push: boolean }[] }>(['notification-prefs'], '/notifications/preferences');
export const useHealthStatus = () => get<HealthStatus>(['health'], '/integrations/health');
/** Watch sessions the health sync is holding for review ("We found 2 new activities"). */
export const useDetectedActivities = (enabled = true) => get<DetectedActivities>(['health', 'detected'], '/integrations/health/detected', undefined, { enabled });
export const useImportJobs = () => get<ImportJob[]>(['imports'], '/imports');
export const useReviewQueue = (enabled = true) => get<ReviewQueueItem[]>(['staff-reviews'], '/staff/reviews', undefined, { enabled });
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
  const showReward = useRewards((s) => s.show);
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
      if (Array.isArray(events)) { celebrate(events); trackProgressEvents(events); }
      // A claimed reward gets its own small "+XP" moment.
      const claimed = (data as { claimed?: { xp?: number; title?: string; count?: number } } | null)?.claimed;
      if (claimed?.xp) showReward(claimed.xp, claimed.title ?? (claimed.count && claimed.count > 1 ? `${claimed.count} rewards claimed` : 'Reward claimed'));
    },
  });
}

export const useConfirmDetected = () =>
  useApiMutation<{ id: string; typeKey?: string; title?: string | null; notes?: string | null }, { activityId: string | null; progress: Progress }>(({ id, ...body }) => ({ path: `/integrations/health/detected/${id}/confirm`, method: 'POST', body }));
export const useDiscardDetected = () => useApiMutation<string, { discarded: boolean }>((id) => ({ path: `/integrations/health/detected/${id}/discard`, method: 'POST' }));
export const useConfirmAllDetected = () => useApiMutation<void, { confirmed: number; skipped: number; progress: Progress | null }>(() => ({ path: '/integrations/health/detected/confirm-all', method: 'POST' }));
export const useSetHealthReview = (provider: string) => useApiMutation<boolean>((reviewImports) => ({ path: `/integrations/health/${provider}`, method: 'PATCH', body: { reviewImports } }));
export const useLogActivity = () => useApiMutation<Record<string, unknown>, ActivityWriteResponse>((body) => ({ path: '/activities', method: 'POST', body }));
export const useUpdateActivity = (id: string) => useApiMutation<Record<string, unknown>, ActivityWriteResponse>((body) => ({ path: `/activities/${id}`, method: 'PATCH', body }));
export const useBulkClassify = () => useApiMutation<{ activityIds: string[]; typeKey: string }, { classified: number }>((body) => ({ path: '/activities/classification/bulk', method: 'POST', body }));
export const useDeleteActivity = () => useApiMutation<string, { progress: Progress }>((id) => ({ path: `/activities/${id}`, method: 'DELETE' }));
export const useUploadPhoto = () => useApiMutation<string, { photoUrl: string }>((data) => ({ path: '/me/photo', method: 'PUT', body: { mimeType: 'image/jpeg', data } }));
export const useSetFeaturedBadge = () => useApiMutation<'profile' | 'class' | 'recruiter' | 'trophy'>((featuredBadge) => ({ path: '/character', method: 'PATCH', body: { featuredBadge } }));
/**
 * The profile banner. It heads both the profile (player card) and Home (overview), so both
 * caches are patched straight away and then refetched; null follows the main sport again.
 */
export function useSetBanner() {
  const client = useQueryClient();
  return useMutation<unknown, Error, string | null, { overview?: Overview; players: [readonly unknown[], unknown][] }>({
    mutationFn: (bannerKey) => api('/character', { method: 'PATCH', body: { bannerKey } }).then((result) => { trackWrite('PATCH', '/character', { bannerKey }); return result; }),
    onMutate: async (bannerKey) => {
      await Promise.all([client.cancelQueries({ queryKey: ['overview'] }), client.cancelQueries({ queryKey: ['player'] })]);
      const overview = client.getQueryData<Overview>(['overview']);
      const players = client.getQueriesData<{ player: PlayerCard; isMe: boolean }>({ queryKey: ['player'] });
      if (overview) client.setQueryData<Overview>(['overview'], { ...overview, character: { ...overview.character, bannerKey } });
      for (const [key, data] of players) {
        if (data?.isMe) client.setQueryData(key, { ...data, player: { ...data.player, bannerKey } });
      }
      return { overview, players };
    },
    onError: (_error, _input, context) => {
      if (context?.overview) client.setQueryData(['overview'], context.overview);
      for (const [key, data] of context?.players ?? []) client.setQueryData(key, data);
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['overview'] });
      void client.invalidateQueries({ queryKey: ['player'] });
    },
  });
}
export const useUploadGuildPhoto = (guildId: string) => useApiMutation<string, { photoUrl: string }>((data) => ({ path: `/guilds/${guildId}/photo`, method: 'PUT', body: { mimeType: 'image/jpeg', data } }));
export const useRemoveGuildPhoto = (guildId: string) => useApiMutation<void>(() => ({ path: `/guilds/${guildId}/photo`, method: 'DELETE' }));
export const useRemovePhoto = () => useApiMutation<void>(() => ({ path: '/me/photo', method: 'DELETE' }));
export const useUploadActivityPhoto = () => useApiMutation<{ id: string; data: string; caption?: string }, { photo: ActivityPhoto }>((input) => ({ path: `/activities/${input.id}/photos`, method: 'POST', body: { mimeType: 'image/jpeg', data: input.data, caption: input.caption } }));
export const useReplaceActivityPhoto = () => useApiMutation<{ id: string; data: string }, { photo: ActivityPhoto }>((input) => ({ path: `/activities/${input.id}/photo`, method: 'PUT', body: { mimeType: 'image/jpeg', data: input.data } }));
export const useRemoveActivityPhoto = () => useApiMutation<{ id: string; photoId: string }>((input) => ({ path: `/activities/${input.id}/photos/${input.photoId}`, method: 'DELETE' }));
/**
 * Send a finished game. If the device is offline the result is kept in the
 * outbox and sent later with its `playedAt`, so it still counts on the day
 * it was played.
 */
export function useSubmitGame(gameKey: 'sudoku' | 'math', label: string) {
  const client = useQueryClient();
  const celebrate = useCelebrations((s) => s.enqueue);
  const enqueue = useOutbox((s) => s.enqueue);
  return useMutation<{ queued: false; response: GameSolveResponse } | { queued: true }, Error, Record<string, unknown>>({
    mutationFn: async (body) => {
      const path = `/games/${gameKey}/solves`;
      if (body.daily === undefined) notePracticePlayed();
      try {
        const response = await api<GameSolveResponse>(path, { method: 'POST', body });
        trackWrite('POST', path, body);
        return { queued: false, response };
      } catch (error) {
        if (error instanceof ApiError && error.isNetwork) {
          await enqueue({ kind: 'game', method: 'POST', path, label, body });
          return { queued: true };
        }
        throw error;
      }
    },
    onSuccess: (data) => {
      if (data.queued) return;
      void client.invalidateQueries();
      celebrate(data.response.progress.events);
      trackProgressEvents(data.response.progress.events);
    },
  });
}
export const useClaimQuest = () => useApiMutation<string, { claimed: { xp: number; title: string }; progress: Progress }>((id) => ({ path: `/quests/${id}/claim`, method: 'POST' }));
export const useSwapQuest = () => useApiMutation<string, { progress: Progress }>((id) => ({ path: `/quests/${id}/swap`, method: 'POST' }));
export const useClaimAllQuests = () => useApiMutation<void, { claimed: { count: number; xp: number }; progress: Progress }>(() => ({ path: '/quests/claim-all', method: 'POST' }));
export const useAcceptOrganisationInvitation = () => useApiMutation<string, unknown>((id) => ({ path: `/organisations/invitations/${id}/accept`, method: 'POST' }));
export const useDeclineOrganisationInvitation = () => useApiMutation<string, unknown>((id) => ({ path: `/organisations/invitations/${id}/decline`, method: 'POST' }));
