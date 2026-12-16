import { AppLinks } from '../../common/app-links.js';
import { Feature } from '../../common/features.js';
import {
  addDays,
  APPEARANCE_OPTIONS,
  getDiscipline,
  getGuildFrame,
  getGuildLeague,
  GUILD_FOCUS_KEYS,
  GUILD_FRAMES,
  GUILD_GOALS_PER_WEEK,
  GUILD_MIN_RANKED_MEMBERS,
  guildMemberCap,
  guildStreakNeeded,
  guildUnlocks,
  isAllowedGuildChat,
  leagueMoves,
  MAX_GUILD_FOCUS,
  questWindow,
} from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Logger, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PhotoStorage, PhotoStore } from '../../common/photo-storage.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { EMPTY_REACTIONS, summariseReactions } from '../activities/reactions.js';
import { isBlockedBetween } from '../moderation/safety.js';
import { NotificationsService, type NewNotification } from '../notifications/notifications.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { toEngineQuest } from '../progression/quest-sync.js';
import { guildLevel, SOCIAL_REWARDS } from '../progression/social-sync.js';
import { decodePhoto, guildPhotoPath, photoUploadSchema } from '../users/photo.js';
import { photoActivity } from './friends.controller.js';
import { activeGoalKeys, guildGoalTarget, guildWeekStats, hiddenFromMinor, logGuild, sessionsPerMemberWeek, utcToday, weekOf } from './guild-rules.js';
import { cardsFor, friendIds } from './players.js';
import { EntitlementsService } from '../billing/entitlements.service.js';

/** maxPerUser keeps several-guild membership social rather than a way to farm guild quests. */
export const GUILD_LIMITS = { maxMembers: 50, maxPerUser: 5, maxCheersPerWeek: 3, inviteDays: 14, maxPendingInvites: 25 } as const;

/** Invites older than this have lapsed. */
const inviteCutoff = (): Date => new Date(Date.now() - GUILD_LIMITS.inviteDays * 86_400_000);

const sigils = APPEARANCE_OPTIONS.sigil.map((s) => s.key) as [string, ...string[]];
const colors = APPEARANCE_OPTIONS.accentColor.map((c) => c.key) as [string, ...string[]];
const emblem = z.object({ sigil: z.enum(sigils), color: z.enum(colors) });
const focus = z.array(z.enum(GUILD_FOCUS_KEYS as [string, ...string[]])).max(MAX_GUILD_FOCUS).refine((l) => new Set(l).size === l.length, 'Pick each focus once.');
const country = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Use a two-letter country code.').nullable();
const language = z.string().trim().toLowerCase().regex(/^[a-z]{2}$/, 'Use a two-letter language code.').nullable();

const createSchema = z.object({
  name: z.string().trim().min(3).max(32).regex(/^[\p{L}\p{N}][\p{L}\p{N} '-]*$/u, 'Use letters, numbers, spaces, apostrophes and hyphens.'),
  tag: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,5}$/, 'A tag is 2–5 letters or digits.'),
  description: z.string().trim().max(400).default(''),
  emblem: emblem.default({ sigil: 'spire', color: 'lume' }),
  isOpen: z.boolean().default(true),
  focus: focus.default([]),
  country: country.optional(),
  language: language.optional(),
});
const updateSchema = z.object({
  description: z.string().trim().max(400).optional(),
  emblem: emblem.optional(),
  isOpen: z.boolean().optional(),
  frame: z.string().max(16).optional(),
  focus: focus.optional(),
  country: country.optional(),
  language: language.optional(),
  pinnedMessage: z.string().trim().max(280).optional(),
  chatUrl: z.string().trim().max(200).refine((u) => u === '' || isAllowedGuildChat(u), 'Link a WhatsApp, Discord, Telegram, Signal or GroupMe group (https).').nullable().optional(),
  goalKeys: z.array(z.string().max(64)).length(GUILD_GOALS_PER_WEEK).refine((l) => new Set(l).size === l.length, 'Pick two different goals.').optional(),
  organisationId: z.uuid().nullable().optional(),
});
const joinSchema = z.object({ inviteCode: z.string().trim().max(16).optional() });
const requestSchema = z.object({ message: z.string().trim().max(200).default('') });
const inviteSchema = z.object({ userId: z.uuid() });
const roleSchema = z.object({ role: z.enum(['officer', 'member', 'leader']) });
const listQuery = z.object({
  q: z.string().trim().max(32).optional(),
  focus: z.string().max(24).optional(),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  language: z.string().trim().toLowerCase().regex(/^[a-z]{2}$/).optional(),
  open: z.enum(['true', 'false']).optional(),
  /** `lifetime` (the hall of fame, default), `active` (most training per member), `new`. */
  sort: z.enum(['lifetime', 'active', 'new']).default('lifetime'),
});
const leagueQuery = z.object({ tier: z.coerce.number().int().min(1).max(5).optional(), guildId: z.uuid().optional() });
const feedQuery = z.object({
  cursor: z.string().max(80).regex(/^[0-9T:.\-Z]+_[0-9a-f-]{36}$/).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const FEED_DAYS = 30;

const inviteCode = (): string => randomBytes(5).toString('hex').toUpperCase();
const roleOrder = { leader: 0, officer: 1, member: 2 } as const;

type GuildRow = NonNullable<Awaited<ReturnType<PrismaService['guild']['findUnique']>>>;

/** The parts of a guild anyone may see, in the directory and on its page. */
function publicGuild(g: GuildRow, members: number) {
  const league = getGuildLeague(g.leagueTier);
  return {
    id: g.id, name: g.name, tag: g.tag, description: g.description, emblem: g.emblem, photoUrl: guildPhotoPath(g.photoId), frame: g.frame, isOpen: g.isOpen,
    level: g.level, xp: g.xp, members, memberLimit: guildMemberCap(g.level), full: members >= guildMemberCap(g.level),
    focus: g.focus, country: g.country, language: g.language,
    league: { tier: league.tier, key: league.key, name: league.name },
    streakWeeks: g.streakWeeks, bestStreakWeeks: g.bestStreakWeeks,
  };
}

@Feature('guilds')
@Controller('guilds')
export class GuildsController {
  private readonly logger = new Logger('Guilds');

  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly progression: ProgressionService,
    private readonly notifications: NotificationsService,
    private readonly storage: PhotoStorage,
    private readonly links: AppLinks,
  ) {}

  private async today(userId: string): Promise<string> {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId }, select: { utcOffsetMinutes: true } });
    return todayFor(profile.utcOffsetMinutes);
  }

  /** The directory: search and filter guilds. Ordered by lifetime XP (the hall of fame) unless asked otherwise. */
  @Get()
  async list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>) {
    const where = {
      ...(query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' as const } }, { tag: { contains: query.q.toUpperCase() } }] } : {}),
      ...(query.focus ? { focus: { has: query.focus } } : {}),
      ...(query.country ? { country: query.country } : {}),
      ...(query.language ? { language: query.language } : {}),
      ...(query.open ? { isOpen: query.open === 'true' } : {}),
    };
    const guilds = await this.prisma.guild.findMany({
      where,
      orderBy: query.sort === 'new' ? [{ createdAt: 'desc' }] : [{ xp: 'desc' }, { createdAt: 'asc' }],
      take: query.sort === 'active' ? 200 : 50,
      include: { _count: { select: { members: true } } },
    });
    const today = await this.today(user.id);
    const activity = await sessionsPerMemberWeek(this.prisma, guilds.map((g) => g.id), today);
    // Lifetime position is the guild's place in the hall of fame, whatever the filter.
    const positions = await Promise.all(guilds.map(async (g) => (await this.prisma.guild.count({ where: { xp: { gt: g.xp } } })) + 1));
    let rows = guilds.map((g, i) => ({ ...publicGuild(g, g._count.members), position: positions[i]!, sessionsPerMemberWeek: activity.get(g.id) ?? 0 }));
    if (query.sort === 'active') rows = rows.sort((a, b) => b.sessionsPerMemberWeek - a.sessionsPerMemberWeek || b.xp - a.xp).slice(0, 50);
    return { guilds: rows };
  }

  /**
   * Guilds worth a look for this athlete: open, with room, training what they
   * train, and active. Empty when they are already in as many guilds as allowed.
   */
  @Get('suggested')
  async suggested(@CurrentUser() user: AuthUser) {
    const [memberships, disciplines, today] = await Promise.all([
      this.prisma.guildMember.findMany({ where: { userId: user.id }, select: { guildId: true } }),
      this.prisma.userDiscipline.findMany({ where: { userId: user.id }, select: { disciplineKey: true } }),
      this.today(user.id),
    ]);
    if (memberships.length >= GUILD_LIMITS.maxPerUser) return { guilds: [] };
    const mine = new Set(memberships.map((m) => m.guildId));
    const keys = disciplines.map((d) => d.disciplineKey);
    const candidates = await this.prisma.guild.findMany({
      where: { isOpen: true, id: { notIn: [...mine] } },
      orderBy: [{ xp: 'desc' }],
      take: 100,
      include: { _count: { select: { members: true } } },
    });
    const open = candidates.filter((g) => g._count.members < guildMemberCap(g.level));
    const activity = await sessionsPerMemberWeek(this.prisma, open.map((g) => g.id), today);
    const hidden = await hiddenFromMinor(this.prisma, user.id, open.map((g) => g.leaderId));
    const scored = [];
    for (const g of open) {
      if (hidden.has(g.leaderId) || (await isBlockedBetween(this.prisma, user.id, g.leaderId))) continue;
      const overlap = g.focus.filter((f) => keys.includes(f));
      const score = overlap.length * 3 + (g.focus.includes('general') ? 1 : 0) + Math.min(5, activity.get(g.id) ?? 0) + Math.min(2, g._count.members / 10);
      const reason = overlap.length ? `Trains ${overlap.map((k) => getDiscipline(k)?.name ?? k).join(' and ').toLowerCase()}` : (activity.get(g.id) ?? 0) >= 2 ? 'Very active' : g._count.members >= 5 ? 'Growing fast' : 'Open to new members';
      scored.push({ g, score, reason });
    }
    scored.sort((a, b) => b.score - a.score);
    return {
      guilds: scored.slice(0, 5).map(({ g, reason }) => ({ ...publicGuild(g, g._count.members), position: 0, sessionsPerMemberWeek: activity.get(g.id) ?? 0, reason })),
    };
  }

  /** This week's standings in a league tier, live. Defaults to the tier of your first guild. */
  @Get('leagues')
  async league(@CurrentUser() user: AuthUser, @Query(new ZodPipe(leagueQuery)) query: z.infer<typeof leagueQuery>) {
    let tier = query.tier;
    if (!tier) {
      const membership = await this.prisma.guildMember.findFirst({ where: { userId: user.id, ...(query.guildId ? { guildId: query.guildId } : {}) }, orderBy: { joinedAt: 'asc' }, select: { guild: { select: { leagueTier: true } } } });
      tier = membership?.guild.leagueTier ?? 1;
    }
    return this.standings(tier, user.id);
  }

  private async standings(tier: number, viewerId: string) {
    const week = weekOf(utcToday());
    const guilds = await this.prisma.guild.findMany({ where: { leagueTier: tier }, include: { _count: { select: { members: true } } } });
    const ranked = guilds.filter((g) => g._count.members >= GUILD_MIN_RANKED_MEMBERS);
    const stats = await guildWeekStats(this.prisma, ranked.map((g) => g.id), week);
    const mine = new Set((await this.prisma.guildMember.findMany({ where: { userId: viewerId }, select: { guildId: true } })).map((m) => m.guildId));
    const rows = ranked
      .map((g) => ({ g, s: stats.get(g.id)! }))
      .sort((a, b) => b.s.score - a.s.score || b.s.xp - a.s.xp || a.g.createdAt.getTime() - b.g.createdAt.getTime())
      .map(({ g, s }, i) => ({ ...publicGuild(g, g._count.members), position: i + 1, score: s.score, weekXp: s.xp, trained: s.trained, mine: mine.has(g.id) }));
    const moves = leagueMoves(rows.length);
    const league = getGuildLeague(tier);
    return {
      league: { tier: league.tier, key: league.key, name: league.name },
      week: { start: week.start, end: week.end },
      promote: tier < 5 ? moves.promote : 0,
      relegate: tier > 1 ? moves.relegate : 0,
      minMembers: GUILD_MIN_RANKED_MEMBERS,
      unranked: guilds.length - ranked.length,
      guilds: rows.slice(0, 100),
    };
  }

  /** Every guild you belong to, oldest membership first. */
  @Get('mine')
  async mine(@CurrentUser() user: AuthUser) {
    const memberships = await this.prisma.guildMember.findMany({
      where: { userId: user.id },
      orderBy: { joinedAt: 'asc' },
      include: { guild: { include: { _count: { select: { members: true, joinRequests: true } } } } },
    });
    const today = await this.today(user.id);
    const week = weekOf(today);
    const stats = await guildWeekStats(this.prisma, memberships.map((m) => m.guildId), week);
    const guilds = await Promise.all(memberships.map(async ({ guild: g, role, contributionXp }) => {
      const s = stats.get(g.id);
      return {
        ...publicGuild(g, g._count.members),
        nextLevelXp: g.level ** 2 * SOCIAL_REWARDS.guildLevelBase,
        position: (await this.prisma.guild.count({ where: { xp: { gt: g.xp } } })) + 1,
        myRole: role, myContributionXp: contributionXp,
        myWeekXp: s?.xpByMember.get(user.id) ?? 0,
        week: { trained: s?.trained ?? 0, needed: guildStreakNeeded(g._count.members), members: g._count.members },
        pendingRequests: role === 'member' ? 0 : g._count.joinRequests,
      };
    }));
    return { guilds, limit: GUILD_LIMITS.maxPerUser, invites: await this.myInvites(user.id) };
  }

  private async assertRoomForAnother(userId: string, verb: string): Promise<void> {
    const count = await this.prisma.guildMember.count({ where: { userId } });
    if (count >= GUILD_LIMITS.maxPerUser) throw new ConflictException(`You can be in at most ${GUILD_LIMITS.maxPerUser} guilds. Leave one to ${verb} another.`);
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    if (!(await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } }))) throw new ConflictException('Create your character first.');
    const guild = await this.prisma.$transaction(async (tx) => {
      const members = await tx.guildMember.count({ where: { userId: user.id } });
      if (members >= GUILD_LIMITS.maxPerUser) throw new ConflictException(`You can be in at most ${GUILD_LIMITS.maxPerUser} guilds. Leave one to found another.`);
      await this.entitlements.assertFreeLimitLocked(tx, user, 'guildsCreated', () => tx.guild.count({ where: { leaderId: user.id } }));
      await this.entitlements.assertFreeLimitLocked(tx, user, 'guildsJoined', () => tx.guildMember.count({ where: { userId: user.id } }));
      if (await tx.guild.findFirst({ where: { OR: [{ name: { equals: body.name, mode: 'insensitive' } }, { tag: body.tag }] } })) throw new ConflictException('A guild with that name or tag already exists.');
      return tx.guild.create({
        data: {
          name: body.name, tag: body.tag, description: body.description, emblem: body.emblem, isOpen: body.isOpen, leaderId: user.id, inviteCode: inviteCode(),
          focus: body.focus, country: body.country ?? null, language: body.language ?? null,
          members: { create: { userId: user.id, role: 'leader', joinedLocalOn: todayFor(profile.utcOffsetMinutes) } },
        },
      });
    });
    await logGuild(this.prisma, guild.id, 'founded', {}, user.id);
    await this.progression.recalculate(user.id, { type: 'guild_founded', ref: guild.id });
    return this.detail(user, guild.id);
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const guild = await this.prisma.guild.findUnique({
      where: { id },
      include: { members: { orderBy: [{ contributionXp: 'desc' }, { joinedAt: 'asc' }] }, organisation: { select: { id: true, name: true, kind: true } }, _count: { select: { joinRequests: true } } },
    });
    if (!guild) throw new NotFoundException('Guild not found.');
    const mine = guild.members.find((m) => m.userId === user.id);
    const manager = !!mine && mine.role !== 'member';
    const memberIds = guild.members.map((m) => m.userId);
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const today = todayFor(profile.utcOffsetMinutes);
    const week = weekOf(today);
    const [cards, stats, cheers, myRequest, invite, duel, nextEvent, hiddenMinor, cheerable, standings] = await Promise.all([
      cardsFor(this.prisma, memberIds),
      guildWeekStats(this.prisma, [id], week).then((m) => m.get(id)),
      mine ? this.prisma.guildCheer.findMany({ where: { guildId: id, weekStart: week.start }, select: { fromId: true, toId: true } }) : Promise.resolve([]),
      mine ? Promise.resolve(null) : this.prisma.guildJoinRequest.findUnique({ where: { guildId_userId: { guildId: id, userId: user.id } }, select: { createdAt: true } }),
      mine ? Promise.resolve(null) : this.openInvite(user.id, id),
      this.prisma.guildDuel.findFirst({ where: { status: { in: ['active', 'pending'] }, OR: [{ challengerId: id }, { opponentId: id }] }, orderBy: { createdAt: 'desc' }, include: { challenger: true, opponent: true } }),
      mine ? this.prisma.guildEvent.findFirst({ where: { guildId: id, cancelledAt: null, startsAt: { gte: new Date(Date.now() - 2 * 3_600_000) } }, orderBy: { startsAt: 'asc' }, include: { _count: { select: { rsvps: true } } } }) : Promise.resolve(null),
      mine ? hiddenFromMinor(this.prisma, user.id, memberIds) : Promise.resolve(new Set<string>()),
      mine ? this.prisma.profile.findMany({ where: { userId: { in: memberIds }, guildCheers: true }, select: { userId: true } }) : Promise.resolve([]),
      this.standings(guild.leagueTier, user.id),
    ]);
    const memberCount = guild.members.length;
    const cheered = new Set(cheers.map((c) => c.toId));
    const myCheers = cheers.filter((c) => c.fromId === user.id).length;
    const acceptsCheers = new Set(cheerable.map((p) => p.userId));
    const trained = new Set(stats?.trainedUserIds ?? []);

    const goalKeys = activeGoalKeys(guild, today);
    const definitions = await this.prisma.questDefinition.findMany({ where: { active: true, category: 'guild' } });
    const quests = [];
    for (const key of goalKeys) {
      const def = definitions.find((d) => d.key === key);
      if (!def) continue;
      const engine = toEngineQuest(def);
      const window = questWindow(engine, today);
      const [total, own] = await Promise.all([
        this.prisma.collectiveContribution.aggregate({ where: { scope: 'guild', scopeId: id, questKey: def.key, periodKey: window.periodKey }, _sum: { amount: true }, _count: { _all: true } }),
        mine ? this.prisma.collectiveContribution.findUnique({ where: { scope_scopeId_questKey_periodKey_userId: { scope: 'guild', scopeId: id, questKey: def.key, periodKey: window.periodKey, userId: user.id } }, select: { amount: true } }) : Promise.resolve(null),
      ]);
      const target = guildGoalTarget(engine.objective, memberCount);
      quests.push({
        key: def.key, title: def.title, description: def.description, reward: def.reward, unit: (engine.objective as { kind: string }).kind,
        progress: Math.min(target, total._sum.amount ?? 0), target, windowEnd: window.end, contributors: total._count._all, myContribution: own?.amount ?? 0,
      });
    }

    const nextLevelXp = guild.level ** 2 * SOCIAL_REWARDS.guildLevelBase;
    const better = await this.prisma.guild.count({ where: { xp: { gt: guild.xp } } });
    const myStanding = standings.guilds.find((g) => g.id === id);
    const pendingGoals = guild.nextGoalsFrom && guild.nextGoalsFrom > week.start && guild.nextGoalKeys.length ? { keys: guild.nextGoalKeys, from: guild.nextGoalsFrom } : null;

    return {
      guild: {
        ...publicGuild(guild, memberCount),
        nextLevelXp,
        position: better + 1, createdAt: guild.createdAt,
        pinnedMessage: guild.pinnedMessage || null, pinnedAt: guild.pinnedAt,
        organisation: guild.organisation?.kind === 'creator' ? { id: guild.organisation.id, name: guild.organisation.name } : null,
        // Members only: the group chat and, for leaders and officers, the invite code.
        chatUrl: mine ? guild.chatUrl : null,
        inviteCode: manager ? guild.inviteCode : undefined,
        // A page anyone can open: it names the guild and offers the app.
        shareUrl: this.links.guildLink(guild.tag),
      },
      myRole: mine?.role ?? null,
      myRequest,
      // An invite from a leader or officer: accepting joins even a closed guild.
      myInvite: invite ? { id: invite.id, createdAt: invite.createdAt, inviter: (await cardsFor(this.prisma, [invite.inviterId])).get(invite.inviterId) ?? null } : null,
      pendingRequests: manager ? guild._count.joinRequests : 0,
      week: {
        start: week.start, end: week.end, daysLeft: Math.max(0, Math.round((Date.parse(week.end) - Date.parse(today)) / 86_400_000)),
        xp: stats?.xp ?? 0, score: stats?.score ?? 0, trained: trained.size, members: memberCount,
        streakNeeded: guildStreakNeeded(memberCount), streakOn: memberCount >= 2 && trained.size >= guildStreakNeeded(memberCount),
        myXp: stats?.xpByMember.get(user.id) ?? 0, cheersLeft: mine ? Math.max(0, GUILD_LIMITS.maxCheersPerWeek - myCheers) : 0,
      },
      league: {
        ...standings.league, ranked: !!myStanding, position: myStanding?.position ?? null, of: standings.guilds.length,
        promote: standings.promote, relegate: standings.relegate, minMembers: GUILD_MIN_RANKED_MEMBERS,
      },
      duel: duel ? {
        id: duel.id, status: duel.status, startsOn: duel.startsOn, endsOn: duel.endsOn, incoming: duel.opponentId === id,
        rival: (() => { const r = duel.challengerId === id ? duel.opponent : duel.challenger; return { id: r.id, name: r.name, tag: r.tag, emblem: r.emblem, photoUrl: guildPhotoPath(r.photoId), frame: r.frame }; })(),
      } : null,
      nextEvent: nextEvent ? { id: nextEvent.id, title: nextEvent.title, startsAt: nextEvent.startsAt, going: nextEvent._count.rsvps } : null,
      members: guild.members
        .map((m) => ({
          role: m.role, contributionXp: m.contributionXp, joinedAt: m.joinedAt,
          weekXp: stats?.xpByMember.get(m.userId) ?? 0,
          trainedThisWeek: mine ? trained.has(m.userId) : undefined,
          cheered: mine ? cheered.has(m.userId) : undefined,
          canCheer: !!mine && m.userId !== user.id && acceptsCheers.has(m.userId) && !cheered.has(m.userId) && !hiddenMinor.has(m.userId) && myCheers < GUILD_LIMITS.maxCheersPerWeek,
          player: cards.get(m.userId),
        }))
        .filter((m) => m.player),
      quests,
      goals: { current: goalKeys, pending: pendingGoals },
      unlocks: {
        frames: GUILD_FRAMES.map((f) => ({ ...f, unlocked: guild.level >= f.level })),
        next: guildUnlocks().filter((u) => u.level > guild.level).slice(0, 3),
      },
    };
  }

  /** The shared goals a leader can pick from, sized for their guild. */
  @Get(':id/goal-options')
  async goalOptions(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.requireRole(user.id, id, ['leader']);
    const members = await this.prisma.guildMember.count({ where: { guildId: id } });
    const definitions = await this.prisma.questDefinition.findMany({ where: { active: true, category: 'guild' }, orderBy: { key: 'asc' } });
    return {
      perWeek: GUILD_GOALS_PER_WEEK,
      options: definitions.map((d) => ({ key: d.key, title: d.title, description: d.description, reward: d.reward, target: guildGoalTarget(toEngineQuest(d).objective, members), unit: (toEngineQuest(d).objective as { kind: string }).kind })),
    };
  }

  @Patch(':id')
  async update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>) {
    // Officers may change the pinned note; everything else is the leader's.
    const onlyPin = Object.keys(body).every((k) => k === 'pinnedMessage');
    const membership = await this.requireRole(user.id, id, onlyPin ? ['leader', 'officer'] : ['leader']);
    const guild = await this.prisma.guild.findUniqueOrThrow({ where: { id } });
    const { goalKeys, organisationId, chatUrl, frame, pinnedMessage, ...rest } = body;
    const data: Record<string, unknown> = { ...rest };

    if (frame !== undefined) {
      const def = getGuildFrame(frame);
      if (!def) throw new BadRequestException('Unknown banner frame.');
      if (guild.level < def.level) throw new ForbiddenException(`The ${def.name} frame unlocks at guild level ${def.level}.`);
      data.frame = frame;
    }
    if (chatUrl !== undefined) data.chatUrl = chatUrl || null;
    if (pinnedMessage !== undefined && pinnedMessage !== guild.pinnedMessage) {
      data.pinnedMessage = pinnedMessage;
      data.pinnedAt = pinnedMessage ? new Date() : null;
    }
    if (goalKeys) {
      const found = await this.prisma.questDefinition.count({ where: { key: { in: goalKeys }, active: true, category: 'guild' } });
      if (found !== goalKeys.length) throw new BadRequestException('Pick goals from the guild goal list.');
      const today = await this.today(user.id);
      const week = weekOf(today);
      // Nobody has started this week's goals yet: switch now. Otherwise the new pair starts on Monday.
      if (await this.startedThisWeek(id, activeGoalKeys(guild, today), today)) {
        data.goalKeys = activeGoalKeys(guild, today);
        data.nextGoalKeys = goalKeys;
        data.nextGoalsFrom = addDays(week.start, 7);
      } else {
        data.goalKeys = goalKeys;
        data.nextGoalKeys = [];
        data.nextGoalsFrom = null;
      }
    }
    if (organisationId !== undefined) {
      if (organisationId === null) data.organisationId = null;
      else {
        const club = await this.prisma.organisation.findFirst({ where: { id: organisationId, kind: 'creator', members: { some: { userId: user.id } } }, select: { id: true } });
        if (!club) throw new NotFoundException('Join that creator club first, then link your guild to it.');
        data.organisationId = club.id;
      }
    }
    await this.prisma.guild.update({ where: { id }, data });
    if (data.pinnedMessage) await logGuild(this.prisma, id, 'pinned', { by: membership.role }, user.id);
    return this.detail(user, id);
  }

  /** True when any member already counted toward this week's goals. */
  private async startedThisWeek(guildId: string, keys: string[], today: string): Promise<boolean> {
    const definitions = await this.prisma.questDefinition.findMany({ where: { key: { in: keys } } });
    for (const def of definitions) {
      const window = questWindow(toEngineQuest(def), today);
      if (await this.prisma.collectiveContribution.count({ where: { scope: 'guild', scopeId: guildId, questKey: def.key, periodKey: window.periodKey, amount: { gt: 0 } } })) return true;
    }
    return false;
  }

  /** Who may join a guild: rules shared by joining, requests and accepting requests. */
  private async assertCanJoin(tx: Tx, userId: string, guild: GuildRow & { _count: { members: number } }): Promise<void> {
    if (!(await tx.character.findUnique({ where: { userId }, select: { id: true } }))) throw new ConflictException('Create your character first.');
    if (await tx.guildMember.findUnique({ where: { userId_guildId: { userId, guildId: guild.id } } })) throw new ConflictException('You are already in this guild.');
    // A block with the leader, or the minor rule, looks like a missing guild.
    if ((await isBlockedBetween(tx, userId, guild.leaderId)) || (await hiddenFromMinor(tx, userId, [guild.leaderId])).size) throw new NotFoundException('Guild not found.');
    const count = await tx.guildMember.count({ where: { userId } });
    if (count >= GUILD_LIMITS.maxPerUser) throw new ConflictException(`You can be in at most ${GUILD_LIMITS.maxPerUser} guilds. Leave one to join another.`);
    // The joining athlete's free limit (also when a leader accepts their request).
    const joiner = await tx.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
    if (joiner) await this.entitlements.assertFreeLimitLocked(tx, joiner, 'guildsJoined', async () => count);
    if (guild._count.members >= guildMemberCap(guild.level)) throw new ConflictException(`This guild is full (${guildMemberCap(guild.level)} members at level ${guild.level}).`);
  }

  private async addMember(guild: GuildRow, userId: string, via: 'open' | 'code' | 'request' | 'invite'): Promise<void> {
    const [profile, character] = await Promise.all([
      this.prisma.profile.findUniqueOrThrow({ where: { userId } }),
      this.prisma.character.findUniqueOrThrow({ where: { userId }, select: { name: true } }),
    ]);
    await this.prisma.$transaction([
      this.prisma.guildMember.create({ data: { userId, guildId: guild.id, joinedLocalOn: todayFor(profile.utcOffsetMinutes) } }),
      this.prisma.guildJoinRequest.deleteMany({ where: { guildId: guild.id, userId } }),
      this.prisma.guildInvite.deleteMany({ where: { guildId: guild.id, inviteeId: userId } }),
    ]);
    await logGuild(this.prisma, guild.id, 'joined', { via }, userId);
    // The member is already in: telling the leader must never fail the join.
    try {
      const pending = await this.notifications.create([{ userId: guild.leaderId, category: 'guild', title: guild.name, body: `${character.name} joined the guild.`, data: { screen: 'guild', guildId: guild.id }, actorId: userId }]);
      void this.notifications.push(pending);
    } catch (err) {
      Sentry.captureException(err);
      this.logger.warn(`Could not notify the leader of guild ${guild.id} about a new member: ${err instanceof Error ? err.message : String(err)}`);
    }
    await this.progression.recalculate(userId, { type: 'guild_joined', ref: guild.id });
  }

  /** Set or replace the guild photo (leader or officer). It is shown inside the banner frame instead of the sigil; the old URL stops working. */
  @Feature('photo_uploads')
  @Put(':id/photo')
  async uploadPhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(photoUploadSchema)) body: z.infer<typeof photoUploadSchema>) {
    await this.requireRole(user.id, id, ['leader', 'officer']);
    const { bytes } = decodePhoto(body.data);
    const photoId = randomUUID();
    const columns = await this.storage.stash(PhotoStore.guildKey(id, photoId), new Uint8Array(bytes));
    let oldKey: string | null = null;
    try {
      const photo = await this.prisma.$transaction(async (tx) => {
        oldKey = (await tx.guildPhoto.findUnique({ where: { guildId: id }, select: { storageKey: true } }))?.storageKey ?? null;
        await tx.guildPhoto.deleteMany({ where: { guildId: id } });
        const created = await tx.guildPhoto.create({ data: { id: photoId, guildId: id, ...columns, mimeType: 'image/jpeg', byteSize: bytes.length, uploadedById: user.id }, select: { id: true } });
        await tx.guild.update({ where: { id }, data: { photoId: created.id } });
        return created;
      });
      await this.storage.discard(oldKey);
      return { photoUrl: guildPhotoPath(photo.id) };
    } catch (error) {
      await this.storage.discard(columns.storageKey);
      throw error;
    }
  }

  /** Remove the guild photo (leader or officer); the sigil shows again. */
  @HttpCode(204)
  @Delete(':id/photo')
  async removePhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.requireRole(user.id, id, ['leader', 'officer']);
    const photo = await this.prisma.guildPhoto.findUnique({ where: { guildId: id }, select: { storageKey: true } });
    await this.prisma.$transaction([
      this.prisma.guildPhoto.deleteMany({ where: { guildId: id } }),
      this.prisma.guild.update({ where: { id }, data: { photoId: null } }),
    ]);
    await this.storage.discard(photo?.storageKey);
  }

  /** Leader only. Members, requests, events, photo, logs and duels cascade with the guild row; its challenges are deleted explicitly. */
  @HttpCode(204)
  @Delete(':id')
  async disband(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.requireRole(user.id, id, ['leader']);
    await this.prisma.$transaction(async (tx) => {
      await tx.challenge.deleteMany({ where: { scope: 'guild', guildId: id } });
      await tx.guild.delete({ where: { id } });
    });
  }

  @Post(':id/join')
  async join(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(joinSchema)) body: z.infer<typeof joinSchema>) {
    const guild = await this.prisma.guild.findUnique({ where: { id }, include: { _count: { select: { members: true } } } });
    if (!guild) throw new NotFoundException('Guild not found.');
    // An open invite lets you in without the code (app builds without the invite panel join this way).
    const invite = guild.isOpen ? null : await this.openInvite(user.id, id);
    if (invite && body.inviteCode?.toUpperCase() !== guild.inviteCode) {
      await this.joinByInvite(user.id, guild, invite.inviterId);
      return this.detail(user, id);
    }
    await this.assertCanJoin(this.prisma, user.id, guild);
    if (!guild.isOpen && body.inviteCode?.toUpperCase() !== guild.inviteCode) throw new ForbiddenException('This guild is invitation-only. Enter the invite code, or ask to join.');
    await this.addMember(guild, user.id, guild.isOpen ? 'open' : 'code');
    return this.detail(user, id);
  }

  // ───────────────────────── Join requests ─────────────────────────

  /** Ask to join an invitation-only guild. Leaders and officers are told. */
  @Post(':id/requests')
  async request(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(requestSchema)) body: z.infer<typeof requestSchema>) {
    const guild = await this.prisma.guild.findUnique({ where: { id }, include: { _count: { select: { members: true } } } });
    if (!guild) throw new NotFoundException('Guild not found.');
    if (guild.isOpen) throw new ConflictException('This guild is open: join it directly.');
    // Already invited: asking to join is a yes (app builds without the invite panel answer this way).
    const invite = await this.openInvite(user.id, id);
    if (invite) {
      await this.joinByInvite(user.id, guild, invite.inviterId);
      return this.detail(user, id);
    }
    await this.assertCanJoin(this.prisma, user.id, guild);
    const existing = await this.prisma.guildJoinRequest.findUnique({ where: { guildId_userId: { guildId: id, userId: user.id } } });
    if (!existing) {
      await this.prisma.guildJoinRequest.create({ data: { guildId: id, userId: user.id, message: body.message } });
      const [character, managers] = await Promise.all([
        this.prisma.character.findUniqueOrThrow({ where: { userId: user.id }, select: { name: true } }),
        this.prisma.guildMember.findMany({ where: { guildId: id, role: { in: ['leader', 'officer'] } }, select: { userId: true } }),
      ]);
      const pending = await this.notifications.create(managers.map((m) => ({ userId: m.userId, category: 'social' as const, title: guild.name, body: `${character.name} asked to join the guild.`, data: { screen: 'guild', guildId: id, tab: 'members' }, actorId: user.id, group: `guild-join:${id}` })));
      void this.notifications.push(pending);
    }
    return this.detail(user, id);
  }

  @HttpCode(204)
  @Delete(':id/requests')
  async cancelRequest(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.prisma.guildJoinRequest.deleteMany({ where: { guildId: id, userId: user.id } });
  }

  @Get(':id/requests')
  async requests(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.requireRole(user.id, id, ['leader', 'officer']);
    const rows = await this.prisma.guildJoinRequest.findMany({ where: { guildId: id }, orderBy: { createdAt: 'asc' } });
    const cards = await cardsFor(this.prisma, rows.map((r) => r.userId));
    return { requests: rows.filter((r) => cards.has(r.userId)).map((r) => ({ message: r.message, createdAt: r.createdAt, player: cards.get(r.userId)! })) };
  }

  @Post(':id/requests/:userId/accept')
  async accept(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.requireRole(user.id, id, ['leader', 'officer']);
    const request = await this.prisma.guildJoinRequest.findUnique({ where: { guildId_userId: { guildId: id, userId } } });
    if (!request) throw new NotFoundException('Request not found.');
    const guild = await this.prisma.guild.findUniqueOrThrow({ where: { id }, include: { _count: { select: { members: true } } } });
    try {
      await this.assertCanJoin(this.prisma, userId, guild);
    } catch (error) {
      // They can no longer join (now in five guilds, or the guild filled up): the request lapses.
      if (!(error instanceof ConflictException && /full/.test(error.message))) await this.prisma.guildJoinRequest.deleteMany({ where: { guildId: id, userId } });
      throw error;
    }
    await this.addMember(guild, userId, 'request');
    const pending = await this.notifications.create([{ userId, category: 'social', title: guild.name, body: 'Your request was accepted. Welcome to the guild.', data: { screen: 'guild', guildId: id }, actorId: user.id }]);
    void this.notifications.push(pending);
    return this.requests(user, id);
  }

  /** Declining is silent: the athlete simply sees their request is gone. */
  @Post(':id/requests/:userId/decline')
  async decline(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.requireRole(user.id, id, ['leader', 'officer']);
    await this.prisma.guildJoinRequest.deleteMany({ where: { guildId: id, userId } });
    return this.requests(user, id);
  }

  // ───────────────────────── Invites ─────────────────────────

  /** Pending invites to the athlete, newest first. Lapsed ones, and guilds that would now be hidden from them, are left out. */
  private async myInvites(userId: string) {
    await this.prisma.guildInvite.deleteMany({ where: { inviteeId: userId, createdAt: { lte: inviteCutoff() } } });
    const rows = await this.prisma.guildInvite.findMany({
      where: { inviteeId: userId },
      orderBy: { createdAt: 'desc' },
      include: { guild: { include: { _count: { select: { members: true } } } } },
    });
    const visible = [];
    for (const r of rows) {
      if ((await isBlockedBetween(this.prisma, userId, r.inviterId)) || (await isBlockedBetween(this.prisma, userId, r.guild.leaderId))) continue;
      if ((await hiddenFromMinor(this.prisma, userId, [r.inviterId, r.guild.leaderId])).size) continue;
      visible.push(r);
    }
    const cards = await cardsFor(this.prisma, visible.map((r) => r.inviterId));
    return visible.map((r) => ({ id: r.id, createdAt: r.createdAt, guild: publicGuild(r.guild, r.guild._count.members), inviter: cards.get(r.inviterId) ?? null }));
  }

  /** Leaders and officers: their friends, and whether each can be invited. Blocked friends, and friends the minor rule hides, are left out. */
  @Get(':id/invites')
  async inviteOptions(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.requireRole(user.id, id, ['leader', 'officer']);
    const guild = await this.prisma.guild.findUniqueOrThrow({ where: { id }, include: { _count: { select: { members: true } } } });
    const friends = await friendIds(this.prisma, user.id);
    const hidden = new Set<string>();
    for (const f of friends) {
      if ((await isBlockedBetween(this.prisma, f, guild.leaderId)) || (await hiddenFromMinor(this.prisma, f, [user.id, guild.leaderId])).size) hidden.add(f);
    }
    const shown = friends.filter((f) => !hidden.has(f));
    const [cards, members, invites, counts] = await Promise.all([
      cardsFor(this.prisma, shown),
      this.prisma.guildMember.findMany({ where: { guildId: id, userId: { in: shown } }, select: { userId: true } }),
      this.prisma.guildInvite.findMany({ where: { guildId: id, inviteeId: { in: shown }, createdAt: { gt: inviteCutoff() } }, select: { inviteeId: true } }),
      this.prisma.guildMember.groupBy({ by: ['userId'], where: { userId: { in: shown } }, _count: { _all: true } }),
    ]);
    const inGuild = new Set(members.map((m) => m.userId));
    const invited = new Set(invites.map((i) => i.inviteeId));
    const full = new Map(counts.map((c) => [c.userId, c._count._all >= GUILD_LIMITS.maxPerUser]));
    const status = (f: string): 'member' | 'invited' | 'max_guilds' | 'available' => (inGuild.has(f) ? 'member' : invited.has(f) ? 'invited' : full.get(f) ? 'max_guilds' : 'available');
    // By name only: a row must not move when its invite is sent or withdrawn, or the next tap lands on someone else.
    const options = shown
      .filter((f) => cards.has(f))
      .map((f) => ({ status: status(f), player: cards.get(f)! }))
      .sort((a, b) => a.player.name.localeCompare(b.player.name));
    return { friends: options, guildFull: guild._count.members >= guildMemberCap(guild.level), inviteDays: GUILD_LIMITS.inviteDays };
  }

  /** Invite a friend who is already on Ascensis. They are told, and can accept even if the guild is closed. */
  @Post(':id/invites')
  async invite(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(inviteSchema)) body: z.infer<typeof inviteSchema>) {
    await this.requireRole(user.id, id, ['leader', 'officer']);
    const guild = await this.prisma.guild.findUniqueOrThrow({ where: { id }, include: { _count: { select: { members: true } } } });
    const inviteeId = body.userId;
    // Not a friend, blocked, or hidden by the minor rule: all look the same.
    if (!(await friendIds(this.prisma, user.id)).includes(inviteeId)) throw new NotFoundException('You can only invite friends.');
    if ((await isBlockedBetween(this.prisma, inviteeId, guild.leaderId)) || (await hiddenFromMinor(this.prisma, inviteeId, [user.id, guild.leaderId])).size) throw new NotFoundException('You can only invite friends.');
    if (await this.prisma.guildMember.findUnique({ where: { userId_guildId: { userId: inviteeId, guildId: id } } })) throw new ConflictException('They are already in this guild.');
    if ((await this.prisma.guildMember.count({ where: { userId: inviteeId } })) >= GUILD_LIMITS.maxPerUser) throw new ConflictException(`They are already in ${GUILD_LIMITS.maxPerUser} guilds.`);
    if (guild._count.members >= guildMemberCap(guild.level)) throw new ConflictException(`This guild is full (${guildMemberCap(guild.level)} members at level ${guild.level}).`);

    await this.prisma.guildInvite.deleteMany({ where: { guildId: id, createdAt: { lte: inviteCutoff() } } });
    const existing = await this.prisma.guildInvite.findUnique({ where: { guildId_inviteeId: { guildId: id, inviteeId } } });
    if (!existing) {
      if ((await this.prisma.guildInvite.count({ where: { guildId: id } })) >= GUILD_LIMITS.maxPendingInvites) throw new ConflictException(`A guild can have ${GUILD_LIMITS.maxPendingInvites} invites waiting at once.`);
      try {
        await this.prisma.guildInvite.create({ data: { guildId: id, inviterId: user.id, inviteeId } });
      } catch (error) {
        // Sent twice at once: the other request created it and sent the notification.
        if ((error as { code?: string }).code === 'P2002') return this.inviteOptions(user, id);
        throw error;
      }
      const character = await this.prisma.character.findUniqueOrThrow({ where: { userId: user.id }, select: { name: true } });
      const pending = await this.notifications.create([{ userId: inviteeId, category: 'social', title: guild.name, body: `${character.name} invited you to join the guild.`, data: { screen: 'guild', guildId: id }, actorId: user.id }]);
      void this.notifications.push(pending);
    }
    return this.inviteOptions(user, id);
  }

  /** Withdraw an invite (leader or officer). */
  @Delete(':id/invites/:userId')
  async cancelInvite(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.requireRole(user.id, id, ['leader', 'officer']);
    await this.prisma.guildInvite.deleteMany({ where: { guildId: id, inviteeId: userId } });
    return this.inviteOptions(user, id);
  }

  /** Accept an invite: the same rules as joining (blocks, the minor rule, 5 guilds, the member cap), without the invite code. */
  @Post('invites/:inviteId/accept')
  async acceptInvite(@CurrentUser() user: AuthUser, @Param('inviteId', ParseUUIDPipe) inviteId: string) {
    const row = await this.prisma.guildInvite.findFirst({ where: { id: inviteId, inviteeId: user.id }, select: { guildId: true } });
    const invite = row ? await this.openInvite(user.id, row.guildId) : null;
    if (!invite) throw new NotFoundException('This invite is no longer open.');
    const guild = await this.prisma.guild.findUniqueOrThrow({ where: { id: invite.guildId }, include: { _count: { select: { members: true } } } });
    await this.joinByInvite(user.id, guild, invite.inviterId);
    return this.detail(user, guild.id);
  }

  /** The athlete's open invite to a guild: not lapsed, and not from someone they blocked or the minor rule hides. */
  private async openInvite(userId: string, guildId: string) {
    const invite = await this.prisma.guildInvite.findFirst({ where: { guildId, inviteeId: userId, createdAt: { gt: inviteCutoff() } }, select: { id: true, guildId: true, inviterId: true, createdAt: true } });
    if (!invite) return null;
    if ((await isBlockedBetween(this.prisma, userId, invite.inviterId)) || (await hiddenFromMinor(this.prisma, userId, [invite.inviterId])).size) return null;
    return invite;
  }

  /** Join through an invite (the usual join checks apply) and tell the inviter. */
  private async joinByInvite(userId: string, guild: GuildRow & { _count: { members: number } }, inviterId: string): Promise<void> {
    await this.assertCanJoin(this.prisma, userId, guild);
    await this.addMember(guild, userId, 'invite');
    // The leader already hears that someone joined.
    if (inviterId !== guild.leaderId) {
      const character = await this.prisma.character.findUniqueOrThrow({ where: { userId }, select: { name: true } });
      const pending = await this.notifications.create([{ userId: inviterId, category: 'social', title: guild.name, body: `${character.name} accepted your invite.`, data: { screen: 'guild', guildId: guild.id }, actorId: userId }]);
      void this.notifications.push(pending);
    }
  }

  /** Declining is silent, like declining a join request. */
  @HttpCode(204)
  @Post('invites/:inviteId/decline')
  async declineInvite(@CurrentUser() user: AuthUser, @Param('inviteId', ParseUUIDPipe) inviteId: string): Promise<void> {
    await this.prisma.guildInvite.deleteMany({ where: { id: inviteId, inviteeId: user.id } });
  }

  // ───────────────────────── Feed and cheers ─────────────────────────

  /**
   * What happened in the guild, newest first: members' workouts (headline
   * numbers only: no photos, routes, notes or heart rate) and guild moments.
   * Members only. Athletes who turned guild sharing off, and anyone muted,
   * blocked or hidden from a minor, never appear.
   */
  @Get(':id/feed')
  async feed(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(feedQuery)) query: z.infer<typeof feedQuery>) {
    await this.requireRole(user.id, id, ['leader', 'officer', 'member']);
    const members = (await this.prisma.guildMember.findMany({ where: { guildId: id }, select: { userId: true } })).map((m) => m.userId);
    const others = members.filter((m) => m !== user.id);
    const [sharing, mutes, blocks, minor] = await Promise.all([
      this.prisma.profile.findMany({ where: { userId: { in: members }, guildFeedVisible: true }, select: { userId: true, publicSessionDetails: true } }),
      this.prisma.mute.findMany({ where: { muterId: user.id, mutedId: { in: others } }, select: { mutedId: true } }),
      this.prisma.block.findMany({ where: { OR: [{ blockerId: user.id, blockedId: { in: others } }, { blockedId: user.id, blockerId: { in: others } }] }, select: { blockerId: true, blockedId: true } }),
      hiddenFromMinor(this.prisma, user.id, others),
    ]);
    const hidden = new Set([...mutes.map((m) => m.mutedId), ...blocks.map((b) => (b.blockerId === user.id ? b.blockedId : b.blockerId)), ...minor]);
    const visible = sharing.map((p) => p.userId).filter((u) => !hidden.has(u));
    const summaryOnly = new Set(sharing.filter((p) => !p.publicSessionDetails).map((p) => p.userId));

    const [cursorAt, cursorId] = query.cursor ? (query.cursor.split('_') as [string, string]) : [null, null];
    const after = cursorAt ? new Date(cursorAt) : null;
    const since = new Date(Date.now() - FEED_DAYS * 86_400_000);
    const page = after && !Number.isNaN(after.getTime()) ? { OR: [{ createdAt: { lt: after } }, { createdAt: after, id: { lt: cursorId! } }] } : {};
    const [activities, log] = await Promise.all([
      visible.length
        ? this.prisma.activity.findMany({
          where: {
            userId: { in: visible }, status: 'accepted', deletedAt: null, category: { in: ['fitness', 'sport'] }, startedAt: { gte: since },
            ...(after && !Number.isNaN(after.getTime()) ? { OR: [{ startedAt: { lt: after } }, { startedAt: after, id: { lt: cursorId! } }] } : {}),
          },
          orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
          take: query.limit + 1,
          select: { id: true, userId: true, typeKey: true, startedAt: true, localDate: true, durationSec: true, metrics: true, source: true, sourceApp: true, sourceDevice: true, sets: { orderBy: { position: 'asc' }, select: { exerciseKey: true, reps: true, weightKg: true, holdSec: true, distanceM: true, calories: true, style: true, isWarmup: true } } },
        })
        : Promise.resolve([]),
      this.prisma.guildLog.findMany({ where: { guildId: id, createdAt: { gte: since }, ...page }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: query.limit + 1 }),
    ]);
    type Entry = { at: Date; id: string } & ({ kind: 'activity'; row: (typeof activities)[number] } | { kind: 'moment'; row: (typeof log)[number] });
    const merged: Entry[] = [
      ...activities.map((row) => ({ kind: 'activity' as const, at: row.startedAt, id: row.id, row })),
      // A moment about someone hidden from the viewer is left out with them.
      ...log.filter((row) => !row.actorId || !hidden.has(row.actorId)).map((row) => ({ kind: 'moment' as const, at: row.createdAt, id: row.id, row })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    const entries = merged.slice(0, query.limit);
    const people = [...new Set(entries.flatMap((e) => (e.kind === 'activity' ? [e.row.userId] : e.row.actorId ? [e.row.actorId] : [])))];
    const activityIds = entries.flatMap((e) => (e.kind === 'activity' ? [e.row.id] : []));
    const [cards, reactionRows] = await Promise.all([
      cardsFor(this.prisma, people),
      activityIds.length ? this.prisma.activityReaction.findMany({ where: { activityId: { in: activityIds } }, select: { activityId: true, userId: true, emoji: true } }) : Promise.resolve([]),
    ]);
    const reactions = summariseReactions(reactionRows, user.id);
    const last = entries[entries.length - 1];
    type Item =
      | { kind: 'activity'; id: string; player: NonNullable<ReturnType<typeof cards.get>>; me: boolean; activity: ReturnType<typeof photoActivity>; photo: null; route: null; reactions: typeof EMPTY_REACTIONS }
      | { kind: 'moment'; id: string; type: string; at: Date; payload: unknown; player: NonNullable<ReturnType<typeof cards.get>> | null };
    return {
      items: entries.flatMap((e): Item[] => {
        if (e.kind === 'activity') {
          const player = cards.get(e.row.userId);
          if (!player) return [];
          return [{ kind: 'activity' as const, id: e.row.id, player, me: e.row.userId === user.id, activity: photoActivity(e.row, { details: true, heartRate: false, summaryOnly: e.row.userId !== user.id && summaryOnly.has(e.row.userId) }), photo: null, route: null, reactions: reactions.get(e.row.id) ?? EMPTY_REACTIONS }];
        }
        return [{ kind: 'moment' as const, id: e.row.id, type: e.row.kind, at: e.row.createdAt, payload: e.row.payload, player: e.row.actorId ? (cards.get(e.row.actorId) ?? null) : null }];
      }),
      nextCursor: merged.length > query.limit && last ? `${last.at.toISOString()}_${last.id}` : null,
    };
  }

  /**
   * Cheer a guild mate on: one push, from a person, never automatic. Each
   * athlete can be cheered once per guild per week, and each member has three
   * cheers a week to give. Athletes can turn cheers off in Privacy.
   */
  @Post(':id/members/:userId/cheer')
  async cheer(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.requireRole(user.id, id, ['leader', 'officer', 'member']);
    if (userId === user.id) throw new BadRequestException('You cannot cheer yourself on.');
    const target = await this.prisma.guildMember.findFirst({ where: { guildId: id, userId }, include: { user: { select: { profile: { select: { guildCheers: true } } } } } });
    if (!target || (await isBlockedBetween(this.prisma, user.id, userId)) || (await hiddenFromMinor(this.prisma, user.id, [userId])).size) throw new NotFoundException('Member not found.');
    if (!target.user.profile?.guildCheers) throw new ForbiddenException('This member has cheers turned off.');
    const week = weekOf(await this.today(user.id));
    const sent = await this.prisma.guildCheer.count({ where: { guildId: id, fromId: user.id, weekStart: week.start } });
    if (sent >= GUILD_LIMITS.maxCheersPerWeek) throw new ConflictException(`You have sent your ${GUILD_LIMITS.maxCheersPerWeek} cheers for this week.`);
    try {
      await this.prisma.guildCheer.create({ data: { guildId: id, fromId: user.id, toId: userId, weekStart: week.start } });
    } catch {
      throw new ConflictException('Someone already cheered them on this week.');
    }
    const [guild, me] = await Promise.all([
      this.prisma.guild.findUniqueOrThrow({ where: { id }, select: { name: true } }),
      this.prisma.character.findUniqueOrThrow({ where: { userId: user.id }, select: { name: true } }),
    ]);
    const item: NewNotification = { userId, category: 'cheer', title: `${me.name} is cheering you on`, body: `From ${guild.name}: whatever you do this week, your guild has your back.`, data: { screen: 'guild', guildId: id }, actorId: user.id };
    void this.notifications.push(await this.notifications.create([item]));
    return { cheersLeft: GUILD_LIMITS.maxCheersPerWeek - sent - 1 };
  }

  // ───────────────────────── Membership ─────────────────────────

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
    await this.removeMember(id, userId, true);
  }

  private async requireRole(userId: string, guildId: string, roles: string[]) {
    const membership = await this.prisma.guildMember.findFirst({ where: { userId, guildId } });
    if (!membership) throw new NotFoundException('Guild not found.');
    if (!roles.includes(membership.role)) throw new ForbiddenException('Your guild role does not allow this.');
    return membership;
  }

  /** Remove a member, banking what they contributed. Leadership passes on; an empty guild dissolves. */
  private async removeMember(guildId: string, userId: string, removed = false): Promise<void> {
    let dissolved = false;
    await this.prisma.$transaction(async (tx) => {
      const member = await tx.guildMember.findFirstOrThrow({ where: { userId, guildId } });
      await tx.guildMember.delete({ where: { userId_guildId: { userId, guildId } } });
      // Their place at upcoming group sessions goes with them.
      await tx.guildEventRsvp.deleteMany({ where: { userId, event: { guildId, startsAt: { gte: new Date() } } } });
      const remaining = await tx.guildMember.findMany({ where: { guildId }, orderBy: [{ joinedAt: 'asc' }] });
      if (remaining.length === 0) {
        // Guild challenges hold a plain guildId, so they do not cascade; their participants do.
        await tx.challenge.deleteMany({ where: { scope: 'guild', guildId } });
        await tx.guild.delete({ where: { id: guildId } });
        dissolved = true;
        return;
      }
      remaining.sort((a, b) => roleOrder[a.role] - roleOrder[b.role] || a.joinedAt.getTime() - b.joinedAt.getTime());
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
      // A removal is not announced to the guild; leaving is.
      if (!removed) await logGuild(tx, guildId, 'left', {}, userId);
    });
    // The last member left: the guild and its photo row are gone, so clear its photos in R2.
    if (dissolved) await this.storage.discardPrefix(`guild-photos/${guildId}/`);
  }
}
