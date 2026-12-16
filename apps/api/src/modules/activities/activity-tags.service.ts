import { getActivityType } from '@ascensis/engine';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import type { Activity } from '../../generated/prisma/client.js';
import { isBlockedBetween } from '../moderation/safety.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { cardsFor, friendIds } from '../social/players.js';
import type { CreateActivityDto } from './activities.schemas.js';
import { ActivitiesService } from './activities.service.js';

export const MAX_TAGS = 10;

/**
 * What a tagged friend's copy keeps from the original. Numbers that describe
 * the shared session stay; anything about the tagger's own body (heart rate,
 * effort, power, steps) does not, and notes are never copied.
 */
const SHARED_METRICS = ['distanceKm', 'elevationGainM', 'splitsSecPerKm', 'label', 'rounds'] as const;

/** Headline numbers for a tag invitation; never health data. */
function preview(a: { typeKey: string; startedAt: Date; durationSec: number; metrics: unknown; _count?: { sets: number } }) {
  const m = (a.metrics ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  return {
    typeKey: a.typeKey,
    typeName: getActivityType(a.typeKey)?.name ?? a.typeKey,
    startedAt: a.startedAt,
    durationSec: a.durationSec,
    distanceKm: n(m.distanceKm),
    label: typeof m.label === 'string' ? m.label : null,
    sets: a._count?.sets ?? null,
  };
}

@Injectable()
export class ActivityTagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activities: ActivitiesService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Checked before the session is saved, so a bad tag never leaves a log
   * behind. Only workouts and sports, and only accepted friends.
   */
  async assertTaggable(userId: string, typeKey: string, ids: readonly string[]): Promise<string[]> {
    const unique = [...new Set(ids)].filter((id) => id !== userId);
    if (unique.length === 0) return [];
    if (!getActivityType(typeKey)?.isTraining) throw new BadRequestException('Only workouts and sports can be shared with friends.');
    const friends = new Set(await friendIds(this.prisma, userId));
    for (const id of unique) {
      if (!friends.has(id) || (await isBlockedBetween(this.prisma, userId, id))) throw new BadRequestException('You can only tag your friends.');
    }
    return unique;
  }

  /** Tag friends on a stored session and let each of them know. */
  async tag(userId: string, activity: Activity, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.prisma.activityTag.createMany({ data: ids.map((taggedUserId) => ({ activityId: activity.id, taggerId: userId, taggedUserId })), skipDuplicates: true });
    const me = await this.prisma.character.findUnique({ where: { userId }, select: { name: true } });
    const typeName = getActivityType(activity.typeKey)?.name ?? 'a workout';
    const pending = await this.notifications.create(ids.map((taggedUserId) => ({
      userId: taggedUserId,
      category: 'social' as const,
      title: 'You were tagged in a workout',
      body: `${me?.name ?? 'A friend'} trained ${typeName.toLowerCase()} with you. Add it to your log?`,
      data: { screen: 'activity-tags' },
      actorId: userId,
    })));
    void this.notifications.push(pending);
  }

  /** Sessions friends tagged you in that are waiting for an answer. */
  async incoming(userId: string) {
    const tags = await this.prisma.activityTag.findMany({
      where: { taggedUserId: userId, status: 'pending', activity: { deletedAt: null, status: 'accepted' } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, createdAt: true, taggerId: true, activity: { select: { typeKey: true, startedAt: true, durationSec: true, metrics: true, _count: { select: { sets: true } } } } },
    });
    // A tag from someone who is no longer a friend, or who is blocked, quietly drops out.
    const friends = new Set(await friendIds(this.prisma, userId));
    const visible = tags.filter((t) => friends.has(t.taggerId));
    const cards = await cardsFor(this.prisma, visible.map((t) => t.taggerId));
    return {
      items: visible
        .filter((t) => cards.has(t.taggerId))
        .map((t) => ({ id: t.id, createdAt: t.createdAt, from: cards.get(t.taggerId)!, activity: preview(t.activity) })),
    };
  }

  /**
   * Accept a tag: the session is logged again as the friend's own activity, a
   * normal manual log they can edit or delete like any other.
   */
  async accept(userId: string, tagId: string) {
    const tag = await this.prisma.activityTag.findFirst({
      where: { id: tagId, taggedUserId: userId, status: 'pending', activity: { deletedAt: null, status: 'accepted' } },
      include: { activity: { include: { sets: { orderBy: { position: 'asc' } } } } },
    });
    if (!tag || !(await friendIds(this.prisma, userId)).includes(tag.taggerId)) throw new NotFoundException('Tag not found.');

    // Claim it first, so two taps never log the session twice.
    const claimed = await this.prisma.activityTag.updateMany({ where: { id: tagId, status: 'pending' }, data: { status: 'accepted', respondedAt: new Date() } });
    if (claimed.count === 0) throw new NotFoundException('Tag not found.');

    const source = tag.activity;
    const stored = (source.metrics ?? {}) as Record<string, unknown>;
    const metrics: Record<string, unknown> = {};
    for (const key of SHARED_METRICS) if (stored[key] !== undefined && stored[key] !== null) metrics[key] = stored[key];
    // A shared BJJ class keeps what was the same for both (gi, class, technique). Rolls are each athlete's own.
    const bjj = stored.bjj as { gi?: unknown; kind?: unknown; technique?: unknown } | undefined;
    if (bjj && typeof bjj === 'object') metrics.bjj = { gi: bjj.gi ?? null, kind: bjj.kind ?? null, technique: bjj.technique ?? null };
    if (source.typeKey === 'bjj') delete metrics.rounds;
    if (source.sets.length) {
      metrics.sets = source.sets.filter((s) => !s.fromWod).map((s) => ({ exerciseKey: s.exerciseKey, reps: s.reps, weightKg: s.weightKg, holdSec: s.holdSec, restSec: s.restSec, distanceM: s.distanceM, calories: s.calories, style: s.style, tempo: s.tempo, percent1rm: s.percent1rm, heightCm: s.heightCm, complex: s.complex, isWarmup: s.isWarmup }));
    }
    const dto: CreateActivityDto = {
      typeKey: source.typeKey,
      startedAt: source.startedAt.toISOString(),
      durationSec: source.durationSec,
      metrics: metrics as CreateActivityDto['metrics'],
      notes: null,
      // A friend's copy is added from a tag, not recorded on their phone.
      live: false,
      force: false,
      indoor: source.indoor,
      assisted: source.assisted,
    };

    let result: Awaited<ReturnType<ActivitiesService['create']>>;
    try {
      result = await this.activities.create(userId, dto);
    } catch (error) {
      await this.prisma.activityTag.update({ where: { id: tagId }, data: { status: 'pending', respondedAt: null } });
      if (error instanceof ConflictException) throw new ConflictException({ message: 'It looks like you already logged this session.', code: 'already_logged' });
      throw error;
    }
    await this.prisma.activityTag.update({ where: { id: tagId }, data: { copyActivityId: result.activity.id } });

    const me = await this.prisma.character.findUnique({ where: { userId }, select: { name: true } });
    const pending = await this.notifications.create([{
      userId: tag.taggerId,
      category: 'social',
      title: 'Workout shared',
      body: `${me?.name ?? 'Your friend'} added your ${(getActivityType(source.typeKey)?.name ?? 'session').toLowerCase()} to their log.`,
      data: { screen: 'activity', activityId: source.id },
      actorId: userId,
    }]);
    void this.notifications.push(pending);
    return { ...result, tagId };
  }

  async decline(userId: string, tagId: string) {
    const declined = await this.prisma.activityTag.updateMany({ where: { id: tagId, taggedUserId: userId, status: 'pending' }, data: { status: 'declined', respondedAt: new Date() } });
    if (declined.count === 0) throw new NotFoundException('Tag not found.');
    return { status: 'declined' as const };
  }

  /**
   * Who trained together, for the activity screen: on your own session, the
   * friends you tagged and their answer; on a copy, who tagged you.
   */
  async forActivity(userId: string, activityId: string) {
    const [tags, origin] = await Promise.all([
      this.prisma.activityTag.findMany({ where: { activityId, taggerId: userId }, orderBy: { createdAt: 'asc' }, select: { taggedUserId: true, status: true } }),
      this.prisma.activityTag.findFirst({ where: { copyActivityId: activityId, taggedUserId: userId }, select: { taggerId: true } }),
    ]);
    const cards = await cardsFor(this.prisma, [...tags.map((t) => t.taggedUserId), ...(origin ? [origin.taggerId] : [])]);
    return {
      taggedFriends: tags.filter((t) => cards.has(t.taggedUserId)).map((t) => ({ player: cards.get(t.taggedUserId)!, status: t.status })),
      taggedBy: origin ? cards.get(origin.taggerId) ?? null : null,
    };
  }
}
