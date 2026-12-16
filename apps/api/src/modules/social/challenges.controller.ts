import { addDays, challengeTargetRange, questSafetyIssues, type QuestCategory, type QuestDefinition, type QuestObjective } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Challenge, Prisma } from '../../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { SOCIAL_REWARDS } from '../progression/social-sync.js';
import { cardsFor, friendIds, hiddenMemberCard } from './players.js';
import { EntitlementsService } from '../billing/entitlements.service.js';

export const CHALLENGE_RULES = {
  minDays: 7,
  maxDays: 31,
  /** Challenges an athlete can be in at the same time. */
  maxActivePerUser: 3,
  /** Flat reward for athlete-created challenges, so creating many small ones cannot farm XP. */
  userCreatedRewardXp: 50,
  /** Challenges an athlete can create in any seven days, so the flat reward cannot be farmed. */
  maxCreatedPerWeek: 3,
  maxInvites: 20,
} as const;

const filter = z
  .object({
    categories: z.array(z.enum(['fitness', 'sport', 'lifestyle'])).max(3).optional(),
    typeKeys: z.array(z.string().max(40)).max(12).optional(),
    disciplineKeys: z.array(z.string().max(40)).max(12).optional(),
    minDurationMin: z.number().min(0).max(240).optional(),
    trainingOnly: z.boolean().optional(),
    recoveryOnly: z.boolean().optional(),
  })
  .optional();

// The objective vocabulary offered for athlete-created challenges.
export const objectiveSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('activity_count'), filter, target: z.number().int().min(1).max(100_000) }),
  z.object({ kind: z.literal('activity_minutes'), filter, target: z.number().int().min(1).max(1_000_000) }),
  z.object({ kind: z.literal('distance_km'), filter, target: z.number().min(1).max(1_000_000) }),
  z.object({ kind: z.literal('active_days'), filter, target: z.number().int().min(1).max(31) }),
  z.object({ kind: z.literal('rest_days'), target: z.number().int().min(1).max(31) }),
  z.object({ kind: z.literal('habit_days'), habit: z.enum(['sleep_in_band', 'hydration_goal', 'nutrition_logged']), target: z.number().int().min(1).max(31) }),
]);

const createSchema = z.object({
  scope: z.enum(['individual', 'friends', 'guild']),
  title: z.string().trim().min(3).max(60),
  description: z.string().trim().max(400).default(''),
  objective: objectiveSchema,
  durationDays: z.number().int().min(CHALLENGE_RULES.minDays).max(CHALLENGE_RULES.maxDays),
  inviteUserIds: z.array(z.uuid()).max(CHALLENGE_RULES.maxInvites).default([]),
  /** Which of your guilds a guild challenge is for. Optional when you are in exactly one. */
  guildId: z.uuid().optional(),
  /** 0 starts today, 1 starts tomorrow so everyone gets full days. */
  startsIn: z.number().int().min(0).max(1).default(0),
});

const communitySchema = createSchema.omit({ scope: true, inviteUserIds: true, startsIn: true }).extend({
  rewardXp: z.number().int().min(0).max(SOCIAL_REWARDS.maxChallengeRewardXp).default(150),
  startsOn: z.iso.date().optional(),
  universeKey: z.string().max(40).optional(),
});

/**
 * Run the quest safety guardrails against a challenge objective. Personal
 * targets are also held to the range for the challenge's own length, and
 * athlete-created ones (`minimum`) may not be so small they finish at once.
 */
export function assertSafeChallenge(objective: QuestObjective, days: number, rewardXp: number, collective: boolean, { minimum = false }: { minimum?: boolean } = {}): void {
  const category: QuestCategory = collective ? 'community' : days <= 7 ? 'weekly' : 'monthly';
  // Scale weekly limits to the challenge length for multi-week personal challenges.
  const probe: QuestDefinition = { key: 'challenge', category, title: 't', description: 'd', objective, reward: { xp: Math.min(rewardXp, 200) } };
  const issues = questSafetyIssues(probe);
  if (issues.length > 0) {
    throw new BadRequestException({ message: 'This challenge asks for more than is healthy. Ease the target.', issues: issues.map((i) => ({ ...i, field: 'objective' })), code: 'unsafe_challenge' });
  }
  if (collective) return;
  const range = challengeTargetRange(objective, days);
  const target = (objective as { target?: number }).target ?? 0;
  if (range && target > range.max) {
    throw new BadRequestException({ message: 'This challenge asks for more than is healthy. Ease the target.', issues: [{ code: 'over_range', severity: 'error', message: `At most ${range.max} for a ${days}-day challenge.`, field: 'objective' }], code: 'unsafe_challenge' });
  }
  if (minimum && range && target < range.min) {
    throw new BadRequestException({ message: `Aim a little higher: at least ${range.min} for a ${days}-day challenge.`, issues: [{ code: 'under_range', severity: 'error', message: `At least ${range.min} for a ${days}-day challenge.`, field: 'objective' }], code: 'trivial_challenge' });
  }
}

@Feature('challenges')
@Controller()
export class ChallengesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly progression: ProgressionService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get('challenges')
  async list(@CurrentUser() user: AuthUser) {
    await this.progression.ensureFresh(user.id);
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const today = todayFor(profile.utcOffsetMinutes);
    const guildIds = (await this.prisma.guildMember.findMany({ where: { userId: user.id }, select: { guildId: true } })).map((m) => m.guildId);
    const organisationIds = (await this.prisma.organisationMember.findMany({ where: { userId: user.id }, select: { organisationId: true } })).map((m) => m.organisationId);

    const [mine, open] = await Promise.all([
      this.prisma.challengeParticipant.findMany({ where: { userId: user.id }, include: { challenge: { include: { _count: { select: { participants: true } } } } }, orderBy: { joinedAt: 'desc' }, take: 60 }),
      this.prisma.challenge.findMany({
        where: {
          endsOn: { gte: today },
          participants: { none: { userId: user.id } },
          OR: [{ scope: 'community' }, ...(guildIds.length ? [{ scope: 'guild' as const, guildId: { in: guildIds } }] : []), ...(organisationIds.length ? [{ scope: 'organisation' as const, organisationId: { in: organisationIds } }] : [])],
        },
        include: { _count: { select: { participants: true } } },
        orderBy: { endsOn: 'asc' },
        take: 30,
      }),
    ]);
    const shape = (c: Challenge & { _count: { participants: number } }, entry?: { status: string; progress: number }) => ({
      id: c.id, scope: c.scope, title: c.title, description: c.description, objective: c.objective, startsOn: c.startsOn, endsOn: c.endsOn, rewardXp: c.rewardXp,
      participants: c._count.participants, state: c.endsOn < today ? 'ended' : c.startsOn > today ? 'upcoming' : 'running',
      myStatus: entry?.status ?? null, myProgress: entry?.progress ?? 0, target: (c.objective as { target?: number }).target ?? 0,
    });
    const views = mine.map((m) => shape(m.challenge, m));
    return {
      capacity: { used: await this.activeCount(user.id, today), max: CHALLENGE_RULES.maxActivePerUser },
      active: views.filter((v) => v.state !== 'ended' && v.myStatus !== 'invited'),
      invitations: views.filter((v) => v.state !== 'ended' && v.myStatus === 'invited'),
      past: views.filter((v) => v.state === 'ended'),
      discover: open.map((c) => shape(c)),
    };
  }

  /** Create a personal, friends-only or guild challenge. Its reward is fixed by the server. Included with the app. */
  @Post('challenges')
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const me = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true } });
    if (!me) throw new ConflictException('Create your character first.');
    assertSafeChallenge(body.objective as QuestObjective, body.durationDays, CHALLENGE_RULES.userCreatedRewardXp, false, { minimum: true });
    // Free: one challenge of your own running at a time. Joining others' is always free.
    const today = todayFor(profile.utcOffsetMinutes);

    let guildId: string | null = null;
    let invitees: string[] = [];
    if (body.scope === 'guild') {
      const memberships = await this.prisma.guildMember.findMany({ where: { userId: user.id }, select: { guildId: true } });
      if (memberships.length === 0) throw new ConflictException('Join a guild to create a guild challenge.');
      if (body.guildId) {
        if (!memberships.some((m) => m.guildId === body.guildId)) throw new ForbiddenException('You can only create challenges for guilds you are in.');
        guildId = body.guildId;
      } else if (memberships.length === 1) {
        guildId = memberships[0]!.guildId;
      } else {
        throw new BadRequestException('Choose which of your guilds this challenge is for.');
      }
    }
    if (body.scope === 'friends') {
      const friends = new Set(await friendIds(this.prisma, user.id));
      invitees = [...new Set(body.inviteUserIds)].filter((id) => id !== user.id);
      if (invitees.length === 0) throw new BadRequestException('Invite at least one friend.');
      // Friends-only means friends only: you cannot pull strangers into a challenge.
      if (invitees.some((id) => !friends.has(id))) throw new ForbiddenException('You can only invite your friends.');
    }

    const startsOn = addDays(todayFor(profile.utcOffsetMinutes), body.startsIn);
    const challenge = await this.prisma.$transaction(async (tx) => {
      await this.entitlements.assertFreeLimitLocked(tx, user, 'activeChallengesCreated', () =>
        tx.challenge.count({ where: { creatorId: user.id, scope: { in: ['individual', 'friends', 'guild'] }, endsOn: { gte: today } } }));
      const active = await tx.challengeParticipant.count({ where: { userId: user.id, status: { in: ['joined', 'completed'] }, challenge: { endsOn: { gte: today } } } });
      if (active >= CHALLENGE_RULES.maxActivePerUser) throw new ConflictException(`You can take part in at most ${CHALLENGE_RULES.maxActivePerUser} challenges at once.`);
      const createdThisWeek = await tx.challenge.count({ where: { creatorId: user.id, scope: { in: ['individual', 'friends', 'guild'] }, createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } });
      if (createdThisWeek >= CHALLENGE_RULES.maxCreatedPerWeek) throw new ConflictException(`You can create ${CHALLENGE_RULES.maxCreatedPerWeek} challenges a week. Join an open one in the meantime.`);
      return tx.challenge.create({
        data: {
          scope: body.scope, title: body.title, description: body.description, objective: body.objective as unknown as Prisma.InputJsonValue, creatorId: user.id, guildId,
          startsOn, endsOn: addDays(startsOn, body.durationDays - 1), rewardXp: CHALLENGE_RULES.userCreatedRewardXp,
          participants: { create: [{ userId: user.id, status: 'joined' }, ...invitees.map((id) => ({ userId: id, status: 'invited' as const }))] },
        },
      });
    });
    if (invitees.length > 0) {
      const pending = await this.notifications.create(
        invitees.map((id) => ({ userId: id, category: 'challenge' as const, title: 'Challenge invitation', body: `${me.name} invites you to "${body.title}".`, data: { screen: 'challenge', challengeId: challenge.id }, actorId: user.id })),
      );
      void this.notifications.push(pending);
    }
    await this.progression.recalculate(user.id, { type: 'challenge_created', ref: challenge.id });
    return this.get(user, challenge.id);
  }

  /** Community-wide events are created by staff and carry a configurable (bounded) reward. */
  @Roles('ADMIN')
  @Post('admin/challenges')
  async createCommunity(@CurrentUser() user: AuthUser, @Body(new ZodPipe(communitySchema)) body: z.infer<typeof communitySchema>) {
    assertSafeChallenge(body.objective as QuestObjective, body.durationDays, body.rewardXp, false);
    const startsOn = body.startsOn ?? new Date().toISOString().slice(0, 10);
    return this.prisma.challenge.create({
      data: {
        scope: 'community', title: body.title, description: body.description, objective: body.objective as unknown as Prisma.InputJsonValue, creatorId: user.id,
        universeKey: body.universeKey ?? 'common_realm', startsOn, endsOn: addDays(startsOn, body.durationDays - 1), rewardXp: body.rewardXp,
      },
    });
  }

  @Get('challenges/:id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const challenge = await this.visible(user.id, id);
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { utcOffsetMinutes: true } });
    const today = todayFor(profile.utcOffsetMinutes);
    const entries = await this.prisma.challengeParticipant.findMany({ where: { challengeId: id, status: { in: ['joined', 'completed'] } }, orderBy: [{ progress: 'desc' }, { joinedAt: 'asc' }], take: 100 });
    const pending = await this.prisma.challengeParticipant.findMany({ where: { challengeId: id, status: 'invited' }, orderBy: { joinedAt: 'asc' }, take: CHALLENGE_RULES.maxInvites, select: { userId: true } });
    const cards = await cardsFor(this.prisma, [...entries.map((e) => e.userId), ...pending.map((p) => p.userId), ...(challenge.creatorId ? [challenge.creatorId] : [])]);
    const mine = await this.prisma.challengeParticipant.findUnique({ where: { challengeId_userId: { challengeId: id, userId: user.id } } });
    const target = (challenge.objective as { target?: number }).target ?? 0;
    // Staff-made community events have no athlete creator worth naming.
    const creator = challenge.creatorId && challenge.scope !== 'community' ? cards.get(challenge.creatorId) ?? null : null;
    const visibleIds = await this.visibleClubMembers(user.id, challenge);
    return {
      challenge: { ...challenge, target },
      state: challenge.endsOn < today ? 'ended' : challenge.startsOn > today ? 'upcoming' : 'running',
      creator,
      isCreator: challenge.creatorId === user.id,
      invited: pending.map((p) => cards.get(p.userId)).filter((c) => !!c),
      myStatus: mine?.status ?? null,
      myProgress: mine?.progress ?? 0,
      /** When you reached the goal (null until then): the date on your medal's share card. */
      myCompletedAt: mine?.completedAt ?? null,
      standings: entries.map((e, i) => {
        const hidden = visibleIds !== null && !visibleIds.has(e.userId);
        return { position: i + 1, progress: e.progress, completed: e.status === 'completed', isMe: e.userId === user.id, hidden, player: hidden ? hiddenMemberCard(i + 1) : cards.get(e.userId) };
      }).filter((s) => s.player),
    };
  }

  /**
   * In a creator club, members don't see each other: only the organisers, people who
   * put themselves on the club leaderboard, and themselves. Organisers see everyone.
   * Null when nothing is hidden.
   */
  private async visibleClubMembers(viewerId: string, challenge: Challenge): Promise<Set<string> | null> {
    if (challenge.scope !== 'organisation' || !challenge.organisationId) return null;
    const organisation = await this.prisma.organisation.findUnique({ where: { id: challenge.organisationId }, select: { ownerId: true, influencer: { select: { id: true } } } });
    if (!organisation?.influencer || organisation.ownerId === viewerId) return null;
    const rows = await this.prisma.organisationMember.findMany({
      where: { organisationId: challenge.organisationId, OR: [{ role: 'organiser' }, { showOnLeaderboard: true }, { userId: viewerId }] },
      select: { userId: true, role: true },
    });
    if (rows.some((r) => r.userId === viewerId && r.role === 'organiser')) return null;
    return new Set([viewerId, organisation.ownerId, ...rows.map((r) => r.userId)]);
  }

  @HttpCode(200)
  @Post('challenges/:id/join')
  async join(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const challenge = await this.visible(user.id, id);
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const today = todayFor(profile.utcOffsetMinutes);
    if (challenge.endsOn < today) throw new ConflictException('This challenge has ended.');
    const existing = await this.prisma.challengeParticipant.findUnique({ where: { challengeId_userId: { challengeId: id, userId: user.id } } });
    if (existing && existing.status !== 'invited') throw new ConflictException('You are already in this challenge.');
    if ((challenge.scope === 'friends' || challenge.scope === 'individual') && !existing) throw new ForbiddenException('This challenge is by invitation.');
    await this.assertCapacity(user.id, today);

    await this.prisma.challengeParticipant.upsert({
      where: { challengeId_userId: { challengeId: id, userId: user.id } },
      create: { challengeId: id, userId: user.id, status: 'joined' },
      update: { status: 'joined', joinedAt: new Date() },
    });
    await this.progression.recalculate(user.id, { type: 'challenge_joined', ref: id });
    return this.get(user, id);
  }

  /** Leave a challenge or decline an invitation. A reward already earned is kept. */
  @HttpCode(204)
  @Post('challenges/:id/leave')
  async leave(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const entry = await this.prisma.challengeParticipant.findUnique({ where: { challengeId_userId: { challengeId: id, userId: user.id } } });
    if (!entry) throw new NotFoundException('Challenge not found.');
    if (entry.status === 'completed') throw new ConflictException('You have already completed this challenge.');
    await this.prisma.challengeParticipant.delete({ where: { challengeId_userId: { challengeId: id, userId: user.id } } });
  }

  /** A challenge is visible to its participants, to guild mates (guild scope) and to everyone (community scope). */
  private async visible(userId: string, id: string): Promise<Challenge> {
    const challenge = await this.prisma.challenge.findUnique({ where: { id } });
    if (!challenge) throw new NotFoundException('Challenge not found.');
    if (challenge.scope === 'community') return challenge;
    const entry = await this.prisma.challengeParticipant.findUnique({ where: { challengeId_userId: { challengeId: id, userId } } });
    if (entry) return challenge;
    if (challenge.scope === 'organisation' && challenge.organisationId) {
      const membership = await this.prisma.organisationMember.findUnique({ where: { organisationId_userId: { organisationId: challenge.organisationId, userId } } });
      if (membership) return challenge;
    }
    if (challenge.scope === 'guild' && challenge.guildId) {
      const membership = await this.prisma.guildMember.findUnique({ where: { userId_guildId: { userId, guildId: challenge.guildId } } });
      if (membership) return challenge;
    }
    throw new NotFoundException('Challenge not found.');
  }

  /** Running challenges you are in, finished or not: finishing one early does not free its place until it ends. */
  private activeCount(userId: string, today: string): Promise<number> {
    return this.prisma.challengeParticipant.count({ where: { userId, status: { in: ['joined', 'completed'] }, challenge: { endsOn: { gte: today } } } });
  }

  private async assertCapacity(userId: string, today: string): Promise<void> {
    const active = await this.activeCount(userId, today);
    if (active >= CHALLENGE_RULES.maxActivePerUser) throw new ConflictException(`You can take part in at most ${CHALLENGE_RULES.maxActivePerUser} challenges at once.`);
  }
}
