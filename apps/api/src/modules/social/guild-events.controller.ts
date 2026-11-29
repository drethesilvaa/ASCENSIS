import { getActivityType, GUILD_REWARDS } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { hiddenFromMinor, logGuild } from './guild-rules.js';
import { cardsFor } from './players.js';

const DAY = 86_400_000;

const createSchema = z.object({
  title: z.string().trim().min(3).max(60),
  typeKey: z.string().max(40).refine((k) => !!getActivityType(k), 'Unknown activity type.').nullable().default(null),
  startsAt: z.iso.datetime({ offset: true }),
  durationMin: z.number().int().min(10).max(480),
  location: z.string().trim().max(80).default(''),
  note: z.string().trim().max(280).default(''),
});

/**
 * Group sessions: a leader or officer plans a run, a class or a match; members
 * say they are going. Everyone who goes and logs a matching session in the
 * window gets a small bonus, once at least two of them did: training together
 * is the point. Location is free text the guild chooses to share with itself.
 */
@Feature('guilds')
@Controller('guilds')
export class GuildEventsController {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  private async member(userId: string, guildId: string) {
    const m = await this.prisma.guildMember.findFirst({ where: { userId, guildId } });
    if (!m) throw new NotFoundException('Guild not found.');
    return m;
  }

  @Post(':id/events')
  async create(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    const me = await this.member(user.id, id);
    if (me.role === 'member') throw new ForbiddenException('Leaders and officers plan group sessions.');
    const startsAt = new Date(body.startsAt);
    if (startsAt.getTime() < Date.now() - 3_600_000) throw new BadRequestException('Pick a time that has not passed.');
    if (startsAt.getTime() > Date.now() + 60 * DAY) throw new BadRequestException('Plan at most two months ahead.');
    const event = await this.prisma.guildEvent.create({
      data: { guildId: id, createdById: user.id, title: body.title, typeKey: body.typeKey, startsAt, durationMin: body.durationMin, location: body.location, note: body.note, rsvps: { create: { userId: user.id } } },
    });
    await logGuild(this.prisma, id, 'event', { eventId: event.id, title: event.title, startsAt: event.startsAt.toISOString() }, user.id);
    const [guild, members, character] = await Promise.all([
      this.prisma.guild.findUniqueOrThrow({ where: { id }, select: { name: true } }),
      this.prisma.guildMember.findMany({ where: { guildId: id, userId: { not: user.id } }, select: { userId: true } }),
      this.prisma.character.findUniqueOrThrow({ where: { userId: user.id }, select: { name: true } }),
    ]);
    void this.notifications.push(await this.notifications.create(members.map((m) => ({
      userId: m.userId, category: 'social' as const, title: `${guild.name}: ${event.title}`, body: `${character.name} planned a group session. Tap to say you're going.`, data: { screen: 'guild', guildId: id, tab: 'events' }, actorId: user.id,
    }))));
    return this.list(user, id);
  }

  /** Upcoming sessions and the last week's, for members. */
  @Get(':id/events')
  async list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const me = await this.member(user.id, id);
    const rows = await this.prisma.guildEvent.findMany({
      where: { guildId: id, cancelledAt: null, startsAt: { gte: new Date(Date.now() - 7 * DAY) } },
      orderBy: { startsAt: 'asc' },
      include: { rsvps: { orderBy: { createdAt: 'asc' }, select: { userId: true } } },
    });
    const people = [...new Set(rows.flatMap((r) => r.rsvps.map((x) => x.userId)))];
    const [cards, hidden] = await Promise.all([cardsFor(this.prisma, people), hiddenFromMinor(this.prisma, user.id, people)]);
    const now = Date.now();
    const view = (e: (typeof rows)[number]) => {
      const going = e.rsvps.map((r) => r.userId).filter((u) => !hidden.has(u));
      return {
        id: e.id, title: e.title, typeKey: e.typeKey, typeName: e.typeKey ? (getActivityType(e.typeKey)?.name ?? e.typeKey) : null,
        startsAt: e.startsAt, durationMin: e.durationMin, location: e.location, note: e.note,
        going: going.length, imGoing: e.rsvps.some((r) => r.userId === user.id),
        attendees: going.slice(0, 12).flatMap((u) => (cards.get(u) ? [cards.get(u)!] : [])),
        canCancel: e.createdById === user.id || me.role !== 'member',
        past: e.startsAt.getTime() + e.durationMin * 60_000 < now,
      };
    };
    return {
      canCreate: me.role !== 'member',
      bonusXp: GUILD_REWARDS.groupSession,
      upcoming: rows.filter((e) => e.startsAt.getTime() + e.durationMin * 60_000 >= now).map(view),
      recent: rows.filter((e) => e.startsAt.getTime() + e.durationMin * 60_000 < now).reverse().map(view),
    };
  }

  private async event(eventId: string) {
    const e = await this.prisma.guildEvent.findUnique({ where: { id: eventId } });
    if (!e || e.cancelledAt) throw new NotFoundException('Session not found.');
    return e;
  }

  @Put('events/:eventId/rsvp')
  async rsvp(@CurrentUser() user: AuthUser, @Param('eventId', ParseUUIDPipe) eventId: string) {
    const e = await this.event(eventId);
    await this.member(user.id, e.guildId);
    if (e.startsAt.getTime() + e.durationMin * 60_000 < Date.now()) throw new BadRequestException('This session is over.');
    await this.prisma.guildEventRsvp.upsert({ where: { eventId_userId: { eventId, userId: user.id } }, create: { eventId, userId: user.id }, update: {} });
    return this.list(user, e.guildId);
  }

  @Delete('events/:eventId/rsvp')
  async unrsvp(@CurrentUser() user: AuthUser, @Param('eventId', ParseUUIDPipe) eventId: string) {
    const e = await this.event(eventId);
    await this.member(user.id, e.guildId);
    await this.prisma.guildEventRsvp.deleteMany({ where: { eventId, userId: user.id } });
    return this.list(user, e.guildId);
  }

  @HttpCode(204)
  @Delete('events/:eventId')
  async cancel(@CurrentUser() user: AuthUser, @Param('eventId', ParseUUIDPipe) eventId: string): Promise<void> {
    const e = await this.event(eventId);
    const me = await this.member(user.id, e.guildId);
    if (e.createdById !== user.id && me.role === 'member') throw new ForbiddenException('Only whoever planned it, or a leader or officer, can cancel a session.');
    await this.prisma.guildEvent.update({ where: { id: eventId }, data: { cancelledAt: new Date() } });
    const going = await this.prisma.guildEventRsvp.findMany({ where: { eventId, userId: { not: user.id } }, select: { userId: true } });
    void this.notifications.push(await this.notifications.create(going.map((g) => ({ userId: g.userId, category: 'social' as const, title: 'Session cancelled', body: `${e.title} is off.`, data: { screen: 'guild', guildId: e.guildId, tab: 'events' }, actorId: user.id }))));
  }
}
