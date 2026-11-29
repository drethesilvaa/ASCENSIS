import { addDays, GUILD_DUEL_DAYS, GUILD_MIN_RANKED_MEMBERS, GUILD_REWARDS, guildWeekScore } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { isBlockedBetween } from '../moderation/safety.js';
import { NotificationsService, type NewNotification } from '../notifications/notifications.service.js';
import type { GuildDuel } from '../../generated/prisma/client.js';
import { logGuild, utcToday, weeklyXp } from './guild-rules.js';
import { guildPhotoPath } from '../users/photo.js';

const createSchema = z.object({
  opponentId: z.uuid(),
  durationDays: z.union(GUILD_DUEL_DAYS.map((d) => z.literal(d)) as unknown as [z.ZodLiteral<7>, z.ZodLiteral<14>]).default(7),
});

/** Live scores of a duel: XP each side's members earned in the window (since joining), per member. */
export async function duelScores(db: Tx, duel: Pick<GuildDuel, 'challengerId' | 'opponentId' | 'startsOn' | 'endsOn'>) {
  if (!duel.startsOn || !duel.endsOn) return { challenger: { score: 0, xp: 0, members: 0, contributors: [] as string[] }, opponent: { score: 0, xp: 0, members: 0, contributors: [] as string[] } };
  const xp = await weeklyXp(db, [duel.challengerId, duel.opponentId], { start: duel.startsOn, end: duel.endsOn });
  const side = (guildId: string) => {
    const byMember = xp.get(guildId) ?? new Map<string, number>();
    const total = [...byMember.values()].reduce((s, v) => s + v, 0);
    return { score: guildWeekScore(total, byMember.size), xp: total, members: byMember.size, contributors: [...byMember.entries()].filter(([, v]) => v > 0).map(([u]) => u) };
  };
  return { challenger: side(duel.challengerId), opponent: side(duel.opponentId) };
}

/**
 * Guild duels: one guild challenges another to a week (or two) of training.
 * Scores are XP per member, so size does not decide it. Leaders and officers
 * send, accept and decline; everyone's training counts.
 */
@Feature('guilds')
@Controller('guilds')
export class GuildDuelsController {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  private async manager(userId: string, guildId: string) {
    const m = await this.prisma.guildMember.findFirst({ where: { userId, guildId } });
    if (!m) throw new NotFoundException('Guild not found.');
    if (m.role === 'member') throw new ForbiddenException('Only leaders and officers can manage duels.');
    return m;
  }

  private async notifyGuild(guildId: string, items: Omit<NewNotification, 'userId'>, roles?: ('leader' | 'officer' | 'member')[]): Promise<void> {
    const members = await this.prisma.guildMember.findMany({ where: { guildId, ...(roles ? { role: { in: roles } } : {}) }, select: { userId: true } });
    void this.notifications.push(await this.notifications.create(members.map((m) => ({ ...items, userId: m.userId }))));
  }

  @Post(':id/duels')
  async challenge(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    await this.manager(user.id, id);
    if (body.opponentId === id) throw new BadRequestException('Pick another guild to duel.');
    const [mine, rival] = await Promise.all([
      this.prisma.guild.findUniqueOrThrow({ where: { id }, include: { _count: { select: { members: true } } } }),
      this.prisma.guild.findUnique({ where: { id: body.opponentId }, include: { _count: { select: { members: true } } } }),
    ]);
    if (!rival || (await isBlockedBetween(this.prisma, user.id, rival.leaderId))) throw new NotFoundException('Guild not found.');
    for (const g of [mine, rival]) {
      if (g._count.members < GUILD_MIN_RANKED_MEMBERS) throw new ConflictException(`Both guilds need at least ${GUILD_MIN_RANKED_MEMBERS} members to duel.`);
    }
    const busy = await this.prisma.guildDuel.findFirst({ where: { status: { in: ['pending', 'active'] }, OR: [{ challengerId: { in: [id, rival.id] } }, { opponentId: { in: [id, rival.id] } }] }, select: { challengerId: true, opponentId: true } });
    if (busy) throw new ConflictException(busy.challengerId === id || busy.opponentId === id ? 'Your guild already has a duel open. Finish or cancel it first.' : `${rival.name} already has a duel open.`);
    const duel = await this.prisma.guildDuel.create({ data: { challengerId: id, opponentId: rival.id, createdById: user.id, durationDays: body.durationDays } });
    await this.notifyGuild(rival.id, { category: 'rivalry', title: `${mine.name} challenged your guild`, body: `A ${body.durationDays}-day guild duel, scored as XP per member. Accept or decline.`, data: { screen: 'guild', guildId: rival.id }, actorId: user.id }, ['leader', 'officer']);
    return this.view(duel.id, id);
  }

  @Get(':id/duels')
  async list(@Param('id', ParseUUIDPipe) id: string) {
    if (!(await this.prisma.guild.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Guild not found.');
    const rows = await this.prisma.guildDuel.findMany({ where: { OR: [{ challengerId: id }, { opponentId: id }], status: { in: ['pending', 'active', 'completed'] } }, orderBy: { createdAt: 'desc' }, take: 12, select: { id: true } });
    const duels = await Promise.all(rows.map((r) => this.view(r.id, id)));
    const record = { won: 0, lost: 0, drawn: 0 };
    for (const d of duels) {
      if (d.status !== 'completed') continue;
      if (d.outcome === 'won') record.won++;
      else if (d.outcome === 'lost') record.lost++;
      else record.drawn++;
    }
    return {
      current: duels.find((d) => d.status === 'active' || d.status === 'pending') ?? null,
      history: duels.filter((d) => d.status === 'completed'),
      record,
    };
  }

  @Get('duels/:duelId')
  async detail(@CurrentUser() user: AuthUser, @Param('duelId', ParseUUIDPipe) duelId: string) {
    const duel = await this.prisma.guildDuel.findUnique({ where: { id: duelId } });
    if (!duel) throw new NotFoundException('Duel not found.');
    const side = await this.prisma.guildMember.findFirst({ where: { userId: user.id, guildId: { in: [duel.challengerId, duel.opponentId] } }, select: { guildId: true } });
    return this.view(duelId, side?.guildId ?? duel.challengerId);
  }

  @Post('duels/:duelId/accept')
  async accept(@CurrentUser() user: AuthUser, @Param('duelId', ParseUUIDPipe) duelId: string) {
    const duel = await this.pending(duelId);
    await this.manager(user.id, duel.opponentId);
    // Both guilds start on the same UTC day; each member's own days still count by their local calendar.
    const startsOn = addDays(utcToday(), 1);
    const endsOn = addDays(startsOn, duel.durationDays - 1);
    await this.prisma.guildDuel.update({ where: { id: duelId }, data: { status: 'active', startsOn, endsOn, respondedAt: new Date() } });
    const [a, b] = await Promise.all([this.prisma.guild.findUniqueOrThrow({ where: { id: duel.challengerId } }), this.prisma.guild.findUniqueOrThrow({ where: { id: duel.opponentId } })]);
    for (const [g, rival] of [[a, b], [b, a]] as const) {
      await logGuild(this.prisma, g.id, 'duel_started', { duelId, rival: rival.name, rivalId: rival.id, startsOn, endsOn });
      await this.notifyGuild(g.id, { category: 'guild', title: `Duel with ${rival.name}`, body: `Starts tomorrow and runs ${duel.durationDays} days. Every member's training counts.`, data: { screen: 'guild', guildId: g.id } });
    }
    return this.view(duelId, duel.opponentId);
  }

  @Post('duels/:duelId/decline')
  async decline(@CurrentUser() user: AuthUser, @Param('duelId', ParseUUIDPipe) duelId: string) {
    const duel = await this.pending(duelId);
    await this.manager(user.id, duel.opponentId);
    await this.prisma.guildDuel.update({ where: { id: duelId }, data: { status: 'declined', respondedAt: new Date() } });
    return this.view(duelId, duel.opponentId);
  }

  @Post('duels/:duelId/cancel')
  async cancel(@CurrentUser() user: AuthUser, @Param('duelId', ParseUUIDPipe) duelId: string) {
    const duel = await this.pending(duelId);
    await this.manager(user.id, duel.challengerId);
    await this.prisma.guildDuel.update({ where: { id: duelId }, data: { status: 'cancelled', respondedAt: new Date() } });
    return this.view(duelId, duel.challengerId);
  }

  private async pending(duelId: string) {
    const duel = await this.prisma.guildDuel.findUnique({ where: { id: duelId } });
    if (!duel) throw new NotFoundException('Duel not found.');
    if (duel.status !== 'pending') throw new ConflictException('This duel has already been answered.');
    return duel;
  }

  /** A duel as one side sees it: "us" and "them". */
  private async view(duelId: string, ourId: string) {
    const duel = await this.prisma.guildDuel.findUniqueOrThrow({ where: { id: duelId }, include: { challenger: true, opponent: true } });
    const weAreChallenger = duel.challengerId === ourId;
    const live = duel.status === 'active' ? await duelScores(this.prisma, duel) : null;
    const score = (challenger: boolean) => (live ? (challenger ? live.challenger.score : live.opponent.score) : challenger ? duel.challengerScore : duel.opponentScore);
    const guildView = (g: typeof duel.challenger) => ({ id: g.id, name: g.name, tag: g.tag, emblem: g.emblem, photoUrl: guildPhotoPath(g.photoId), frame: g.frame });
    const today = utcToday();
    return {
      id: duel.id,
      status: duel.status,
      durationDays: duel.durationDays,
      startsOn: duel.startsOn,
      endsOn: duel.endsOn,
      notStarted: !!duel.startsOn && duel.startsOn > today,
      daysLeft: duel.endsOn ? Math.max(0, Math.round((Date.parse(duel.endsOn) - Date.parse(today)) / 86_400_000)) : null,
      incoming: !weAreChallenger && duel.status === 'pending',
      us: { ...guildView(weAreChallenger ? duel.challenger : duel.opponent), score: score(weAreChallenger) },
      them: { ...guildView(weAreChallenger ? duel.opponent : duel.challenger), score: score(!weAreChallenger) },
      outcome: duel.status !== 'completed' ? null : duel.winnerId === null ? 'draw' : duel.winnerId === ourId ? 'won' : 'lost',
      rewards: { win: GUILD_REWARDS.duelWin, draw: GUILD_REWARDS.duelDraw, participation: GUILD_REWARDS.duelParticipation },
    };
  }
}
