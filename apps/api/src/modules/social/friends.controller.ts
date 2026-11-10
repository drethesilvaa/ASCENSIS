import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { cardSelect, cardsFor, friendIds, toCard } from './players.js';

const requestSchema = z.object({ userId: z.uuid() });
const searchQuery = z.object({ q: z.string().trim().min(2).max(24) });

@Controller()
export class FriendsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Find other characters by name. Athletes who hid themselves from leaderboards are not listed. */
  @Get('players/search')
  async search(@CurrentUser() user: AuthUser, @Query(new ZodPipe(searchQuery)) query: z.infer<typeof searchQuery>) {
    const rows = await this.prisma.character.findMany({
      where: { name: { contains: query.q, mode: 'insensitive' }, userId: { not: user.id }, user: { profile: { leaderboardVisible: true } } },
      select: cardSelect,
      orderBy: { name: 'asc' },
      take: 20,
    });
    return { players: rows.map(toCard) };
  }

  @Get('players/:userId')
  async player(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) {
    const row = await this.prisma.character.findUnique({ where: { userId }, select: cardSelect });
    if (!row) throw new NotFoundException('Character not found.');
    const [friendship, rivalries, history] = await Promise.all([
      this.prisma.friendship.findFirst({ where: { OR: [{ requesterId: user.id, addresseeId: userId }, { requesterId: userId, addresseeId: user.id }] } }),
      this.prisma.rivalry.findMany({ where: { status: 'completed', OR: [{ challengerId: user.id, opponentId: userId }, { challengerId: userId, opponentId: user.id }] }, select: { winnerId: true } }),
      this.prisma.character.findUnique({ where: { userId }, select: { evolutions: { orderBy: { createdAt: 'asc' }, select: { toRaceKey: true, createdAt: true } } } }),
    ]);
    return {
      player: toCard(row),
      isMe: userId === user.id,
      friendship: friendship ? { id: friendship.id, status: friendship.status, outgoing: friendship.requesterId === user.id } : null,
      headToHead: { won: rivalries.filter((r) => r.winnerId === user.id).length, lost: rivalries.filter((r) => r.winnerId === userId).length, drawn: rivalries.filter((r) => r.winnerId === null).length },
      evolutions: history?.evolutions ?? [],
    };
  }

  @Get('friends')
  async list(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.friendship.findMany({ where: { status: { in: ['accepted', 'pending'] }, OR: [{ requesterId: user.id }, { addresseeId: user.id }] }, orderBy: { createdAt: 'desc' } });
    const others = rows.map((r) => (r.requesterId === user.id ? r.addresseeId : r.requesterId));
    const cards = await cardsFor(this.prisma, others);
    const view = rows
      .map((r) => {
        const otherId = r.requesterId === user.id ? r.addresseeId : r.requesterId;
        return { id: r.id, status: r.status, outgoing: r.requesterId === user.id, since: r.respondedAt ?? r.createdAt, player: cards.get(otherId) };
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

    const existing = await this.prisma.friendship.findFirst({ where: { OR: [{ requesterId: user.id, addresseeId: body.userId }, { requesterId: body.userId, addresseeId: user.id }] } });
    if (existing?.status === 'accepted') throw new ConflictException('You are already friends.');
    if (existing?.status === 'pending') {
      if (existing.requesterId === user.id) throw new ConflictException('You have already sent a request.');
      // They asked first: asking back is accepting.
      await this.prisma.friendship.update({ where: { id: existing.id }, data: { status: 'accepted', respondedAt: new Date() } });
      return { status: 'accepted' };
    }
    if (existing) await this.prisma.friendship.delete({ where: { id: existing.id } });
    await this.prisma.friendship.create({ data: { requesterId: user.id, addresseeId: body.userId } });
    const pending = await this.notifications.create([{ userId: body.userId, category: 'guild', title: 'Friend request', body: `${me.name} wants to climb alongside you.`, data: { screen: 'friends' } }]);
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
    return { status: decision === 'accept' ? 'accepted' : 'declined' };
  }

  @HttpCode(204)
  @Delete('friends/:userId')
  async remove(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string): Promise<void> {
    await this.prisma.friendship.deleteMany({ where: { OR: [{ requesterId: user.id, addresseeId: userId }, { requesterId: userId, addresseeId: user.id }] } });
  }

  /** Internal helper exposed for other controllers. */
  friendIds(userId: string): Promise<string[]> {
    return friendIds(this.prisma, userId);
  }
}
