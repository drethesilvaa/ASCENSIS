import { APPEARANCE_OPTIONS, questWindow } from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { toEngineQuest } from '../progression/quest-sync.js';
import { guildLevel, SOCIAL_REWARDS } from '../progression/social-sync.js';
import { cardsFor } from './players.js';

/** maxPerUser keeps several-guild membership social rather than a way to farm guild quests. */
export const GUILD_LIMITS = { maxMembers: 50, maxPerUser: 5 } as const;

const sigils = APPEARANCE_OPTIONS.sigil.map((s) => s.key) as [string, ...string[]];
const colors = APPEARANCE_OPTIONS.accentColor.map((c) => c.key) as [string, ...string[]];
const emblem = z.object({ sigil: z.enum(sigils), color: z.enum(colors) });

const createSchema = z.object({
  name: z.string().trim().min(3).max(32).regex(/^[\p{L}\p{N}][\p{L}\p{N} '-]*$/u, 'Use letters, numbers, spaces, apostrophes and hyphens.'),
  tag: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,5}$/, 'A tag is 2–5 letters or digits.'),
  description: z.string().trim().max(400).default(''),
  emblem: emblem.default({ sigil: 'spire', color: 'lume' }),
  isOpen: z.boolean().default(true),
});
const updateSchema = z.object({ description: z.string().trim().max(400).optional(), emblem: emblem.optional(), isOpen: z.boolean().optional() });
const joinSchema = z.object({ inviteCode: z.string().trim().max(16).optional() });
const roleSchema = z.object({ role: z.enum(['officer', 'member', 'leader']) });
const listQuery = z.object({ q: z.string().trim().max(32).optional() });

const inviteCode = (): string => randomBytes(5).toString('hex').toUpperCase();

@Controller('guilds')
export class GuildsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Guild leaderboard / directory, ordered by guild progression. */
  @Get()
  async list(@Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>) {
    const guilds = await this.prisma.guild.findMany({
      where: query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { tag: { contains: query.q.toUpperCase() } }] } : {},
      orderBy: [{ xp: 'desc' }, { createdAt: 'asc' }],
      take: 50,
      include: { _count: { select: { members: true } } },
    });
    return {
      guilds: guilds.map((g, i) => ({ id: g.id, name: g.name, tag: g.tag, description: g.description, emblem: g.emblem, isOpen: g.isOpen, level: g.level, xp: g.xp, members: g._count.members, position: i + 1 })),
    };
  }

  /** Every guild you belong to, oldest membership first. */
  @Get('mine')
  async mine(@CurrentUser() user: AuthUser) {
    const memberships = await this.prisma.guildMember.findMany({
      where: { userId: user.id },
      orderBy: { joinedAt: 'asc' },
      include: { guild: { include: { _count: { select: { members: true } } } } },
    });
    const guilds = await Promise.all(memberships.map(async ({ guild: g, role, contributionXp }) => ({
      id: g.id, name: g.name, tag: g.tag, description: g.description, emblem: g.emblem, isOpen: g.isOpen, level: g.level, xp: g.xp,
      nextLevelXp: g.level ** 2 * SOCIAL_REWARDS.guildLevelBase, members: g._count.members,
      position: (await this.prisma.guild.count({ where: { xp: { gt: g.xp } } })) + 1,
      myRole: role, myContributionXp: contributionXp,
    })));
    return { guilds, limit: GUILD_LIMITS.maxPerUser };
  }

  private async assertRoomForAnother(userId: string, verb: string): Promise<void> {
    const count = await this.prisma.guildMember.count({ where: { userId } });
    if (count >= GUILD_LIMITS.maxPerUser) throw new ConflictException(`You can be in at most ${GUILD_LIMITS.maxPerUser} guilds. Leave one to ${verb} another.`);
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    if (!(await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } }))) throw new ConflictException('Create your character first.');
    await this.assertRoomForAnother(user.id, 'found');
    if (await this.prisma.guild.findFirst({ where: { OR: [{ name: { equals: body.name, mode: 'insensitive' } }, { tag: body.tag }] } })) throw new ConflictException('A guild with that name or tag already exists.');

    const guild = await this.prisma.guild.create({
      data: {
        name: body.name, tag: body.tag, description: body.description, emblem: body.emblem, isOpen: body.isOpen, leaderId: user.id, inviteCode: inviteCode(),
        members: { create: { userId: user.id, role: 'leader', joinedLocalOn: todayFor(profile.utcOffsetMinutes) } },
      },
    });
    await this.progression.recalculate(user.id, { type: 'guild_founded', ref: guild.id });
    return this.detail(user, guild.id);
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const guild = await this.prisma.guild.findUnique({ where: { id }, include: { members: { orderBy: [{ contributionXp: 'desc' }, { joinedAt: 'asc' }] } } });
    if (!guild) throw new NotFoundException('Guild not found.');
    const mine = guild.members.find((m) => m.userId === user.id);
    const cards = await cardsFor(this.prisma, guild.members.map((m) => m.userId));
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const today = todayFor(profile.utcOffsetMinutes);

    const definitions = await this.prisma.questDefinition.findMany({ where: { active: true, category: 'guild' } });
    const quests = [];
    for (const def of definitions) {
      const engine = toEngineQuest(def);
      const window = questWindow(engine, today);
      const total = await this.prisma.collectiveContribution.aggregate({ where: { scope: 'guild', scopeId: id, questKey: def.key, periodKey: window.periodKey }, _sum: { amount: true } });
      const target = (engine.objective as { target?: number }).target ?? 0;
      quests.push({ key: def.key, title: def.title, description: def.description, reward: def.reward, progress: Math.min(target, total._sum.amount ?? 0), target, windowEnd: window.end });
    }

    const nextLevelXp = guild.level ** 2 * SOCIAL_REWARDS.guildLevelBase;
    const better = await this.prisma.guild.count({ where: { xp: { gt: guild.xp } } });
    return {
      guild: {
        id: guild.id, name: guild.name, tag: guild.tag, description: guild.description, emblem: guild.emblem, isOpen: guild.isOpen, level: guild.level, xp: guild.xp, nextLevelXp,
        position: better + 1, createdAt: guild.createdAt, memberLimit: GUILD_LIMITS.maxMembers,
        // The invite code is only shown to those who may invite.
        inviteCode: mine && mine.role !== 'member' ? guild.inviteCode : undefined,
      },
      myRole: mine?.role ?? null,
      members: guild.members.map((m) => ({ role: m.role, contributionXp: m.contributionXp, joinedAt: m.joinedAt, player: cards.get(m.userId) })).filter((m) => m.player),
      quests,
    };
  }

  @Patch(':id')
  async update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>) {
    await this.requireRole(user.id, id, ['leader']);
    await this.prisma.guild.update({ where: { id }, data: body });
    return this.detail(user, id);
  }

  @Post(':id/join')
  async join(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(joinSchema)) body: z.infer<typeof joinSchema>) {
    const [guild, profile, character] = await Promise.all([
      this.prisma.guild.findUnique({ where: { id }, include: { _count: { select: { members: true } } } }),
      this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } }),
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true } }),
    ]);
    if (!guild) throw new NotFoundException('Guild not found.');
    if (!character) throw new ConflictException('Create your character first.');
    if (await this.prisma.guildMember.findUnique({ where: { userId_guildId: { userId: user.id, guildId: id } } })) throw new ConflictException('You are already in this guild.');
    await this.assertRoomForAnother(user.id, 'join');
    if (guild._count.members >= GUILD_LIMITS.maxMembers) throw new ConflictException('This guild is full.');
    if (!guild.isOpen && body.inviteCode?.toUpperCase() !== guild.inviteCode) throw new ForbiddenException('This guild is invitation-only. Ask a leader or officer for the invite code.');

    await this.prisma.guildMember.create({ data: { userId: user.id, guildId: id, joinedLocalOn: todayFor(profile.utcOffsetMinutes) } });
    const pending = await this.notifications.create([{ userId: guild.leaderId, category: 'guild', title: guild.name, body: `${character.name} joined the guild.`, data: { screen: 'guild', guildId: id }, actorId: user.id }]);
    void this.notifications.push(pending);
    await this.progression.recalculate(user.id, { type: 'guild_joined', ref: id });
    return this.detail(user, id);
  }

  /** Older clients leave without naming a guild; that is only unambiguous with one membership. */
  @HttpCode(204)
  @Post('leave')
  async leaveOnly(@CurrentUser() user: AuthUser): Promise<void> {
    const memberships = await this.prisma.guildMember.findMany({ where: { userId: user.id }, take: 2 });
    if (memberships.length === 0) throw new NotFoundException('You are not in a guild.');
    if (memberships.length > 1) throw new BadRequestException('Choose which guild to leave.');
    await this.removeMember(memberships[0]!.guildId, user.id);
  }

  @HttpCode(204)
  @Post(':id/leave')
  async leave(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const membership = await this.prisma.guildMember.findUnique({ where: { userId_guildId: { userId: user.id, guildId: id } } });
    if (!membership) throw new NotFoundException('You are not in this guild.');
    await this.removeMember(id, user.id);
  }

  @Post(':id/members/:userId/role')
  async setRole(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Body(new ZodPipe(roleSchema)) body: z.infer<typeof roleSchema>) {
    await this.requireRole(user.id, id, ['leader']);
    if (userId === user.id) throw new BadRequestException('Hand leadership to someone else to change your own role.');
    const target = await this.prisma.guildMember.findFirst({ where: { userId, guildId: id } });
    if (!target) throw new NotFoundException('Member not found.');
    if (body.role === 'leader') {
      await this.prisma.$transaction([
        this.prisma.guildMember.update({ where: { userId_guildId: { userId: user.id, guildId: id } }, data: { role: 'officer' } }),
        this.prisma.guildMember.update({ where: { userId_guildId: { userId, guildId: id } }, data: { role: 'leader' } }),
        this.prisma.guild.update({ where: { id }, data: { leaderId: userId } }),
      ]);
    } else {
      await this.prisma.guildMember.update({ where: { userId_guildId: { userId, guildId: id } }, data: { role: body.role } });
    }
    return this.detail(user, id);
  }

  @HttpCode(204)
  @Delete(':id/members/:userId')
  async kick(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string): Promise<void> {
    const actor = await this.requireRole(user.id, id, ['leader', 'officer']);
    const target = await this.prisma.guildMember.findFirst({ where: { userId, guildId: id } });
    if (!target) throw new NotFoundException('Member not found.');
    if (target.role === 'leader' || (actor.role === 'officer' && target.role !== 'member')) throw new ForbiddenException('You cannot remove this member.');
    await this.removeMember(id, userId);
  }

  private async requireRole(userId: string, guildId: string, roles: string[]) {
    const membership = await this.prisma.guildMember.findFirst({ where: { userId, guildId } });
    if (!membership) throw new NotFoundException('Guild not found.');
    if (!roles.includes(membership.role)) throw new ForbiddenException('Your guild role does not allow this.');
    return membership;
  }

  /** Remove a member, banking what they contributed. Leadership passes on; an empty guild dissolves. */
  private async removeMember(guildId: string, userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const member = await tx.guildMember.findFirstOrThrow({ where: { userId, guildId } });
      await tx.guildMember.delete({ where: { userId_guildId: { userId, guildId } } });
      const remaining = await tx.guildMember.findMany({ where: { guildId }, orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }] });
      if (remaining.length === 0) {
        await tx.guild.delete({ where: { id: guildId } });
        return;
      }
      const guild = await tx.guild.findUniqueOrThrow({ where: { id: guildId } });
      const bankedXp = guild.bankedXp + member.contributionXp;
      let leaderId = guild.leaderId;
      if (member.role === 'leader') {
        const heir = remaining.find((m) => m.role === 'officer') ?? remaining[0]!;
        await tx.guildMember.update({ where: { userId_guildId: { userId: heir.userId, guildId } }, data: { role: 'leader' } });
        leaderId = heir.userId;
      }
      const xp = bankedXp + remaining.reduce((s, m) => s + m.contributionXp, 0);
      await tx.guild.update({ where: { id: guildId }, data: { bankedXp, leaderId, xp, level: guildLevel(xp) } });
    });
  }
}
