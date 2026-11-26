import { addDays, currentGrade, DISCIPLINES, getDiscipline, gradeLabel, gradeOutlook, ladderStep, matHoursSince } from '@ascensis/engine';
import { toGradeRecord } from '../assessments/belts.js';
import { toEngineActivity } from '../progression/mappers.js';
import { Body, BadRequestException, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { assertSafeChallenge, objectiveSchema } from '../social/challenges.controller.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { assertNotBlocked } from '../moderation/safety.js';
import { guildWeekStats, utcToday, weekOf } from '../social/guild-rules.js';
import { cardsFor } from '../social/players.js';
import { guildPhotoPath } from '../users/photo.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { RequiresFeature, subscriptionRequired } from '../billing/requires-feature.js';
import { codeSchema, findActiveInfluencer } from '../referrals/codes.js';

const organisationSchema = z.object({ name: z.string().trim().min(2).max(100), kind: z.string().trim().min(2).max(40).default('club') });
const memberSchema = z.object({ userId: z.uuid(), role: z.enum(['member', 'organiser']).default('member') });
const templateSchema = z.object({ title: z.string().trim().min(3).max(60), description: z.string().trim().max(400).default(''), objective: objectiveSchema, rewardXp: z.number().int().min(0).max(50).default(0) });
const joinSchema = z.object({ code: codeSchema });
const launchSchema = z.object({ startsOn: z.iso.date(), durationDays: z.number().int().min(1).max(31) });

const beltsQuery = z.object({ discipline: z.enum(DISCIPLINES.filter((d) => d.milestoneLadder).map((d) => d.key) as [string, ...string[]]).default('bjj') });

const csv = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;

@Controller('organisations')
export class OrgsController {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService, private readonly entitlements: EntitlementsService) {}

  /** Starting an organisation needs the Organisations subscription. Joining one is free. */
  @RequiresFeature('organisations')
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(organisationSchema)) body: z.infer<typeof organisationSchema>) {
    return this.prisma.$transaction(async (tx) => {
      const organisation = await tx.organisation.create({ data: { ownerId: user.id, name: body.name, kind: body.kind } });
      await tx.organisationMember.create({ data: { organisationId: organisation.id, userId: user.id, role: 'organiser' } });
      return { organisation, myRole: 'organiser' };
    });
  }

  @Get('mine')
  async mine(@CurrentUser() user: AuthUser) {
    return this.prisma.organisationMember.findMany({ where: { userId: user.id }, orderBy: { joinedAt: 'asc' }, include: { organisation: { include: { _count: { select: { members: true, challenges: true } } } } } });
  }

  @Post(':id/members')
  async addMember(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(memberSchema)) body: z.infer<typeof memberSchema>) {
    await this.assertOrganiser(user.id, id);
    const [target, inviterProfile] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: body.userId }, select: { id: true, profile: { select: { discoverable: true, birthYear: true, hideFromMinors: true } } } }),
      this.prisma.profile.findUnique({ where: { userId: user.id }, select: { birthYear: true } }),
    ]);
    if (!target || !target.profile?.discoverable) throw new NotFoundException('Athlete cannot receive organisation invitations.');
    await assertNotBlocked(this.prisma, user.id, body.userId, 'Athlete cannot receive organisation invitations.');
    const year = new Date().getUTCFullYear();
    const targetMinor = target.profile.birthYear !== null && year - target.profile.birthYear < 18;
    const inviterMinor = inviterProfile?.birthYear !== null && inviterProfile?.birthYear !== undefined && year - inviterProfile.birthYear < 18;
    if (inviterMinor && !targetMinor && target.profile.hideFromMinors) throw new NotFoundException('Athlete cannot receive organisation invitations.');
    if (await this.prisma.organisationMember.findUnique({ where: { organisationId_userId: { organisationId: id, userId: body.userId } } })) throw new ConflictException('This athlete is already a member.');
    const pending = await this.prisma.organisationInvitation.findFirst({ where: { organisationId: id, userId: body.userId, acceptedAt: null, declinedAt: null } });
    if (pending) throw new ConflictException('This athlete already has a pending invitation.');
    const invitation = await this.prisma.organisationInvitation.create({ data: { organisationId: id, userId: body.userId, invitedById: user.id, role: body.role }, select: { id: true, organisationId: true, userId: true, role: true, createdAt: true } });
    const push = await this.notifications.create([{ userId: body.userId, category: 'organisation', title: 'Organisation invitation', body: 'You have been invited to join an organisation.', data: { screen: 'organisation-invitations', invitationId: invitation.id }, actorId: user.id }]);
    void this.notifications.push(push);
    return invitation;
  }

  /**
   * Join a creator's club with their code. Anyone can, at any time and in as many
   * clubs as they like: the code is the key, not how the account was first made.
   */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('join')
  async join(@CurrentUser() user: AuthUser, @Body(new ZodPipe(joinSchema)) body: z.infer<typeof joinSchema>) {
    const club = (await findActiveInfluencer(this.prisma, body.code))?.club;
    const notFound = 'No creator club uses that code.';
    if (!club) throw new NotFoundException(notFound);
    await assertNotBlocked(this.prisma, user.id, club.ownerId, notFound);
    // Same rule as invitations: an adult who hides from minors is not reachable by one.
    const [mine, owner] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId: user.id }, select: { birthYear: true } }),
      this.prisma.profile.findUnique({ where: { userId: club.ownerId }, select: { birthYear: true, hideFromMinors: true } }),
    ]);
    const year = new Date().getUTCFullYear();
    const minor = (birthYear: number | null | undefined) => birthYear !== null && birthYear !== undefined && year - birthYear < 18;
    if (minor(mine?.birthYear) && !minor(owner?.birthYear) && owner?.hideFromMinors) throw new NotFoundException(notFound);
    const membership = await this.prisma.organisationMember.upsert({
      where: { organisationId_userId: { organisationId: club.id, userId: user.id } },
      create: { organisationId: club.id, userId: user.id },
      update: {},
      select: { organisationId: true, role: true, joinedAt: true },
    });
    return { ...membership, organisation: { id: club.id, name: club.name } };
  }

  @Get('invitations')
  async invitations(@CurrentUser() user: AuthUser) {
    return this.prisma.organisationInvitation.findMany({ where: { userId: user.id, acceptedAt: null, declinedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true, role: true, createdAt: true, organisation: { select: { id: true, name: true, kind: true } } } });
  }

  @Post('invitations/:invitationId/accept')
  async acceptInvitation(@CurrentUser() user: AuthUser, @Param('invitationId', ParseUUIDPipe) invitationId: string) {
    const invitation = await this.prisma.organisationInvitation.findFirst({ where: { id: invitationId, userId: user.id, acceptedAt: null, declinedAt: null } });
    if (!invitation) throw new NotFoundException('Organisation invitation not found.');
    return this.prisma.$transaction(async (tx) => {
      const membership = await tx.organisationMember.upsert({ where: { organisationId_userId: { organisationId: invitation.organisationId, userId: user.id } }, create: { organisationId: invitation.organisationId, userId: user.id, role: invitation.role }, update: { role: invitation.role }, select: { organisationId: true, userId: true, role: true, joinedAt: true } });
      await tx.organisationInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      return membership;
    });
  }

  @Post('invitations/:invitationId/decline')
  async declineInvitation(@CurrentUser() user: AuthUser, @Param('invitationId', ParseUUIDPipe) invitationId: string) {
    const result = await this.prisma.organisationInvitation.updateMany({ where: { id: invitationId, userId: user.id, acceptedAt: null, declinedAt: null }, data: { declinedAt: new Date() } });
    if (result.count === 0) throw new NotFoundException('Organisation invitation not found.');
    return { declined: true };
  }

  // Declared after the fixed paths (mine, invitations) so they are not read as ids.
  /**
   * One organisation, as its members see it. Organisers also get pending invitations.
   * Members are shown by character name only: no emails, no personal details.
   */
  @Get(':id')
  async detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const me = await this.member(id, user.id);
    const organisation = await this.prisma.organisation.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, kind: true, ownerId: true, createdAt: true, influencer: { select: { id: true, code: true, name: true, active: true } } } });
    const organiser = organisation.ownerId === user.id || me.role === 'organiser';
    const creator = organisation.influencer;
    // A creator club is a public figure's audience: members see the organisers, not each other.
    const memberWhere = creator && !organiser ? { organisationId: id, OR: [{ role: 'organiser' }, { userId: organisation.ownerId }] } : { organisationId: id };
    const [members, templates, challenges, invitations, founders] = await Promise.all([
      this.prisma.organisationMember.findMany({ where: memberWhere, orderBy: { joinedAt: 'asc' }, select: { userId: true, role: true, joinedAt: true } }),
      this.prisma.organisationChallengeTemplate.findMany({ where: { organisationId: id, active: true }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, description: true, objective: true, rewardXp: true, createdAt: true } }),
      this.prisma.challenge.findMany({ where: { organisationId: id }, orderBy: { startsOn: 'desc' }, take: 20, select: { id: true, title: true, startsOn: true, endsOn: true, _count: { select: { participants: true } } } }),
      organiser ? this.prisma.organisationInvitation.findMany({ where: { organisationId: id, acceptedAt: null, declinedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true, userId: true, role: true, createdAt: true } }) : Promise.resolve([]),
      // Founding members: they signed up with the creator's code, then joined the club.
      creator ? this.prisma.referral.findMany({ where: { influencerId: creator.id, user: { organisationMemberships: { some: { organisationId: id } } } }, select: { userId: true } }) : Promise.resolve([]),
    ]);
    const founding = new Set(founders.map((f) => f.userId));
    // A creator club's guilds, ranked by this week's score (XP per member): the club's own league table.
    const clubGuilds = organisation.kind === 'creator' ? await this.prisma.guild.findMany({ where: { organisationId: id }, include: { _count: { select: { members: true } } } }) : [];
    const clubStats = await guildWeekStats(this.prisma, clubGuilds.map((g) => g.id), weekOf(utcToday()));
    const guilds = clubGuilds
      .map((g) => ({ id: g.id, name: g.name, tag: g.tag, emblem: g.emblem, photoUrl: guildPhotoPath(g.photoId), frame: g.frame, level: g.level, members: g._count.members, isOpen: g.isOpen, weekScore: clubStats.get(g.id)?.score ?? 0 }))
      .sort((a, b) => b.weekScore - a.weekScore || b.members - a.members);
    const cards = await cardsFor(this.prisma, [...members.map((m) => m.userId), ...invitations.map((i) => i.userId)]);
    return {
      organisation: { id: organisation.id, name: organisation.name, kind: organisation.kind, createdAt: organisation.createdAt },
      creator: creator ? { code: creator.code, name: creator.name, active: creator.active } : null,
      foundingMember: founding.has(user.id),
      membersHidden: !!creator && !organiser,
      myRole: me.role,
      isOwner: organisation.ownerId === user.id,
      canManage: organiser,
      members: members.map((m) => ({ ...m, isOwner: m.userId === organisation.ownerId, founding: founding.has(m.userId), player: cards.get(m.userId) ?? null })),
      templates,
      challenges: challenges.map(({ _count, ...c }) => ({ ...c, participants: _count.participants })),
      invitations: invitations.map((i) => ({ ...i, player: cards.get(i.userId) ?? null })),
      guilds,
    };
  }

  /** Leave an organisation, or (organisers) remove a member. The owner cannot be removed. */
  @HttpCode(204)
  @Delete(':id/members/:userId')
  async removeMember(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string): Promise<void> {
    const organisation = await this.prisma.organisation.findUnique({ where: { id }, select: { ownerId: true } });
    if (!organisation) throw new NotFoundException('Organisation not found.');
    if (userId === organisation.ownerId) throw new ConflictException('The owner cannot leave or be removed from their organisation.');
    if (userId !== user.id) await this.assertOrganiser(user.id, id);
    await this.member(id, userId);
    await this.prisma.organisationMember.delete({ where: { organisationId_userId: { organisationId: id, userId } } });
  }

  /** Retire a challenge template. Challenges already launched from it keep running. */
  @HttpCode(204)
  @Delete(':id/templates/:templateId')
  async retireTemplate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('templateId', ParseUUIDPipe) templateId: string): Promise<void> {
    // Tidying up stays possible after the plan lapses.
    await this.assertOrganiser(user.id, id, { plan: false });
    const result = await this.prisma.organisationChallengeTemplate.updateMany({ where: { id: templateId, organisationId: id, active: true }, data: { active: false } });
    if (result.count === 0) throw new NotFoundException('Challenge template not found.');
  }

  @Post(':id/templates')
  async createTemplate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(templateSchema)) body: z.infer<typeof templateSchema>) {
    await this.assertOrganiser(user.id, id);
    assertSafeChallenge(body.objective, 31, body.rewardXp, true);
    return this.prisma.organisationChallengeTemplate.create({ data: { organisationId: id, title: body.title, description: body.description, objective: body.objective as unknown as Prisma.InputJsonValue, rewardXp: body.rewardXp } });
  }

  @Post(':id/templates/:templateId/launch')
  async launch(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('templateId', ParseUUIDPipe) templateId: string, @Body(new ZodPipe(launchSchema)) body: z.infer<typeof launchSchema>) {
    await this.assertOrganiser(user.id, id);
    const template = await this.prisma.organisationChallengeTemplate.findFirst({ where: { id: templateId, organisationId: id, active: true } });
    if (!template) throw new NotFoundException('Challenge template not found.');
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { utcOffsetMinutes: true } });
    if (body.startsOn < todayFor(profile.utcOffsetMinutes)) throw new BadRequestException('An organisation challenge must start today or later.');
    return this.prisma.challenge.create({ data: { scope: 'organisation', title: template.title, description: template.description, objective: template.objective as Prisma.InputJsonValue, creatorId: user.id, organisationId: id, startsOn: body.startsOn, endsOn: addDays(body.startsOn, body.durationDays - 1), rewardXp: template.rewardXp } });
  }

  @Get(':id/roster.csv')
  async roster(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() response: Response) {
    await this.assertOrganiser(user.id, id);
    const rows = await this.prisma.organisationMember.findMany({ where: { organisationId: id }, orderBy: { joinedAt: 'asc' }, include: { user: { select: { id: true, email: true, profile: { select: { displayName: true } } } } } });
    const lines = ['user_id,display_name,role,joined_at', ...rows.map((row) => [row.user.id, row.user.profile?.displayName, row.role, row.joinedAt.toISOString()].map(csv).join(','))];
    response.type('text/csv').send(`${lines.join('\n')}\n`);
  }

  /**
   * Organisers: the academy's members by belt, with time at the belt and the
   * federation's minimum before the next grade, to help plan promotions.
   * Mat hours are shown only for members who share their sessions with the
   * organiser as their coach. Nothing here promotes anyone.
   */
  @Get(':id/belts')
  async belts(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(new ZodPipe(beltsQuery)) q: z.infer<typeof beltsQuery>) {
    await this.assertOrganiser(user.id, id);
    const discipline = getDiscipline(q.discipline)!;
    const members = await this.prisma.organisationMember.findMany({ where: { organisationId: id }, select: { userId: true, role: true } });
    const ids = members.map((m) => m.userId);
    const [milestones, consents, relationships] = await Promise.all([
      this.prisma.milestone.findMany({ where: { userId: { in: ids }, disciplineKey: discipline.key, kind: 'belt', deletedAt: null }, include: { assessments: { select: { status: true } } } }),
      this.prisma.coachConsent.findMany({ where: { coachId: user.id, clientId: { in: ids }, revokedAt: null }, select: { clientId: true } }),
      this.prisma.coachAttestation.findMany({ where: { coachId: user.id, athleteId: { in: ids }, disciplineKey: discipline.key, status: 'verified' }, select: { athleteId: true } }),
    ]);
    const shared = new Set(consents.map((c) => c.clientId));
    const promotable = new Set(relationships.map((r) => r.athleteId));
    const activities = shared.size
      ? await this.prisma.activity.findMany({ where: { userId: { in: [...shared] }, deletedAt: null, status: 'accepted', typeKey: { in: discipline.activityTypes } }, include: { sets: true } })
      : [];
    const cards = await cardsFor(this.prisma, ids);
    const now = new Date();
    const rows = members.map((m) => {
      const records = milestones.filter((r) => r.userId === m.userId).map(toGradeRecord);
      const outlook = gradeOutlook(discipline, records, now.toISOString());
      const current = currentGrade(discipline, records);
      let dueReason: string | null = null;
      if (outlook?.next && outlook.minimumMetAt && new Date(outlook.minimumMetAt) <= now) {
        dueReason = `Meets the ${discipline.milestoneLadder!.rulesSource ?? 'federation'} minimum time for ${gradeLabel(discipline, outlook.next.stepKey, outlook.next.stripes)}`;
      } else if (outlook?.next && !outlook.minimumMonths && outlook.monthsSinceLastMark >= 6) {
        dueReason = `${outlook.monthsSinceLastMark} months since the last ${current?.stripes ? 'stripe' : 'promotion'}`;
      }
      const mine = activities.filter((a) => a.userId === m.userId).map(toEngineActivity);
      return {
        userId: m.userId,
        role: m.role,
        player: cards.get(m.userId) ?? null,
        belt: current ? { stepKey: current.stepKey, stripes: current.stripes, label: gradeLabel(discipline, current.stepKey, current.stripes), level: current.level, verified: !!current.record.verified, flagged: !!current.record.flagged, since: current.since } : null,
        monthsAtBelt: outlook?.monthsAtBelt ?? null,
        monthsSinceLastMark: outlook?.monthsSinceLastMark ?? null,
        next: outlook?.next ? { ...outlook.next, label: gradeLabel(discipline, outlook.next.stepKey, outlook.next.stripes), name: ladderStep(discipline, outlook.next.stepKey)?.name ?? outlook.next.stepKey } : null,
        minimumMonths: outlook?.minimumMonths ?? null,
        minimumMetAt: outlook?.minimumMetAt ?? null,
        dueReason,
        matHoursAtBelt: shared.has(m.userId) && current ? Math.round(matHoursSince(mine, discipline.key, current.since) * 10) / 10 : null,
        canPromote: promotable.has(m.userId),
      };
    });
    rows.sort((a, b) => (b.belt?.level ?? -1) - (a.belt?.level ?? -1) || (b.monthsAtBelt ?? 0) - (a.monthsAtBelt ?? 0));
    return {
      discipline: { key: discipline.key, name: discipline.name, rulesSource: discipline.milestoneLadder!.rulesSource ?? null },
      disciplines: DISCIPLINES.filter((d) => d.milestoneLadder).map((d) => ({ key: d.key, name: d.name })),
      members: rows,
      dueCount: rows.filter((r) => r.dueReason).length,
    };
  }

  @Get(':id/totals')
  async totals(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.member(id, user.id);
    const [members, challenges, participants, progress] = await Promise.all([
      this.prisma.organisationMember.count({ where: { organisationId: id } }),
      this.prisma.challenge.count({ where: { organisationId: id } }),
      this.prisma.challengeParticipant.count({ where: { challenge: { organisationId: id } } }),
      this.prisma.challengeParticipant.aggregate({ where: { challenge: { organisationId: id } }, _sum: { progress: true } }),
    ]);
    return { members, challenges, participants, totalProgress: progress._sum.progress ?? 0, anonymous: true };
  }

  private async member(organisationId: string, userId: string) {
    const row = await this.prisma.organisationMember.findUnique({ where: { organisationId_userId: { organisationId, userId } } });
    if (!row) throw new NotFoundException('Organisation not found.');
    return row;
  }

  /**
   * The caller organises this organisation, and (unless `plan` is false) its owner's
   * Organisations subscription is active (once billing is enforced). The owner pays for the organisation:
   * co-organisers and members never need their own subscription.
   */
  private async assertOrganiser(userId: string, organisationId: string, { plan = true }: { plan?: boolean } = {}) {
    const organisation = await this.prisma.organisation.findUnique({ where: { id: organisationId }, select: { ownerId: true, owner: { select: { role: true } } } });
    if (!organisation) throw new NotFoundException('Organisation not found.');
    if (organisation.ownerId !== userId) {
      const member = await this.member(organisationId, userId);
      if (member.role !== 'organiser') throw new ForbiddenException('Only organisation organisers can manage this organisation.');
    }
    // Before the plans are on sale, organisations that already exist keep working.
    if (plan && this.entitlements.enforced && !(await this.entitlements.has({ id: organisation.ownerId, role: organisation.owner.role }, 'organisations'))) {
      throw subscriptionRequired('organisations', organisation.ownerId === userId
        ? 'Running an organisation needs the Organisations subscription.'
        : 'This organisation’s plan is not active. Its owner needs to renew the Organisations subscription.');
    }
  }
}
