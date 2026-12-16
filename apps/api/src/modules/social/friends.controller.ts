import { isWorkingSet } from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { HEATMAP_SPORTS, shareableHeatmap, type Heatmap, attributesForAssessment, getAssessmentType, type BjjSession, publicBjj, CORE_ATTRIBUTES, friendVisibleRoute, getDiscipline, getGame, LIFESTYLE_ATTRIBUTES, MIND_ATTRIBUTES, getRace, getRank, localDateFor, type WodResult } from '@ascensis/engine';
import { earnedTrophyTiles, trophyTileTotal } from './trophyCounts.js';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { assertNotBlocked, isBlockedBetween } from '../moderation/safety.js';
import { EMPTY_REACTIONS, summariseReactions } from '../activities/reactions.js';
import { cardSelect, cardsFor, friendIds, toCard, withoutPhoto } from './players.js';
import { photoCapable } from '../activities/photo-types.js';

/** What a completed challenge was about, so the medal can carry a fitting emblem. */
const challengeKind = (objective: unknown): string => {
  const kind = (objective as { kind?: unknown } | null)?.kind;
  return typeof kind === 'string' ? kind : 'activity_count';
};

export type PhotoActivityRow = {
  typeKey: string; startedAt: Date; localDate: string; durationSec: number; metrics: unknown;
  source: string; sourceApp: string | null; sourceDevice: string | null;
  sets: { exerciseKey: string; reps: number; weightKg: number; holdSec: number | null; distanceM?: number | null; calories?: number | null; style?: string | null; isWarmup: boolean }[];
};

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

/**
 * The event behind a photo, Strava-style: what was done, when, where it was recorded and the
 * headline numbers. Friends get the numbers only when the athlete shares their activity
 * summary, and heart rate is only ever shown to the athlete themselves.
 */
export function photoActivity(a: PhotoActivityRow, allow: { details: boolean; heartRate: boolean; match?: boolean; summaryOnly?: boolean }): ReturnType<typeof fullActivity> {
  // "Summary" sharing: the sport, when and for how long. Built from an emptied row, so nothing else can slip in.
  if (allow.summaryOnly) return fullActivity({ ...a, metrics: {}, sets: [], source: 'manual', sourceApp: null, sourceDevice: null }, { details: allow.details, heartRate: false });
  return fullActivity(a, allow);
}

function fullActivity(a: PhotoActivityRow, allow: { details: boolean; heartRate: boolean; match?: boolean }) {
  const base = { typeKey: a.typeKey, startedAt: a.startedAt, localDate: a.localDate };
  if (!allow.details) return base;
  const m = (a.metrics ?? {}) as Record<string, unknown>;
  const working = a.sets.filter(isWorkingSet);
  return {
    ...base,
    durationSec: a.durationSec,
    source: a.source,
    sourceApp: a.sourceApp,
    sourceDevice: a.sourceDevice,
    stats: {
      distanceKm: num(m.distanceKm),
      elevationGainM: num(m.elevationGainM),
      avgPowerW: num(m.avgPowerW),
      steps: num(m.steps),
      rounds: num(m.rounds),
      // Effort is the athlete's own, like heart rate.
      rpe: allow.heartRate ? num(m.rpe) : null,
      label: typeof m.label === 'string' ? m.label : null,
      grade: typeof m.grade === 'string' && m.grade ? m.grade : null,
      pitchFormat: num(m.pitchFormat),
      avgHeartRate: allow.heartRate ? num(m.avgHeartRate) : null,
      maxHeartRate: allow.heartRate ? num(m.maxHeartRate) : null,
      sets: working.length || null,
      // A carry or sled load is not lifted volume: those sets are told by their distance.
      volumeKg: num(working.reduce((sum, set) => sum + (set.distanceM || set.calories ? 0 : set.reps * set.weightKg), 0)),
    },
    // The result and score only, and only when the athlete shares match results: the opponent's name stays private.
    ...(allow.match ? publicMatch(m.match) : {}),
    ...publicWod(m.wod),
    // What was done, exercise by exercise (working sets only, in logged order): the WOD's movements
    // or the lifts. Per-set effort stays private, like the session's own RPE.
    exercises: exerciseBreakdown(working),
    // Counts and belt colours only: who tapped whom stays in the athlete's own journal.
    ...(a.typeKey === 'bjj' ? { bjj: publicBjj(m.bjj as BjjSession | undefined) } : {}),
  };
}

function splitsOf(metrics: unknown): number[] | null {
  const splits = (metrics as { splitsSecPerKm?: number[] | null } | null)?.splitsSecPerKm;
  return Array.isArray(splits) && splits.length ? splits : null;
}

function friendVisibleHeatmap(typeKey: string, metrics: unknown): Heatmap | null {
  const heatmap = (metrics as { heatmap?: Heatmap | null } | null)?.heatmap;
  return HEATMAP_SPORTS.includes(typeKey) && heatmap?.cells?.length ? shareableHeatmap(heatmap) : null;
}

/** A match result as friends see it: result and score, never the opponent. */
export function publicMatch(raw: unknown): { match: { result: string | null; scoreFor: number | null; scoreAgainst: number | null; sets?: [number, number][] } } | Record<string, never> {
  const m = raw as { result?: unknown; scoreFor?: unknown; scoreAgainst?: unknown; sets?: [number, number][] } | null | undefined;
  if (!m || (m.result !== 'win' && m.result !== 'draw' && m.result !== 'loss')) return {};
  const score = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
  return { match: { result: m.result, scoreFor: score(m.scoreFor), scoreAgainst: score(m.scoreAgainst), ...(Array.isArray(m.sets) && m.sets.length ? { sets: m.sets } : {}) } };
}

/** A WOD's score as friends see it: never the free-text note on what was changed. */
export function publicWod(raw: unknown): { wod: Pick<WodResult, 'format' | 'division' | 'capped' | 'extraReps' | 'totalReps' | 'loadKg' | 'timeSec'> } | Record<string, never> {
  const w = raw as WodResult | null | undefined;
  if (!w?.format) return {};
  const { format, division, capped, extraReps, totalReps, loadKg, timeSec } = w;
  return { wod: { format, division, capped, extraReps, totalReps, loadKg, timeSec } };
}

/** Working sets grouped by exercise, keeping the order the athlete logged them in. */
function exerciseBreakdown(sets: PhotoActivityRow['sets']) {
  /** Only the sets that have them carry distance or calories. */
  const ground = (s: { distanceM?: number | null; calories?: number | null }) => ({ ...(s.distanceM ? { distanceM: s.distanceM } : {}), ...(s.calories ? { calories: s.calories } : {}) });
  const out: { exerciseKey: string; sets: { reps: number; weightKg: number; holdSec: number | null; distanceM?: number | null; calories?: number | null }[] }[] = [];
  for (const set of sets) {
    let entry = out.find((e) => e.exerciseKey === set.exerciseKey);
    if (!entry) out.push(entry = { exerciseKey: set.exerciseKey, sets: [] });
    entry.sets.push({ reps: set.reps, weightKg: set.weightKg, holdSec: set.holdSec, ...ground(set) });
  }
  return out;
}

const viewQuery = z.object({ as: z.enum(['friend']).optional() });
const requestSchema = z.object({ userId: z.uuid() });
const feedQuery = z.object({
  /** `<startedAt ISO>_<activity id>` of the last item already shown. */
  cursor: z.string().max(80).regex(/^[0-9T:.\-Z]+_[0-9a-f-]{36}$/).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  /**
   * Extra item kinds, comma-separated: `daily` (daily puzzle results), `tests` (friends' standardized
   * test scores, R9). Opt-in, so app builds that cannot show them never receive them.
   */
  include: z.string().max(40).regex(/^(daily|tests)(,(daily|tests))?$/).optional(),
});

/** Sources a friend's test result must have to appear in the feed: a protocol was followed. */
export const SHARED_TEST_SOURCES = ['standardized_test', 'verified_competition'] as const;
const FEED_DAYS = 30;
const searchQuery = z.object({ q: z.string().trim().min(2).max(24) });

/** How long a declined request keeps its sender from asking again. */
export const DECLINE_COOLDOWN_DAYS = 30;
type FriendshipRow = { requesterId: string; status: string; createdAt: Date; respondedAt: Date | null; withdrawn: boolean };

/**
 * A request the other athlete declined, still inside the cooldown. Its sender keeps seeing it as
 * sent, so a decline is never announced and cannot be answered with a fresh request (and push).
 */
export function quietlyDeclined(row: FriendshipRow, viewerId: string, now = new Date()): boolean {
  if (row.status !== 'declined' || row.requesterId !== viewerId) return false;
  return now.getTime() - (row.respondedAt ?? row.createdAt).getTime() < DECLINE_COOLDOWN_DAYS * 86_400_000;
}

/**
 * The status the viewer sees: a quiet decline reads as pending to its sender (until they cancel
 * it), and as nothing to whoever declined.
 */
export function viewedStatus(row: FriendshipRow, viewerId: string, now = new Date()): 'accepted' | 'pending' | null {
  if (row.status === 'accepted' || row.status === 'pending') return row.status;
  return quietlyDeclined(row, viewerId, now) && !row.withdrawn ? 'pending' : null;
}

/** Exact names first, then names that start with the query, then any other match; alphabetical within each. */
export function rankByName<T extends { name: string }>(rows: T[], q: string): T[] {
  const query = q.toLocaleLowerCase();
  const score = (name: string) => { const n = name.toLocaleLowerCase(); return n === query ? 0 : n.startsWith(query) ? 1 : 2; };
  return [...rows].sort((a, b) => score(a.name) - score(b.name) || a.name.localeCompare(b.name));
}

@Controller()
export class FriendsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Find other characters by name. Athletes under 18 and athletes who hid themselves from
   * leaderboards are not listed.
   * Only friends' results carry their profile photo; everyone else shows the default character portrait.
   */
  @Get('players/search')
  async search(@CurrentUser() user: AuthUser, @Query(new ZodPipe(searchQuery)) query: z.infer<typeof searchQuery>) {
    const visible = {
      userId: { not: user.id },
      user: {
        // No birth year given counts as an adult.
        profile: { leaderboardVisible: true, discoverable: true, OR: [{ birthYear: null }, { birthYear: { lte: new Date().getUTCFullYear() - 18 } }] },
        blocksReceived: { none: { blockerId: user.id } },
        blocksGiven: { none: { blockedId: user.id } },
      },
    };
    // Names that start with the query are fetched on their own, so a common substring cannot push
    // the person being looked for out of the first page.
    const [prefix, anywhere] = await Promise.all([
      this.prisma.character.findMany({ where: { ...visible, name: { startsWith: query.q, mode: 'insensitive' } }, select: cardSelect, orderBy: { name: 'asc' }, take: 20 }),
      this.prisma.character.findMany({ where: { ...visible, name: { contains: query.q, mode: 'insensitive' } }, select: cardSelect, orderBy: { name: 'asc' }, take: 20 }),
    ]);
    const seen = new Set<string>();
    const rows = rankByName([...prefix, ...anywhere].filter((row) => !seen.has(row.userId) && seen.add(row.userId)), query.q).slice(0, 20);
    const friends = new Set(await friendIds(this.prisma, user.id));
    return { players: rows.map((row) => { const card = toCard(row); return friends.has(card.userId) ? card : withoutPhoto(card); }) };
  }

  /**
   * Friends' recent workouts and sports, newest first, with kudos. Only friends
   * who share recent activities appear; muted and blocked athletes never do.
   * Notes and heart rate are never included. GPS routes appear only for athletes
   * who turned route sharing on, with the first and last 200 m cut off.
   */
  @Get('feed')
  async feed(@CurrentUser() user: AuthUser, @Query(new ZodPipe(feedQuery)) query: z.infer<typeof feedQuery>) {
    const friends = await friendIds(this.prisma, user.id);
    if (friends.length === 0) return { items: [], nextCursor: null, friends: 0 };
    const includes = new Set(query.include?.split(',') ?? []);
    const withDaily = includes.has('daily');
    const withTests = includes.has('tests');
    const [profiles, mutes, blocks] = await Promise.all([
      this.prisma.profile.findMany({ where: { userId: { in: friends }, OR: [{ publicRecentActivities: true }, ...(withTests ? [{ publicTestResults: true }] : [])] }, select: { userId: true, publicRecentActivities: true, publicActivityPhotos: true, publicActivityRoutes: true, publicMatchResults: true, publicTestResults: true, publicSessionDetails: true } }),
      this.prisma.mute.findMany({ where: { muterId: user.id, mutedId: { in: friends } }, select: { mutedId: true } }),
      this.prisma.block.findMany({ where: { OR: [{ blockerId: user.id, blockedId: { in: friends } }, { blockedId: user.id, blockerId: { in: friends } }] }, select: { blockerId: true, blockedId: true } }),
    ]);
    const hidden = new Set([...mutes.map((m) => m.mutedId), ...blocks.map((b) => (b.blockerId === user.id ? b.blockedId : b.blockerId))]);
    const sharing = profiles.filter((p) => !hidden.has(p.userId) && p.publicRecentActivities);
    const summaryOnly = new Set(sharing.filter((p) => !p.publicSessionDetails).map((p) => p.userId));
    const detailed = sharing.filter((p) => p.publicSessionDetails);
    const testSharers = withTests ? profiles.filter((p) => !hidden.has(p.userId) && p.publicTestResults).map((p) => p.userId) : [];
    // With dailies the athlete's own results appear too, so the feed is never empty for want of sharing friends.
    if (sharing.length === 0 && testSharers.length === 0 && !withDaily) return { items: [], nextCursor: null, friends: friends.length };
    const photosShared = new Set(detailed.filter((p) => p.publicActivityPhotos).map((p) => p.userId));
    const routesShared = new Set(detailed.filter((p) => p.publicActivityRoutes).map((p) => p.userId));
    const matchesShared = new Set(detailed.filter((p) => p.publicMatchResults).map((p) => p.userId));

    const [cursorAt, cursorId] = query.cursor ? query.cursor.split('_') as [string, string] : [null, null];
    const after = cursorAt ? new Date(cursorAt) : null;
    const rows = await this.prisma.activity.findMany({
      where: {
        userId: { in: sharing.map((p) => p.userId) },
        status: 'accepted',
        deletedAt: null,
        category: { in: ['fitness', 'sport'] },
        startedAt: { gte: new Date(Date.now() - FEED_DAYS * 86_400_000) },
        ...(after && !Number.isNaN(after.getTime()) ? { OR: [{ startedAt: { lt: after } }, { startedAt: after, id: { lt: cursorId! } }] } : {}),
      },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      select: {
        id: true, userId: true, typeKey: true, startedAt: true, localDate: true, durationSec: true, metrics: true, source: true, sourceApp: true, sourceDevice: true,
        sets: { orderBy: { position: 'asc' }, select: { exerciseKey: true, reps: true, weightKg: true, holdSec: true, distanceM: true, calories: true, style: true, isWarmup: true } },
        photos: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, caption: true, createdAt: true } },
        route: { select: { polyline: true } },
      },
    });
    // Daily puzzle results from the same friends (and the athlete), on the same timeline and cursor.
    const dailyRows = withDaily
      ? await this.prisma.gameResult.findMany({
        where: {
          userId: { in: [...sharing.map((p) => p.userId), user.id] },
          dailyDate: { not: null },
          playedAt: { not: null, gte: new Date(Date.now() - FEED_DAYS * 86_400_000) },
          ...(after && !Number.isNaN(after.getTime()) ? { OR: [{ playedAt: { lt: after } }, { playedAt: after, id: { lt: cursorId! } }] } : {}),
        },
        orderBy: [{ playedAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        select: { id: true, userId: true, gameKey: true, dailyDate: true, durationSeconds: true, score: true, wrong: true, hints: true, verified: true, playedAt: true },
      })
      : [];
    // Standardized test scores from friends who share them (R9): never flagged or rejected, never the raw value.
    const testRows = testSharers.length
      ? await this.prisma.assessment.findMany({
        where: {
          userId: { in: testSharers },
          deletedAt: null,
          activityId: null,
          milestoneId: null,
          source: { in: [...SHARED_TEST_SOURCES] },
          status: { in: ['accepted', 'verified'] },
          measuredAt: { gte: new Date(Date.now() - FEED_DAYS * 86_400_000) },
          ...(after && !Number.isNaN(after.getTime()) ? { OR: [{ measuredAt: { lt: after } }, { measuredAt: after, id: { lt: cursorId! } }] } : {}),
        },
        orderBy: [{ measuredAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        select: { id: true, userId: true, typeKey: true, score: true, measuredAt: true, status: true },
      })
      : [];
    type Entry = { at: Date; id: string; userId: string } & ({ kind: 'activity'; row: (typeof rows)[number] } | { kind: 'daily'; row: (typeof dailyRows)[number] } | { kind: 'test'; row: (typeof testRows)[number] });
    const merged: Entry[] = [
      ...rows.map((row) => ({ kind: 'activity' as const, at: row.startedAt, id: row.id, userId: row.userId, row })),
      ...dailyRows.map((row) => ({ kind: 'daily' as const, at: row.playedAt!, id: row.id, userId: row.userId, row })),
      ...testRows.map((row) => ({ kind: 'test' as const, at: row.measuredAt, id: row.id, userId: row.userId, row })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    const entries = merged.slice(0, query.limit);
    const page = entries.flatMap((e) => (e.kind === 'activity' ? [e.row] : []));
    const ids = page.map((row) => row.id);
    const [cards, reactionRows] = await Promise.all([
      cardsFor(this.prisma, [...new Set(entries.map((e) => e.userId))]),
      ids.length ? this.prisma.activityReaction.findMany({ where: { activityId: { in: ids } }, select: { activityId: true, userId: true, emoji: true } }) : Promise.resolve([]),
    ]);
    const reactions = summariseReactions(reactionRows, user.id);
    const last = entries[entries.length - 1];
    return {
      friends: friends.length,
      items: entries.filter((e) => cards.has(e.userId)).map((e) => {
        if (e.kind === 'test') {
          const r = e.row;
          const attribute = attributesForAssessment(r.typeKey)[0];
          return {
            kind: 'test' as const,
            id: r.id,
            player: cards.get(r.userId)!,
            me: false,
            test: {
              typeKey: r.typeKey,
              name: getAssessmentType(r.typeKey)?.name ?? r.typeKey,
              score: Math.round(r.score),
              attribute: attribute ? { key: attribute.key, name: attribute.name } : null,
              measuredAt: r.measuredAt,
              verified: r.status === 'verified',
            },
          };
        }
        if (e.kind === 'daily') {
          const r = e.row;
          return {
            kind: 'daily' as const,
            id: r.id,
            player: cards.get(r.userId)!,
            me: r.userId === user.id,
            daily: {
              gameKey: r.gameKey,
              name: getGame(r.gameKey)?.name ?? r.gameKey,
              date: r.dailyDate!,
              playedAt: r.playedAt!,
              durationSeconds: r.durationSeconds,
              score: r.score,
              wrong: r.wrong,
              hints: r.hints,
              // Only checked results without hints compete on the daily leaderboard.
              ranked: r.verified && r.hints === 0,
            },
          };
        }
        const row = e.row;
        const photo = photosShared.has(row.userId) ? row.photos[0] : undefined;
        return {
          ...(withDaily || withTests ? { kind: 'activity' as const } : {}),
          id: row.id,
          player: cards.get(row.userId)!,
          activity: photoActivity(row, { details: true, heartRate: false, match: matchesShared.has(row.userId), summaryOnly: summaryOnly.has(row.userId) }),
          photo: photo ? { id: photo.id, photoId: photo.id, caption: photo.caption, createdAt: photo.createdAt } : null,
          route: routesShared.has(row.userId) ? friendVisibleRoute(row.route?.polyline) : null,
          reactions: reactions.get(row.id) ?? EMPTY_REACTIONS,
        };
      }),
      nextCursor: merged.length > query.limit && last ? `${last.at.toISOString()}_${last.id}` : null,
    };
  }

  /**
   * "3 friends have taken this test" (R9): accepted friends who share test results and have a
   * standardized result for this test, each with their latest score (never the raw value).
   * Muted and blocked athletes never appear.
   */
  @Get('assessments/:typeKey/friends')
  async testFriends(@CurrentUser() user: AuthUser, @Param('typeKey') typeKey: string) {
    const def = getAssessmentType(typeKey);
    if (!def || !def.standardized) throw new NotFoundException('Unknown test.');
    const friends = await friendIds(this.prisma, user.id);
    if (friends.length === 0) return { count: 0, friends: [] };
    const [profiles, mutes, blocks] = await Promise.all([
      this.prisma.profile.findMany({ where: { userId: { in: friends }, publicTestResults: true }, select: { userId: true } }),
      this.prisma.mute.findMany({ where: { muterId: user.id, mutedId: { in: friends } }, select: { mutedId: true } }),
      this.prisma.block.findMany({ where: { OR: [{ blockerId: user.id, blockedId: { in: friends } }, { blockedId: user.id, blockerId: { in: friends } }] }, select: { blockerId: true, blockedId: true } }),
    ]);
    const hidden = new Set([...mutes.map((m) => m.mutedId), ...blocks.map((b) => (b.blockerId === user.id ? b.blockedId : b.blockerId))]);
    const sharers = profiles.map((p) => p.userId).filter((id) => !hidden.has(id));
    if (sharers.length === 0) return { count: 0, friends: [] };
    const rows = await this.prisma.assessment.findMany({
      where: { userId: { in: sharers }, typeKey: def.key, deletedAt: null, activityId: null, milestoneId: null, source: { in: [...SHARED_TEST_SOURCES] }, status: { in: ['accepted', 'verified'] } },
      orderBy: { measuredAt: 'desc' },
      select: { userId: true, score: true, measuredAt: true },
    });
    const latest = new Map<string, (typeof rows)[number]>();
    for (const r of rows) if (!latest.has(r.userId)) latest.set(r.userId, r);
    const cards = await cardsFor(this.prisma, [...latest.keys()]);
    const list = [...latest.values()]
      .filter((r) => cards.has(r.userId))
      .map((r) => ({ player: cards.get(r.userId)!, score: Math.round(r.score), measuredAt: r.measuredAt }))
      .sort((a, b) => b.score - a.score);
    return { count: list.length, friends: list };
  }

  @Get('players/:userId')
  async player(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) {
    const row = await this.prisma.character.findUnique({ where: { userId }, select: cardSelect });
    // A block in either direction looks exactly like a missing account.
    if (!row || (await isBlockedBetween(this.prisma, user.id, userId))) throw new NotFoundException('Character not found.');
    const [friendship, rivalries, history, profile, disciplines, account] = await Promise.all([
      this.prisma.friendship.findFirst({ where: { OR: [{ requesterId: user.id, addresseeId: userId }, { requesterId: userId, addresseeId: user.id }] } }),
      this.prisma.rivalry.findMany({ where: { status: 'completed', OR: [{ challengerId: user.id, opponentId: userId }, { challengerId: userId, opponentId: user.id }] }, select: { winnerId: true } }),
      this.prisma.character.findUnique({ where: { userId }, select: { evolutions: { orderBy: { createdAt: 'asc' }, select: { toRaceKey: true, createdAt: true } }, ranks: { orderBy: { achievedAt: 'asc' }, select: { rankKey: true, achievedAt: true, revokedAt: true } } } }),
      this.prisma.profile.findUnique({ where: { userId }, select: { utcOffsetMinutes: true, publicActivitySummary: true, publicRecognition: true, publicRecords: true, publicActivityPhotos: true, publicRecentActivities: true, publicMatchResults: true, publicSessionDetails: true } }),
      this.prisma.userDiscipline.findMany({ where: { userId }, select: { disciplineKey: true, isPrimary: true }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true, referral: { select: { influencer: { select: { code: true, name: true } } } } } }),
    ]);
    const connected = userId === user.id || friendship?.status === 'accepted';
    // Your own organisations and clubs, on your own profile only: they can be a school or an
    // employer, and creator clubs keep their member lists private, so nobody else sees them here.
    const organisations = userId === user.id
      ? (await this.prisma.organisationMember.findMany({ where: { userId }, orderBy: { joinedAt: 'asc' }, select: { organisation: { select: { id: true, name: true, kind: true } } } })).map((m) => m.organisation)
      : [];
    const publicSummary = connected
      ? await this.publicSummary(userId, user.id, user.id === userId ? null : friendship, profile?.utcOffsetMinutes ?? 0, account?.createdAt ?? new Date(), disciplines, history?.evolutions ?? [], history?.ranks ?? [], {
        activity: profile?.publicActivitySummary ?? true,
        recognition: profile?.publicRecognition ?? true,
      records: profile?.publicRecords ?? false,
      photos: (userId === user.id || (profile?.publicSessionDetails ?? true)) && (profile?.publicActivityPhotos ?? true),
        details: userId === user.id || (profile?.publicSessionDetails ?? true),
        recentActivities: profile?.publicRecentActivities ?? true,
        matches: profile?.publicMatchResults ?? false,
      })
      : null;
    return {
      // The photo waits for an accepted friendship: sending or receiving a request does not reveal it.
      player: connected ? toCard(row) : withoutPhoto(toCard(row)),
      isMe: userId === user.id,
      friendship: friendship && viewedStatus(friendship, user.id) ? { id: friendship.id, status: viewedStatus(friendship, user.id)!, outgoing: friendship.requesterId === user.id } : null,
      headToHead: { won: rivalries.filter((r) => r.winnerId === user.id).length, lost: rivalries.filter((r) => r.winnerId === userId).length, drawn: rivalries.filter((r) => r.winnerId === null).length },
      publicSummary,
      /** The creator whose code this athlete joined with: a small badge, their perk for entering it. */
      joinedWith: account?.referral?.influencer ?? null,
      organisations,
    };
  }

  /**
   * One of a friend's sessions in full, photo or not: what the feed card shows, with every
   * exercise. Same rules as the feed: accepted friends only, only when the athlete shares
   * recent activities, never notes or heart rate, routes only when shared and with the ends
   * trimmed. A block, a private profile or someone else's session all look like a missing one.
   */
  @Get('players/:userId/activities/:activityId')
  async playerActivity(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string, @Param('activityId', ParseUUIDPipe) activityId: string, @Query(new ZodPipe(viewQuery)) view: z.infer<typeof viewQuery>) {
    const notFound = new NotFoundException('Activity not found.');
    const own = userId === user.id;
    // `?as=friend` on your own session applies the rules a friend gets.
    const isMe = own && view.as !== 'friend';
    if (!own) {
      const [friendship, blocked] = await Promise.all([
        this.prisma.friendship.findFirst({ where: { status: 'accepted', OR: [{ requesterId: user.id, addresseeId: userId }, { requesterId: userId, addresseeId: user.id }] }, select: { id: true } }),
        isBlockedBetween(this.prisma, user.id, userId),
      ]);
      if (!friendship || blocked) throw notFound;
    }
    const [profile, row, cards] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId }, select: { publicRecentActivities: true, publicActivityPhotos: true, publicActivityRoutes: true, publicMatchResults: true, publicSessionDetails: true } }),
      this.prisma.activity.findFirst({
        where: { id: activityId, userId, status: 'accepted', deletedAt: null, category: { in: ['fitness', 'sport'] } },
        select: {
          id: true, typeKey: true, startedAt: true, localDate: true, durationSec: true, metrics: true, source: true, sourceApp: true, sourceDevice: true,
          sets: { orderBy: { position: 'asc' }, select: { exerciseKey: true, reps: true, weightKg: true, holdSec: true, distanceM: true, calories: true, style: true, isWarmup: true } },
          photos: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, caption: true, createdAt: true } },
          route: { select: { polyline: true } },
        },
      }),
      cardsFor(this.prisma, [userId]),
    ]);
    if (!row || !cards.has(userId) || (!isMe && profile?.publicRecentActivities === false)) throw notFound;
    const reactionRows = await this.prisma.activityReaction.findMany({ where: { activityId }, select: { activityId: true, userId: true, emoji: true } });
    const details = isMe || (profile?.publicSessionDetails ?? true);
    const location = isMe || (details && !!profile?.publicActivityRoutes);
    const photo = isMe || (details && (profile?.publicActivityPhotos ?? true)) ? row.photos[0] : undefined;
    return {
      id: row.id,
      player: cards.get(userId)!,
      activity: photoActivity(row, { details: true, heartRate: isMe, match: isMe || (profile?.publicMatchResults ?? false), summaryOnly: !details }),
      photo: photo ? { id: photo.id, photoId: photo.id, caption: photo.caption, createdAt: photo.createdAt } : null,
      route: location ? friendVisibleRoute(row.route?.polyline) : null,
      // Kilometre times, part of the full session.
      splits: details ? splitsOf(row.metrics) : null,
      // The heat map is location too: shared with the route maps, and only the area of play.
      heatmap: location ? friendVisibleHeatmap(row.typeKey, row.metrics) : null,
      reactions: summariseReactions(reactionRows, user.id).get(activityId) ?? EMPTY_REACTIONS,
    };
  }

  /**
   * A climber's whole trophy room: every achievement, earned or still locked, and every
   * challenge they finished. Open to the athlete and to accepted friends, unless the
   * athlete keeps their recognition private.
   */
  @Get('players/:userId/trophies')
  async trophies(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) {
    const isMe = userId === user.id;
    if (!isMe) {
      if (await isBlockedBetween(this.prisma, user.id, userId)) throw new NotFoundException('Character not found.');
      const [friendship, profile] = await Promise.all([
        this.prisma.friendship.findFirst({ where: { status: 'accepted', OR: [{ requesterId: user.id, addresseeId: userId }, { requesterId: userId, addresseeId: user.id }] }, select: { id: true } }),
        this.prisma.profile.findUnique({ where: { userId }, select: { publicRecognition: true } }),
      ]);
      if (!friendship) throw new NotFoundException('Character not found.');
      if (profile && !profile.publicRecognition) return { visible: false as const };
    }
    const [definitions, unlocked, challenges, character] = await Promise.all([
      this.prisma.achievementDefinition.findMany({ where: { active: true }, orderBy: [{ category: 'asc' }, { xp: 'asc' }] }),
      this.prisma.userAchievement.findMany({ where: { userId }, select: { key: true, unlockedAt: true } }),
      this.prisma.challengeParticipant.findMany({ where: { userId, status: 'completed', completedAt: { not: null } }, orderBy: { completedAt: 'desc' }, select: { challengeId: true, completedAt: true, progress: true, challenge: { select: { title: true, description: true, objective: true, scope: true, startsOn: true, endsOn: true } } } }),
      this.prisma.character.findUnique({
        where: { userId },
        select: {
          raceKey: true, classKey: true, createdAt: true,
          evolutions: { orderBy: { createdAt: 'asc' }, select: { toRaceKey: true, createdAt: true } },
          classes: { orderBy: { selectedAt: 'asc' }, select: { classKey: true, selectedAt: true } },
        },
      }),
    ]);
    const byKey = new Map(unlocked.map((u) => [u.key, u.unlockedAt]));
    // Progression badges: the first time each athlete profile and class was reached. Everyone starts on the first profile.
    const firstReached = (rows: { key: string; at: Date }[]) => {
      const seen = new Map<string, Date>();
      for (const row of rows) if (!seen.has(row.key)) seen.set(row.key, row.at);
      return [...seen].map(([key, at]) => ({ key, at }));
    };
    const badges = character
      ? {
        currentProfile: character.raceKey,
        currentClass: character.classKey,
        profiles: firstReached([{ key: 'human', at: character.createdAt }, ...character.evolutions.map((e) => ({ key: e.toRaceKey, at: e.createdAt })), { key: character.raceKey, at: character.createdAt }]),
        classes: firstReached([...character.classes.map((c) => ({ key: c.classKey, at: c.selectedAt })), ...(character.classKey ? [{ key: character.classKey, at: character.createdAt }] : [])]),
      }
      : null;
    return {
      visible: true as const,
      badges,
      achievements: definitions.map((d) => ({ key: d.key, title: d.title, description: d.description, category: d.category, icon: d.icon, xp: d.xp, unlockedAt: byKey.get(d.key) ?? null })),
      challenges: challenges.map((c) => ({ id: c.challengeId, title: c.challenge.title, description: c.challenge.description, kind: challengeKind(c.challenge.objective), scope: c.challenge.scope, startsOn: c.challenge.startsOn, endsOn: c.challenge.endsOn, completedAt: c.completedAt!, objective: c.challenge.objective, progress: c.progress })),
    };
  }

  private async publicSummary(
    userId: string,
    viewerId: string,
    friendship: { createdAt: Date; respondedAt: Date | null } | null,
    utcOffsetMinutes: number,
    memberSince: Date,
    disciplines: { disciplineKey: string; isPrimary: boolean }[],
    evolutions: { toRaceKey: string; createdAt: Date }[],
    ranks: { rankKey: string; achievedAt: Date; revokedAt: Date | null }[],
    visibility: { activity: boolean; recognition: boolean; records: boolean; photos: boolean; recentActivities: boolean; matches: boolean; details: boolean },
  ) {
    const today = localDateFor(new Date(), utcOffsetMinutes);
    const start = new Date(Date.now() - 27 * 86_400_000);
    const startDate = localDateFor(start, utcOffsetMinutes);
    const activityWhere = { userId, status: 'accepted' as const, deletedAt: null, category: { in: ['fitness', 'sport'] }, localDate: { gte: startDate, lte: today } };

    const photoWhere = { userId, activity: { status: 'accepted' as const, deletedAt: null, ...photoCapable } };
    const [sessions, days, disciplineCounts, achievements, records, eventPhotos, photoCount, viewerFriends, targetFriends, attributeStates, shelf, shelfChallenges, achievementCount, challengeCount, achievementTotal, recentRows, duels] = await Promise.all([
      this.prisma.activity.aggregate({ where: activityWhere, _count: { _all: true }, _sum: { durationSec: true } }),
      this.prisma.activity.groupBy({ by: ['localDate'], where: activityWhere, _count: { _all: true } }),
      this.prisma.activity.groupBy({ by: ['disciplineKey'], where: { ...activityWhere, disciplineKey: { not: null } }, _count: { _all: true }, orderBy: { _count: { disciplineKey: 'desc' } }, take: 5 }),
      this.prisma.userAchievement.findMany({ where: { userId }, orderBy: { unlockedAt: 'desc' }, take: 3, include: { achievement: { select: { title: true, description: true, icon: true } } } }),
      this.prisma.recordEntry.findMany({ where: { userId, isRecord: true }, orderBy: { achievedAt: 'desc' }, take: 3, select: { label: true, value: true, unit: true, achievedAt: true } }),
      visibility.photos ? this.prisma.activityPhoto.findMany({ where: photoWhere, orderBy: { createdAt: 'desc' }, take: 60, select: { id: true, caption: true, createdAt: true, activity: { select: { id: true, typeKey: true, startedAt: true, localDate: true, durationSec: true, metrics: true, source: true, sourceApp: true, sourceDevice: true, sets: { orderBy: { position: 'asc' }, select: { exerciseKey: true, reps: true, weightKg: true, holdSec: true, distanceM: true, calories: true, style: true, isWarmup: true } } } } } }) : Promise.resolve([]),
      visibility.photos ? this.prisma.activityPhoto.count({ where: photoWhere }) : Promise.resolve(0),
      friendIds(this.prisma, viewerId),
      friendIds(this.prisma, userId),
      this.prisma.attributeState.findMany({ where: { userId, layer: { in: ['core', 'lifestyle', 'mind'] } }, select: { attributeKey: true, current: true } }),
      visibility.recognition ? this.prisma.userAchievement.findMany({ where: { userId, achievement: { active: true } }, orderBy: { unlockedAt: 'desc' }, take: 8, select: { key: true, unlockedAt: true, achievement: { select: { title: true, category: true, icon: true } } } }) : Promise.resolve([]),
      visibility.recognition ? this.prisma.challengeParticipant.findMany({ where: { userId, status: 'completed', completedAt: { not: null } }, orderBy: { completedAt: 'desc' }, take: 8, select: { challengeId: true, completedAt: true, challenge: { select: { title: true, objective: true } } } }) : Promise.resolve([]),
      // Earned trophies counted as the trophy room shows them: a tiered ladder is one, from its first tier.
      visibility.recognition ? earnedTrophyTiles(this.prisma, userId) : Promise.resolve(0),
      visibility.recognition ? this.prisma.challengeParticipant.count({ where: { userId, status: 'completed', completedAt: { not: null } } }) : Promise.resolve(0),
      visibility.recognition ? trophyTileTotal(this.prisma) : Promise.resolve(0),
      // Recent events, newest first. Notes and imported raw data are never selected.
      visibility.recentActivities ? this.prisma.activity.findMany({
        where: { userId, status: 'accepted', deletedAt: null, category: { in: ['fitness', 'sport'] } },
        orderBy: { startedAt: 'desc' },
        take: 20,
        select: {
          id: true, typeKey: true, startedAt: true, localDate: true, durationSec: true, metrics: true, source: true, sourceApp: true, sourceDevice: true,
          sets: { orderBy: { position: 'asc' }, select: { exerciseKey: true, reps: true, weightKg: true, holdSec: true, distanceM: true, calories: true, style: true, isWarmup: true } },
          photos: visibility.photos ? { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, caption: true, createdAt: true } } : false,
        },
      }) : Promise.resolve([]),
      // Every finished duel, for the win-loss-draw record against other athletes. A draw is a null winner.
      visibility.recognition ? this.prisma.rivalry.findMany({ where: { status: 'completed', OR: [{ challengerId: userId }, { opponentId: userId }] }, select: { winnerId: true } }) : Promise.resolve([]),
    ]);

    // Kudos on every session shown here, for counts and the viewer's own reaction.
    const shownIds = [...new Set([...recentRows.map((row) => row.id), ...eventPhotos.map((photo) => photo.activity.id)])];
    const reactions = summariseReactions(
      shownIds.length ? await this.prisma.activityReaction.findMany({ where: { activityId: { in: shownIds } }, select: { activityId: true, userId: true, emoji: true } }) : [],
      viewerId,
    );

    const countByKey = new Map(disciplineCounts.map((item) => [item.disciplineKey ?? '', item._count._all]));
    const publicDisciplines = disciplines.map((item) => ({
      key: item.disciplineKey,
      name: getDiscipline(item.disciplineKey)?.name ?? item.disciplineKey,
      sessions: countByKey.get(item.disciplineKey) ?? 0,
      primary: item.isPrimary,
    }));
    for (const item of disciplineCounts) {
      if (!item.disciplineKey || publicDisciplines.some((discipline) => discipline.key === item.disciplineKey)) continue;
      publicDisciplines.push({ key: item.disciplineKey, name: getDiscipline(item.disciplineKey)?.name ?? item.disciplineKey, sessions: item._count._all, primary: false });
    }

    const recentRecognition = [
      ...achievements.map((item) => ({ kind: 'achievement' as const, title: item.achievement.title, detail: item.achievement.description, icon: item.achievement.icon, at: item.unlockedAt })),
      ...evolutions.slice(-3).reverse().map((item) => ({ kind: 'evolution' as const, title: getRace(item.toRaceKey)?.name ?? item.toRaceKey, detail: 'Evolution reached', icon: 'sparkle', at: item.createdAt })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 4);

    const timeline = [
      { kind: 'joined' as const, title: 'Joined Ascensis', detail: 'The first step of the ascent', at: memberSince },
      ...achievements.map((item) => ({ kind: 'achievement' as const, title: item.achievement.title, detail: 'Achievement unlocked', at: item.unlockedAt })),
      ...ranks.filter((item) => !item.revokedAt).map((item) => ({ kind: 'rank' as const, title: getRank(item.rankKey)?.name ?? item.rankKey, detail: 'Rank earned', at: item.achievedAt })),
      ...evolutions.map((item) => ({ kind: 'evolution' as const, title: getRace(item.toRaceKey)?.name ?? item.toRaceKey, detail: 'Evolution reached', at: item.createdAt })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 6);

    const activity = visibility.activity ? {
      activeDays: days.length,
      sessions: sessions._count._all,
      trainingMinutes: Math.round((sessions._sum.durationSec ?? 0) / 60),
      disciplines: publicDisciplines.slice(0, 5),
    } : null;

    // Every trait: physical, then lifestyle, then mind; each group strongest first, unassessed ones after in catalog order.
    const currentByKey = new Map(attributeStates.map((item) => [item.attributeKey, item.current]));
    const ranked = <L extends 'core' | 'lifestyle' | 'mind'>(defs: readonly { key: string; name: string }[], layer: L) => defs
      .map((def, order) => ({ key: def.key, name: def.name, layer, current: currentByKey.get(def.key) ?? null, order }))
      .sort((a, b) => (b.current ?? -1) - (a.current ?? -1) || a.order - b.order)
      .map(({ order: _order, ...item }) => item);
    const topAttributes = [...ranked(CORE_ATTRIBUTES, 'core'), ...ranked(LIFESTYLE_ATTRIBUTES, 'lifestyle'), ...ranked(MIND_ATTRIBUTES, 'mind')];

    return {
      memberSince,
      topAttributes,
      friendSince: friendship ? friendship.respondedAt ?? friendship.createdAt : null,
      windowDays: 28,
      activity,
      recognition: visibility.recognition ? recentRecognition : null,
      records: visibility.records ? records : null,
      photos: visibility.photos ? eventPhotos.map((photo) => ({ ...photo, photoId: photo.id, activityId: photo.activity.id, reactions: reactions.get(photo.activity.id) ?? EMPTY_REACTIONS, activity: photoActivity(photo.activity, { details: viewerId === userId || visibility.activity, heartRate: viewerId === userId, match: viewerId === userId || visibility.matches }) })) : null,
      timeline: visibility.recognition ? timeline : null,
      recentActivities: visibility.recentActivities
        ? recentRows.map((row) => ({
          id: row.id,
          activity: photoActivity(row, { details: true, heartRate: viewerId === userId, match: viewerId === userId || visibility.matches, summaryOnly: !visibility.details }),
          reactions: reactions.get(row.id) ?? EMPTY_REACTIONS,
          photo: 'photos' in row && Array.isArray(row.photos) && row.photos[0] ? { id: row.photos[0].id, photoId: row.photos[0].id, caption: row.photos[0].caption, createdAt: row.photos[0].createdAt } : null,
        }))
        : null,
      photoCount: visibility.photos ? photoCount : null,
      // The front shelf of the trophy room: the latest medals of either kind.
      trophies: visibility.recognition ? {
        earned: achievementCount + challengeCount,
        achievementsTotal: achievementTotal,
        recent: [
          ...shelf.map((item) => ({ kind: 'achievement' as const, id: item.key, title: item.achievement.title, category: item.achievement.category, icon: item.achievement.icon, at: item.unlockedAt })),
          ...shelfChallenges.map((item) => ({ kind: 'challenge' as const, id: item.challengeId, title: item.challenge.title, category: challengeKind(item.challenge.objective), icon: 'flag', at: item.completedAt! })),
        ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 8),
      } : null,
      // Lifetime duel record against other athletes; null when recognition is private.
      duelRecord: visibility.recognition ? {
        won: duels.filter((d) => d.winnerId === userId).length,
        lost: duels.filter((d) => d.winnerId !== null && d.winnerId !== userId).length,
        drawn: duels.filter((d) => d.winnerId === null).length,
      } : null,
      friendCount: targetFriends.length,
      mutualFriends: viewerId === userId ? 0 : new Set(viewerFriends.filter((id) => targetFriends.includes(id))).size,
    };
  }

  @Get('friends')
  async list(@CurrentUser() user: AuthUser) {
    const now = new Date();
    const rows = (await this.prisma.friendship.findMany({ where: { OR: [{ requesterId: user.id }, { addresseeId: user.id }] }, orderBy: { createdAt: 'desc' } }))
      .map((r) => ({ ...r, status: viewedStatus(r, user.id, now) }))
      .filter((r) => r.status !== null);
    const others = rows.map((r) => (r.requesterId === user.id ? r.addresseeId : r.requesterId));
    const cards = await cardsFor(this.prisma, others);
    const view = rows
      .map((r) => {
        const otherId = r.requesterId === user.id ? r.addresseeId : r.requesterId;
        const card = cards.get(otherId);
        // Pending requests, sent or received, show the portrait: the photo comes with acceptance.
        return { id: r.id, status: r.status, outgoing: r.requesterId === user.id, since: r.respondedAt ?? r.createdAt, player: card && r.status !== 'accepted' ? withoutPhoto(card) : card };
      })
      .filter((r) => r.player);
    return { friends: view.filter((r) => r.status === 'accepted'), incoming: view.filter((r) => r.status === 'pending' && !r.outgoing), outgoing: view.filter((r) => r.status === 'pending' && r.outgoing) };
  }

  @Post('friends/requests')
  async request(@CurrentUser() user: AuthUser, @Body(new ZodPipe(requestSchema)) body: z.infer<typeof requestSchema>) {
    if (body.userId === user.id) throw new BadRequestException('You cannot befriend yourself.');
    const [target, me] = await Promise.all([
      this.prisma.character.findUnique({ where: { userId: body.userId }, select: { name: true } }),
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true } }),
    ]);
    if (!target) throw new NotFoundException('Character not found.');
    if (!me) throw new ConflictException('Create your character first.');
    await assertNotBlocked(this.prisma, user.id, body.userId, 'Character not found.');

    const existing = await this.prisma.friendship.findFirst({ where: { OR: [{ requesterId: user.id, addresseeId: body.userId }, { requesterId: body.userId, addresseeId: user.id }] } });
    if (existing?.status === 'accepted') throw new ConflictException('You are already friends.');
    if (existing && quietlyDeclined(existing, user.id)) {
      if (!existing.withdrawn) throw new ConflictException('You have already sent a request.');
      // Sent again after cancelling: it shows as sent once more, without reaching the athlete who declined.
      await this.prisma.friendship.update({ where: { id: existing.id }, data: { withdrawn: false } });
      return { status: 'pending' };
    }
    if (existing?.status === 'pending') {
      if (existing.requesterId === user.id) throw new ConflictException('You have already sent a request.');
      // They asked first: asking back is accepting.
      await this.prisma.friendship.update({ where: { id: existing.id }, data: { status: 'accepted', respondedAt: new Date() } });
      await this.tellAccepted(existing.requesterId, user.id, me.name);
      return { status: 'accepted' };
    }
    // A decline from longer ago than the cooldown, or one this athlete gave: start afresh.
    if (existing) await this.prisma.friendship.delete({ where: { id: existing.id } });
    await this.prisma.friendship.create({ data: { requesterId: user.id, addresseeId: body.userId } });
    const pending = await this.notifications.create([{ userId: body.userId, category: 'social', title: 'Friend request', body: `${me.name} wants to climb alongside you.`, data: { screen: 'friends' }, actorId: user.id }]);
    void this.notifications.push(pending);
    return { status: 'pending' };
  }

  @HttpCode(200)
  @Post('friends/requests/:id/:decision')
  async respond(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('decision') decision: string) {
    if (decision !== 'accept' && decision !== 'decline') throw new NotFoundException();
    // Only the person the request was sent to can answer it.
    const request = await this.prisma.friendship.findFirst({ where: { id, addresseeId: user.id, status: 'pending' } });
    if (!request) throw new NotFoundException('Request not found.');
    await this.prisma.friendship.update({ where: { id }, data: { status: decision === 'accept' ? 'accepted' : 'declined', respondedAt: new Date() } });
    if (decision === 'accept') {
      const me = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true } });
      await this.tellAccepted(request.requesterId, user.id, me?.name ?? 'Your friend');
    }
    // A decline is never announced: the sender keeps seeing a pending request (see quietlyDeclined).
    return { status: decision === 'accept' ? 'accepted' : 'declined' };
  }

  /** Let the athlete who asked know they have a new friend. */
  private async tellAccepted(requesterId: string, accepterId: string, name: string): Promise<void> {
    const pending = await this.notifications.create([{ userId: requesterId, category: 'social', title: 'Friend request accepted', body: `${name} accepted your friend request. You can now start a rivalry or a challenge together.`, data: { screen: 'friends' }, actorId: accepterId }]);
    void this.notifications.push(pending);
  }

  @HttpCode(204)
  @Delete('friends/:userId')
  async remove(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string): Promise<void> {
    // Unfriend, or cancel a request. A declined request is only hidden from its sender, so cancelling
    // and asking again cannot reset the cooldown or send another notification.
    await this.prisma.$transaction([
      this.prisma.friendship.updateMany({ where: { status: 'declined', requesterId: user.id, addresseeId: userId }, data: { withdrawn: true } }),
      this.prisma.friendship.deleteMany({ where: { status: { not: 'declined' }, OR: [{ requesterId: user.id, addresseeId: userId }, { requesterId: userId, addresseeId: user.id }] } }),
    ]);
  }

  /** Internal helper exposed for other controllers. */
  friendIds(userId: string): Promise<string[]> {
    return friendIds(this.prisma, userId);
  }
}
