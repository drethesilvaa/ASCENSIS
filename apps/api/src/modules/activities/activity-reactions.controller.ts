import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { getActivityType } from '@ascensis/engine';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { isBlockedBetween } from '../moderation/safety.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { hiddenFromMinor } from '../social/guild-rules.js';
import { cardsFor } from '../social/players.js';
import { REACTION_EMOJI, summariseReactions, EMPTY_REACTIONS } from './reactions.js';
import { photoCapable } from './photo-types.js';
import { PHOTO_CATEGORIES } from '@ascensis/engine';

const reactionSchema = z.object({ emoji: z.enum(REACTION_EMOJI) });

/** Kudos: friends and guild mates react to each other's sessions with one emoji each. */
@Controller('activities')
export class ActivityReactionsController {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  /**
   * A session a friend may react to: a workout or sport they can already see
   * on the athlete's profile, through recent activities or an event photo.
   */
  private async reactable(viewerId: string, activityId: string) {
    const activity = await this.prisma.activity.findFirst({
      where: { id: activityId, deletedAt: null, status: 'accepted', ...photoCapable },
      select: { id: true, userId: true, typeKey: true, category: true, _count: { select: { photos: true } } },
    });
    if (!activity || activity.userId === viewerId) throw new NotFoundException('Activity not found.');
    const [friendship, profile, sharedGuild] = await Promise.all([
      this.prisma.friendship.findFirst({ where: { status: 'accepted', OR: [{ requesterId: viewerId, addresseeId: activity.userId }, { requesterId: activity.userId, addresseeId: viewerId }] }, select: { id: true } }),
      this.prisma.profile.findUnique({ where: { userId: activity.userId }, select: { publicRecentActivities: true, publicActivityPhotos: true, guildFeedVisible: true, publicSessionDetails: true } }),
      this.prisma.guildMember.findFirst({ where: { userId: viewerId, guild: { members: { some: { userId: activity.userId } } } }, select: { guildId: true } }),
    ]);
    // A meal or recovery session is only seen through its photo, never in recent activities or the guild feed.
    const photoOnly = !(PHOTO_CATEGORIES as readonly string[]).includes(activity.category);
    const viaPhoto = !!profile?.publicActivityPhotos && profile.publicSessionDetails && activity._count.photos > 0;
    const friendVisible = !!friendship && (photoOnly ? viaPhoto : profile?.publicRecentActivities || viaPhoto);
    // Guild mates see (and can react to) a member's sessions in the guild feed, unless the member turned that off.
    const guildVisible = !photoOnly && !!sharedGuild && !!profile?.guildFeedVisible && (await hiddenFromMinor(this.prisma, viewerId, [activity.userId])).size === 0;
    if ((!friendVisible && !guildVisible) || (await isBlockedBetween(this.prisma, viewerId, activity.userId))) throw new NotFoundException('Activity not found.');
    return activity;
  }

  private async summary(activityId: string, viewerId: string) {
    const rows = await this.prisma.activityReaction.findMany({ where: { activityId }, select: { activityId: true, userId: true, emoji: true } });
    return summariseReactions(rows, viewerId).get(activityId) ?? EMPTY_REACTIONS;
  }

  /** Who reacted to one of your own sessions. */
  @Get(':id/reactions')
  async list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const own = await this.prisma.activity.findFirst({ where: { id, userId: user.id, deletedAt: null }, select: { id: true } });
    if (!own) await this.reactable(user.id, id);
    const rows = await this.prisma.activityReaction.findMany({ where: { activityId: id }, orderBy: { createdAt: 'desc' }, select: { userId: true, emoji: true, createdAt: true } });
    const cards = await cardsFor(this.prisma, rows.map((r) => r.userId));
    return {
      emoji: REACTION_EMOJI,
      summary: summariseReactions(rows.map((r) => ({ ...r, activityId: id })), user.id).get(id) ?? EMPTY_REACTIONS,
      items: rows.filter((r) => cards.has(r.userId)).map((r) => ({ emoji: r.emoji, at: r.createdAt, player: cards.get(r.userId)! })),
    };
  }

  /** Give or change your reaction. The athlete hears about it the first time only. */
  @Put(':id/reaction')
  async react(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reactionSchema)) body: z.infer<typeof reactionSchema>) {
    const activity = await this.reactable(user.id, id);
    const before = await this.prisma.activityReaction.findUnique({ where: { activityId_userId: { activityId: id, userId: user.id } }, select: { emoji: true } });
    await this.prisma.activityReaction.upsert({
      where: { activityId_userId: { activityId: id, userId: user.id } },
      create: { activityId: id, userId: user.id, emoji: body.emoji },
      update: { emoji: body.emoji },
    });
    if (!before) {
      const me = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true } });
      const what = (getActivityType(activity.typeKey)?.name ?? 'session').toLowerCase();
      const pending = await this.notifications.create([{
        userId: activity.userId,
        category: 'social',
        title: body.emoji === '👏' ? 'Kudos' : `${body.emoji} on your ${what}`,
        body: `${me?.name ?? 'A friend'} reacted ${body.emoji} to your ${what}.`,
        data: { screen: 'activity', activityId: id },
        actorId: user.id,
        // More reactions on the same workout wait in the inbox while the first push is unread.
        group: `kudos:${id}`,
      }]);
      void this.notifications.push(pending);
    }
    return { reactions: await this.summary(id, user.id) };
  }

  @HttpCode(200)
  @Delete(':id/reaction')
  async unreact(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.reactable(user.id, id);
    await this.prisma.activityReaction.deleteMany({ where: { activityId: id, userId: user.id } });
    return { reactions: await this.summary(id, user.id) };
  }
}

