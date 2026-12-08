import { addDays, coachingAttention, getDiscipline, gradeLabel, ladderLevel, ladderStep, weekStart } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Logger, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { RequiresFeature } from '../billing/requires-feature.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { MailService } from '../../common/mail.service.js';
import { AppLinks } from '../../common/app-links.js';
import { toLang } from '../../common/i18n.js';
import { coachInviteMessage } from '../../common/mail-templates.js';
import { assertNotBlocked } from '../moderation/safety.js';
import { cardsFor } from '../social/players.js';
import { todayFor } from '../../common/dates.js';
import { recordGrade } from '../assessments/belts.js';
import { ProgressionService } from '../progression/progression.service.js';
import { NotificationsService, type PendingPush } from '../notifications/notifications.service.js';
import { StaffService } from '../staff/staff.service.js';
import { clientProfileSchema, type ClientProfileInput } from './coach-client.schemas.js';
import { checkInSchema, commentSchema, type CheckInInput } from './coach-check-in.schemas.js';
import { mealPlanSchema, sendMealPlanSchema, type MealPlanInput } from './coach-meal.schemas.js';
import { CoachWorkoutsService } from './coach-workouts.service.js';

const inviteSchema = z.object({ athleteId: z.uuid(), disciplineKey: z.string().max(40), note: z.string().trim().max(500).optional() });
const acceptSchema = z.object({ token: z.string().min(20).max(256) });
const competitionSchema = z.object({ athleteId: z.uuid(), disciplineKey: z.string().max(40), key: z.string().trim().min(1).max(60), label: z.string().trim().min(1).max(120), achievedAt: z.iso.datetime({ offset: true }), eventName: z.string().trim().max(160), placing: z.number().int().min(1).max(10000).optional(), federation: z.string().trim().max(120).optional(), details: z.string().trim().max(500).optional() });
const promotionSchema = z.object({ athleteId: z.uuid(), disciplineKey: z.string().max(40), stepKey: z.string().trim().min(1).max(40), stripes: z.number().int().min(0).max(10).default(0), achievedAt: z.iso.datetime({ offset: true }), federation: z.string().trim().max(120).optional(), details: z.string().trim().max(500).optional() });
const consentSchema = z.object({ coachId: z.uuid() });
const respondSchema = z.object({ decision: z.enum(['accept', 'decline']) });
const rejectSchema = z.object({ note: z.string().trim().max(500).optional() });
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

@Feature('coach')
@Controller('coach')
export class CoachController {
  private readonly logger = new Logger(CoachController.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly links: AppLinks,
    private readonly progression: ProgressionService,
    private readonly notifications: NotificationsService,
    private readonly staff: StaffService,
    private readonly workouts: CoachWorkoutsService,
  ) {}

  @RequiresFeature('coach')
  @Post('attestations/invite')
  async invite(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(inviteSchema)) body: z.infer<typeof inviteSchema>) {
    if (coach.id === body.athleteId) throw new ConflictException('A coach invitation must target another athlete.');
    if (!getDiscipline(body.disciplineKey)) throw new BadRequestException('Unknown discipline.');
    const athlete = await this.prisma.user.findUnique({ where: { id: body.athleteId }, select: { id: true, email: true, profile: { select: { displayName: true, language: true } } } });
    if (!athlete) throw new NotFoundException('Athlete not found.');
    await assertNotBlocked(this.prisma, coach.id, athlete.id);
    const open = await this.prisma.coachAttestation.findFirst({ where: { coachId: coach.id, athleteId: athlete.id, disciplineKey: body.disciplineKey, status: { in: ['pending', 'accepted', 'verified'] } }, select: { status: true, expiresAt: true } });
    if (open && !(open.status === 'pending' && open.expiresAt && open.expiresAt <= new Date())) throw new ConflictException('You already have an invitation or a relationship with this athlete for this discipline.');
    const raw = randomBytes(32).toString('base64url');
    const attestation = await this.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: body.disciplineKey, note: body.note, inviteTokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) }, select: { id: true, disciplineKey: true, status: true, expiresAt: true } });
    this.logger.log(`Coach invitation created id=${attestation.id} for athlete=${athlete.id}`);
    const coachProfile = await this.prisma.profile.findUnique({ where: { userId: coach.id }, select: { displayName: true } });
    const athleteLang = toLang(athlete.profile?.language);
    const url = this.links.emailLink('coach-invite', raw, athleteLang);
    const emailed = await this.mail.send({
      to: athlete.email,
      ...coachInviteMessage({ product: this.links.product, logoUrl: this.links.emailLogoUrl, name: athlete.profile?.displayName, coachName: coachProfile?.displayName ?? 'A coach', discipline: getDiscipline(body.disciplineKey)?.name ?? body.disciplineKey, url, lang: athleteLang }),
    });
    // In the inbox and on the lock screen too: the athlete can answer from the Coaching screen without the email.
    const push = await this.notifications.create([{
      userId: athlete.id,
      category: 'social',
      title: 'Coach invitation',
      body: coachProfile?.displayName ? `${coachProfile.displayName} wants to be your coach. Tap to accept or decline.` : 'A coach wants to coach you. Tap to accept or decline.',
      data: { screen: 'coaching', attestationId: attestation.id },
      actorId: coach.id,
    }]);
    void this.notifications.push(push);
    return { attestation, inviteToken: raw, inviteUrl: url, emailed, next: emailed ? 'The athlete has been emailed a link. They must accept it before you can attest results.' : 'The email could not be sent. Send this one-time link to the athlete. They must accept it before you can attest results.' };
  }

  @Post('attestations/accept')
  async accept(@CurrentUser() athlete: AuthUser, @Body(new ZodPipe(acceptSchema)) body: z.infer<typeof acceptSchema>) {
    const row = await this.prisma.coachAttestation.findFirst({ where: { inviteTokenHash: hashToken(body.token), athleteId: athlete.id, status: 'pending' } });
    if (!row || (row.expiresAt && row.expiresAt <= new Date())) throw new NotFoundException('This coach invitation is invalid or has expired.');
    const accepted = await this.prisma.coachAttestation.update({ where: { id: row.id }, data: { status: 'accepted', inviteTokenHash: null }, select: { id: true, coachId: true, athleteId: true, disciplineKey: true, status: true } });
    await this.tellStaffAccepted(accepted);
    return accepted;
  }

  /** The athlete answers an invitation from inside the app, without the emailed link. */
  @Post('attestations/:id/respond')
  async respond(@CurrentUser() athlete: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(respondSchema)) body: z.infer<typeof respondSchema>) {
    const row = await this.prisma.coachAttestation.findFirst({ where: { id, athleteId: athlete.id, status: 'pending' } });
    if (!row || (row.expiresAt && row.expiresAt <= new Date())) throw new NotFoundException('This coach invitation is invalid or has expired.');
    const answered = await this.prisma.coachAttestation.update({ where: { id }, data: { status: body.decision === 'accept' ? 'accepted' : 'declined', inviteTokenHash: null }, select: { id: true, coachId: true, athleteId: true, disciplineKey: true, status: true } });
    if (answered.status === 'accepted') await this.tellStaffAccepted(answered);
    return answered;
  }

  /** The relationship now waits in the staff review queue. */
  private async tellStaffAccepted(row: { id: string; coachId: string; athleteId: string; disciplineKey: string }) {
    const names = await this.names([row.coachId, row.athleteId]);
    await this.staff.tell({ kind: 'coach', itemId: row.id, title: 'Coach to verify', body: `${names.get(row.coachId) ?? 'A coach'} coaches ${names.get(row.athleteId) ?? 'an athlete'} (${getDiscipline(row.disciplineKey)?.name ?? row.disciplineKey}).` });
  }

  private async names(userIds: string[]): Promise<Map<string, string>> {
    const rows = await this.prisma.profile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, displayName: true } });
    return new Map(rows.flatMap((r) => (r.displayName ? [[r.userId, r.displayName] as const] : [])));
  }

  /** Staff: accepted relationships waiting for verification. */
  @Get('attestations/review')
  @Roles('ADMIN')
  async reviewQueue() {
    const snoozed = await this.staff.snoozed('coach');
    const rows = await this.prisma.coachAttestation.findMany({ where: { status: 'accepted', ...(snoozed.length ? { id: { notIn: snoozed } } : {}) }, orderBy: { createdAt: 'asc' }, take: 100, select: { id: true, coachId: true, athleteId: true, disciplineKey: true, note: true, createdAt: true } });
    const cards = await cardsFor(this.prisma, rows.flatMap((r) => [r.coachId, r.athleteId]));
    return rows.map((r) => ({ ...r, coach: cards.get(r.coachId) ?? null, athlete: cards.get(r.athleteId) ?? null }));
  }

  @Post('attestations/:id/attest')
  @Roles('ADMIN')
  async attest(@Param('id', ParseUUIDPipe) id: string) {
    return this.decide(id, 'verified');
  }

  /** Staff could not confirm the coach. Both are told; the coach may invite again. */
  @Post('attestations/:id/reject')
  @Roles('ADMIN')
  async reject(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(rejectSchema)) body: z.infer<typeof rejectSchema>) {
    return this.decide(id, 'rejected', body.note);
  }

  private async decide(id: string, status: 'verified' | 'rejected', note?: string) {
    const row = await this.prisma.coachAttestation.findFirst({ where: { id, status: 'accepted' } });
    if (!row) throw new NotFoundException('Accepted coach relationship not found.');
    const names = await this.names([row.coachId, row.athleteId]);
    const coachName = names.get(row.coachId) ?? 'Your coach';
    const athleteName = names.get(row.athleteId) ?? 'your athlete';
    const discipline = getDiscipline(row.disciplineKey)?.name ?? row.disciplineKey;
    const data = { screen: 'coaching', attestationId: id };
    const { updated, pending } = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.coachAttestation.update({ where: { id }, data: { status, decisionNote: note, decidedAt: new Date() }, select: { id: true, athleteId: true, disciplineKey: true, status: true, decisionNote: true } });
      await tx.staffSnooze.deleteMany({ where: { kind: 'coach', itemId: id } });
      await this.staff.clear('coach', id, tx);
      const pending = await this.notifications.create(status === 'verified'
        ? [
          { userId: row.athleteId, category: 'social', title: 'Coach verified', body: `${coachName} is now your verified coach for ${discipline}.`, data },
          { userId: row.coachId, category: 'social', title: 'Coach verified', body: `You are now ${athleteName}'s verified coach for ${discipline}. You can record their results.`, data },
        ]
        : [
          { userId: row.athleteId, category: 'social', title: 'Coach not verified', body: `We could not verify ${coachName} as your coach for ${discipline}.`, data },
          { userId: row.coachId, category: 'social', title: 'Coach not verified', body: note ? `We could not verify you as ${athleteName}'s coach: ${note}` : `We could not verify you as ${athleteName}'s coach for ${discipline}.`, data },
        ], tx);
      return { updated, pending };
    });
    void this.notifications.push(pending);
    return updated;
  }

  @Get('attestations')
  async list(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.coachAttestation.findMany({ where: { OR: [{ coachId: user.id }, { athleteId: user.id }] }, orderBy: { createdAt: 'desc' }, select: { id: true, coachId: true, athleteId: true, disciplineKey: true, note: true, status: true, decisionNote: true, expiresAt: true, createdAt: true } });
    const [cards, consents] = await Promise.all([
      cardsFor(this.prisma, rows.flatMap((r) => [r.coachId, r.athleteId])),
      this.prisma.coachConsent.findMany({ where: { OR: [{ clientId: user.id }, { coachId: user.id }], revokedAt: null }, select: { coachId: true, clientId: true } }),
    ]);
    // Names and roles so the app can show "your coach" and "your athletes" without another request.
    return rows.map((r) => ({
      ...r,
      role: r.coachId === user.id ? ('coach' as const) : ('athlete' as const),
      coach: cards.get(r.coachId) ?? null,
      athlete: cards.get(r.athleteId) ?? null,
      sessionAccess: consents.some((c) => c.coachId === r.coachId && c.clientId === r.athleteId),
      expired: r.status === 'pending' && !!r.expiresAt && r.expiresAt <= new Date(),
    }));
  }

  @Post('consent')
  async grantConsent(@CurrentUser() client: AuthUser, @Body(new ZodPipe(consentSchema)) body: z.infer<typeof consentSchema>) {
    if (client.id === body.coachId) throw new ConflictException('You cannot grant coaching access to yourself.');
    const relationship = await this.prisma.coachAttestation.findFirst({ where: { coachId: body.coachId, athleteId: client.id, status: 'verified' }, select: { id: true } });
    if (!relationship) throw new ConflictException('Verify a coach relationship before granting session access.');
    return this.prisma.coachConsent.upsert({ where: { coachId_clientId: { coachId: body.coachId, clientId: client.id } }, create: { coachId: body.coachId, clientId: client.id }, update: { revokedAt: null }, select: { coachId: true, clientId: true, grantedAt: true, revokedAt: true } });
  }

  @Post('consent/:coachId/revoke')
  async revokeConsent(@CurrentUser() client: AuthUser, @Param('coachId', ParseUUIDPipe) coachId: string) {
    await this.prisma.coachConsent.updateMany({ where: { coachId, clientId: client.id, revokedAt: null }, data: { revokedAt: new Date() } });
    return { revoked: true };
  }

  @RequiresFeature('coach')
  @Get('clients')
  async clients(@CurrentUser() coach: AuthUser) {
    const rows = await this.prisma.coachAttestation.findMany({ where: { coachId: coach.id, status: 'verified' }, orderBy: { createdAt: 'desc' }, select: { athleteId: true, disciplineKey: true, createdAt: true, athlete: { select: { id: true, profile: { select: { displayName: true } }, character: { select: { name: true, level: true, rankKey: true, overallPower: true } } } } } });
    const allIds = [...new Set(rows.map((r) => r.athleteId))];
    const [profiles, blocks] = await Promise.all([
      this.prisma.coachClient.findMany({ where: { coachId: coach.id, athleteId: { in: allIds } } }),
      this.prisma.block.findMany({ where: { OR: [{ blockerId: coach.id, blockedId: { in: allIds } }, { blockedId: coach.id, blockerId: { in: allIds } }] }, select: { blockerId: true, blockedId: true } }),
    ]);
    const blocked = new Set(blocks.map((b) => (b.blockerId === coach.id ? b.blockedId : b.blockerId)));
    const profileByAthlete = new Map(profiles.map((p) => [p.athleteId, p]));
    const athleteIds = allIds.filter((id) => !blocked.has(id));
    const signals = await this.attention(coach.id, athleteIds.map((id) => ({ athleteId: id, status: profileByAthlete.get(id)?.status ?? 'active' })));
    // One entry per athlete, whatever the number of sports they are coached in.
    return athleteIds.map((athleteId) => {
      const mine = rows.filter((r) => r.athleteId === athleteId);
      const { athlete, disciplineKey, createdAt } = mine[0]!;
      const profile = profileByAthlete.get(athleteId);
      return {
        clientId: athleteId,
        athleteName: athlete.profile?.displayName ?? athlete.character?.name ?? 'Athlete',
        ...athlete,
        coach: { coachId: coach.id, disciplineKey, disciplineKeys: mine.map((r) => r.disciplineKey), relationshipCreatedAt: createdAt },
        profile: { status: profile?.status ?? 'active', goals: profile?.goals ?? '', tags: profile?.tags ?? [], startedOn: profile?.startedOn ?? null },
        ...signals.get(athleteId)!,
      };
    });
  }

  /** What needs the coach's attention, per athlete. Session activity only counts for athletes who share their sessions. */
  private async attention(coachId: string, clients: { athleteId: string; status: string }[]) {
    const today = todayFor(0);
    const currentWeek = weekStart(today);
    const previousWeek = addDays(currentWeek, -7);
    const ids = clients.map((c) => c.athleteId);
    const [consents, workouts, checkIns] = await Promise.all([
      this.prisma.coachConsent.findMany({ where: { coachId, clientId: { in: ids }, revokedAt: null }, select: { clientId: true } }),
      this.prisma.coachWorkout.groupBy({ by: ['athleteId'], where: { coachId, athleteId: { in: ids }, status: { in: ['assigned', 'skipped'] }, dueOn: { lt: today } }, _count: { _all: true } }),
      this.prisma.coachCheckIn.findMany({ where: { athleteId: { in: ids } }, orderBy: { weekStart: 'desc' }, distinct: ['athleteId'], select: { athleteId: true, weekStart: true, energy: true, soreness: true, stress: true } }),
    ]);
    const consented = new Set(consents.map((c) => c.clientId));
    const activities = await this.prisma.activity.groupBy({ by: ['userId'], where: { userId: { in: [...consented] }, deletedAt: null }, _max: { localDate: true } });
    const overdue = new Map(workouts.map((w) => [w.athleteId, w._count._all]));
    const lastActivity = new Map(activities.map((a) => [a.userId, a._max.localDate]));
    const lastCheckIn = new Map(checkIns.map((c) => [c.athleteId, c]));
    return new Map(clients.map(({ athleteId, status }) => {
      const checkIn = lastCheckIn.get(athleteId);
      const recent = !!checkIn && checkIn.weekStart >= previousWeek;
      const sessionAccess = consented.has(athleteId);
      return [athleteId, {
        sessionAccess,
        needsAttention: coachingAttention({
          today,
          status,
          lastActivityOn: lastActivity.get(athleteId),
          openDueWorkouts: overdue.get(athleteId) ?? 0,
          hasSessionConsent: sessionAccess,
          // Someone who checks in and then misses a full week. Athletes who never started are not flagged.
          checkInDue: !!checkIn,
          hasCheckInThisWeek: recent,
          lastCheckIn: recent ? checkIn : null,
        }),
      }] as const;
    }));
  }

  @RequiresFeature('coach')
  @Get('clients/:clientId/profile')
  async clientProfile(@CurrentUser() coach: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string) {
    const relationships = await this.prisma.coachAttestation.findMany({ where: { coachId: coach.id, athleteId: clientId, status: 'verified' }, orderBy: { createdAt: 'desc' }, select: { disciplineKey: true, createdAt: true } });
    const relationship = relationships[0];
    if (!relationship) throw new NotFoundException('Verified athlete relationship not found.');
    await assertNotBlocked(this.prisma, coach.id, clientId);
    const [profile, athlete, workouts] = await Promise.all([
      this.prisma.coachClient.findUnique({ where: { coachId_athleteId: { coachId: coach.id, athleteId: clientId } } }),
      this.prisma.user.findUnique({ where: { id: clientId }, select: { id: true, profile: { select: { displayName: true } }, character: { select: { name: true, level: true, rankKey: true, overallPower: true } } } }),
      this.prisma.coachWorkout.findMany({ where: { coachId: coach.id, athleteId: clientId }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, name: true, dueOn: true, status: true, completedAt: true } }),
    ]);
    if (!athlete) throw new NotFoundException('Athlete not found.');
    const signals = await this.attention(coach.id, [{ athleteId: clientId, status: profile?.status ?? 'active' }]);
    return {
      athlete,
      relationship: { ...relationship, disciplineKeys: relationships.map((r) => r.disciplineKey) },
      profile: profile ?? { coachId: coach.id, athleteId: clientId, status: 'active', goals: '', privateNotes: '', tags: [], startedOn: null },
      workouts,
      ...signals.get(clientId)!,
    };
  }

  @RequiresFeature('coach')
  @Patch('clients/:clientId/profile')
  async updateClientProfile(@CurrentUser() coach: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string, @Body(new ZodPipe(clientProfileSchema)) body: ClientProfileInput) {
    const relationship = await this.prisma.coachAttestation.findFirst({ where: { coachId: coach.id, athleteId: clientId, status: 'verified' }, select: { athleteId: true } });
    if (!relationship) throw new NotFoundException('Verified athlete relationship not found.');
    await assertNotBlocked(this.prisma, coach.id, clientId);
    const data = { ...body, tags: body.tags ? [...new Set(body.tags)] : undefined };
    return this.prisma.coachClient.upsert({ where: { coachId_athleteId: { coachId: coach.id, athleteId: clientId } }, create: { coachId: coach.id, athleteId: clientId, status: data.status ?? 'active', goals: data.goals ?? '', privateNotes: data.privateNotes ?? '', tags: data.tags ?? [], startedOn: data.startedOn ?? null }, update: data });
  }

  @Get('me/check-ins')
  async myCheckIns(@CurrentUser() athlete: AuthUser) {
    const today = todayFor(0);
    const currentWeek = weekStart(today);
    const [items, coach] = await Promise.all([
      this.prisma.coachCheckIn.findMany({ where: { athleteId: athlete.id }, orderBy: { weekStart: 'desc' }, take: 12, include: { comments: { orderBy: { createdAt: 'asc' }, take: 50 } } }),
      this.prisma.coachAttestation.findFirst({ where: { athleteId: athlete.id, status: 'verified' }, select: { id: true } }),
    ]);
    // Without a verified coach there is nobody to check in with, so the app does not ask.
    return { hasCoach: !!coach, currentWeek, current: items.find((item) => item.weekStart === currentWeek) ?? null, items };
  }

  @Put('me/check-ins/:weekStart')
  async saveMyCheckIn(@CurrentUser() athlete: AuthUser, @Param('weekStart') requestedWeek: string, @Body(new ZodPipe(checkInSchema)) body: CheckInInput) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedWeek) || weekStart(requestedWeek) !== requestedWeek) throw new BadRequestException('A check-in week must start on a Monday.');
    const currentWeek = weekStart(todayFor(0));
    const previousWeek = addDays(currentWeek, -7);
    if (requestedWeek !== currentWeek && requestedWeek !== previousWeek) throw new ConflictException('Only this week and last week can be edited.');
    const coachIds = (await this.prisma.coachAttestation.findMany({ where: { athleteId: athlete.id, status: 'verified' }, select: { coachId: true } })).map((row) => row.coachId);
    if (coachIds.length === 0) throw new ConflictException('Check-ins are available after a coach relationship is verified.');
    const existing = await this.prisma.coachCheckIn.findUnique({ where: { athleteId_weekStart: { athleteId: athlete.id, weekStart: requestedWeek } }, select: { id: true } });
    const data = { energy: body.energy, sleep: body.sleep, soreness: body.soreness, stress: body.stress, adherence: body.adherence ?? null, bodyweightKg: body.bodyweightKg ?? null, win: body.win ?? null, struggle: body.struggle ?? null, note: body.note ?? null };
    const row = await this.prisma.coachCheckIn.upsert({ where: { athleteId_weekStart: { athleteId: athlete.id, weekStart: requestedWeek } }, create: { athleteId: athlete.id, weekStart: requestedWeek, ...data }, update: data });
    if (!existing) {
      const name = (await this.prisma.profile.findUnique({ where: { userId: athlete.id }, select: { displayName: true } }))?.displayName ?? 'An athlete';
      const pushes = await this.notifications.create(coachIds.map((userId) => ({ userId, category: 'social' as const, title: 'Weekly check-in received', body: `${name} sent a weekly check-in.`, data: { screen: 'coaching', athleteId: athlete.id }, actorId: athlete.id, group: `coach-check-in:${athlete.id}` })));
      void this.notifications.push(pushes);
    }
    return row;
  }

  @RequiresFeature('coach')
  @Get('clients/:clientId/check-ins')
  async clientCheckIns(@CurrentUser() coach: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string) {
    const relationship = await this.prisma.coachAttestation.findFirst({ where: { coachId: coach.id, athleteId: clientId, status: 'verified' }, select: { id: true } });
    if (!relationship) throw new NotFoundException('Verified athlete relationship not found.');
    await assertNotBlocked(this.prisma, coach.id, clientId);
    const items = await this.prisma.coachCheckIn.findMany({ where: { athleteId: clientId }, orderBy: { weekStart: 'desc' }, take: 12, include: { comments: { where: { coachId: coach.id }, orderBy: { createdAt: 'asc' }, take: 50 } } });
    return { items };
  }

  @RequiresFeature('coach')
  @Post('check-ins/:id/comments')
  async commentOnCheckIn(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(commentSchema)) body: { body: string }) {
    const checkIn = await this.prisma.coachCheckIn.findUnique({ where: { id }, select: { id: true, athleteId: true } });
    if (!checkIn) throw new NotFoundException('Check-in not found.');
    const relationship = await this.prisma.coachAttestation.findFirst({ where: { coachId: coach.id, athleteId: checkIn.athleteId, status: 'verified' }, select: { id: true } });
    if (!relationship) throw new ForbiddenException('You do not coach this athlete.');
    await assertNotBlocked(this.prisma, coach.id, checkIn.athleteId);
    const comment = await this.prisma.coachComment.create({ data: { coachId: coach.id, athleteId: checkIn.athleteId, authorId: coach.id, checkInId: id, body: body.body, draftedBy: 'human' } });
    const pushes = await this.notifications.create([{ userId: checkIn.athleteId, category: 'social', title: 'Your coach replied', body: body.body.slice(0, 140), data: { screen: 'coaching', checkInId: id }, actorId: coach.id, group: `coach-check-in:${id}` }]);
    void this.notifications.push(pushes);
    return comment;
  }

  @RequiresFeature('coach')
  @Post('meal-plans')
  async sendMealPlan(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(sendMealPlanSchema)) body: z.infer<typeof sendMealPlanSchema>) {
    const recipients = await this.workouts.recipients(coach.id, body.athleteIds);
    if (recipients.length === 0) throw new ConflictException('Choose at least one verified athlete who is not blocked.');
    const created = await this.prisma.$transaction(async (tx) => {
      const plans = [];
      for (const athleteId of recipients) {
        await tx.coachMealPlan.updateMany({ where: { coachId: coach.id, athleteId }, data: { active: false } });
        const plan = await tx.coachMealPlan.create({ data: { coachId: coach.id, athleteId, name: body.plan.name, note: body.plan.note ?? null, targets: json(body.plan.targets) } });
        await tx.coachMeal.createMany({ data: body.plan.meals.map((meal) => ({ planId: plan.id, ...meal, time: meal.time ?? null })) });
        plans.push(plan);
      }
      return plans;
    });
    const pushes = await this.notifications.create(created.map((plan) => ({ userId: plan.athleteId, category: 'social' as const, title: 'New food guidance from your coach', body: `${plan.name} is ready to view.`, data: { screen: 'meal-plan', id: plan.id }, actorId: coach.id })));
    void this.notifications.push(pushes);
    return { sent: created.length, plans: created };
  }

  @RequiresFeature('coach')
  @Get('meal-plans')
  async mealPlans(@CurrentUser() coach: AuthUser, @Query('athleteId') athleteId?: string) {
    return this.prisma.coachMealPlan.findMany({ where: { coachId: coach.id, ...(athleteId ? { athleteId } : {}) }, include: { meals: { orderBy: [{ dayType: 'asc' }, { order: 'asc' }] } }, orderBy: { updatedAt: 'desc' }, take: 100 });
  }

  @Get('me/meal-plan')
  async myMealPlans(@CurrentUser() athlete: AuthUser) {
    return this.prisma.coachMealPlan.findMany({ where: { athleteId: athlete.id, active: true }, include: { meals: { orderBy: [{ dayType: 'asc' }, { order: 'asc' }] }, coach: { select: { id: true, profile: { select: { displayName: true } } } } }, orderBy: { updatedAt: 'desc' } });
  }

  @RequiresFeature('coach')
  @Patch('meal-plans/:id')
  async editMealPlan(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(mealPlanSchema)) body: MealPlanInput) {
    const existing = await this.prisma.coachMealPlan.findFirst({ where: { id, coachId: coach.id } });
    if (!existing) throw new NotFoundException('Meal plan not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.coachMealPlan.update({ where: { id }, data: { name: body.name, note: body.note ?? null, targets: json(body.targets), editedAt: new Date() } });
      await tx.coachMeal.deleteMany({ where: { planId: id } });
      await tx.coachMeal.createMany({ data: body.meals.map((meal) => ({ planId: id, ...meal, time: meal.time ?? null })) });
    });
    return this.prisma.coachMealPlan.findUniqueOrThrow({ where: { id }, include: { meals: true } });
  }

  @RequiresFeature('coach')
  @Delete('meal-plans/:id')
  async deleteMealPlan(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const done = await this.prisma.coachMealPlan.deleteMany({ where: { id, coachId: coach.id } });
    if (done.count === 0) throw new NotFoundException('Meal plan not found.');
    return { deleted: true };
  }

  @RequiresFeature('coach')
  @Get('clients/:clientId/activities')
  async clientActivities(@CurrentUser() coach: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string) {
    const consent = await this.prisma.coachConsent.findUnique({ where: { coachId_clientId: { coachId: coach.id, clientId } } });
    if (!consent || consent.revokedAt) throw new NotFoundException('Client access is not active.');
    const items = await this.prisma.activity.findMany({ where: { userId: clientId, deletedAt: null }, orderBy: { startedAt: 'desc' }, take: 100, select: { id: true, typeKey: true, category: true, startedAt: true, durationSec: true, localDate: true, source: true, metrics: true, status: true, notes: true } });
    return { clientId, items };
  }

  @RequiresFeature('coach')
  @Post('competition-results')
  async competitionResult(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(competitionSchema)) body: z.infer<typeof competitionSchema>) {
    if (!getDiscipline(body.disciplineKey)) throw new BadRequestException('Unknown discipline.');
    const consent = await this.prisma.coachAttestation.findFirst({ where: { coachId: coach.id, athleteId: body.athleteId, disciplineKey: body.disciplineKey, status: 'verified' } });
    if (!consent) throw new ConflictException('The athlete must accept and verify a coach relationship for this discipline first.');
    const achievedAt = new Date(body.achievedAt);
    if (achievedAt.getTime() > Date.now() + 10 * 60_000) throw new BadRequestException('A competition result cannot be dated in the future.');
    const milestone = await this.prisma.milestone.create({ data: { userId: body.athleteId, disciplineKey: body.disciplineKey, kind: 'competition', key: body.key, label: body.label, achievedAt, verification: 'pending', data: json({ eventName: body.eventName, placing: body.placing, federation: body.federation, details: body.details, coachId: coach.id, source: 'coach_attestation' }) }, select: { id: true, disciplineKey: true, key: true, label: true, verification: true, achievedAt: true } });
    const names = await this.names([coach.id, body.athleteId]);
    await this.staff.tell({ kind: 'milestone', itemId: milestone.id, title: 'Coach result to verify', body: `${names.get(coach.id) ?? 'A coach'} recorded "${body.label}" for ${names.get(body.athleteId) ?? 'an athlete'}.` });
    return { milestone, next: 'Staff must verify this competition result before it becomes verified evidence for progression.' };
  }

  /**
   * A verified coach records a belt, stripe or degree for their athlete. It is
   * verified at once: the coach relationship was confirmed by staff, and in
   * jiu-jitsu, judo and karate a promotion is the instructor's to give. To
   * award a belt the coach must hold a black belt on record; to add a stripe
   * or degree they must outrank the grade they give.
   */
  @RequiresFeature('coach')
  @Post('belt-promotions')
  async beltPromotion(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(promotionSchema)) body: z.infer<typeof promotionSchema>) {
    const discipline = getDiscipline(body.disciplineKey);
    if (!discipline?.milestoneLadder) throw new BadRequestException('This discipline has no belts.');
    const step = ladderStep(discipline, body.stepKey);
    if (!step) throw new BadRequestException(`${discipline.name} has no "${body.stepKey}" belt.`);
    if (coach.id === body.athleteId) throw new ConflictException('A coach cannot promote themselves.');
    const relationship = await this.prisma.coachAttestation.findFirst({ where: { coachId: coach.id, athleteId: body.athleteId, disciplineKey: discipline.key, status: 'verified' } });
    if (!relationship) throw new ConflictException('The athlete must accept and verify a coach relationship for this discipline first.');
    const achievedAt = new Date(body.achievedAt);
    if (achievedAt.getTime() > Date.now() + 10 * 60_000) throw new BadRequestException('A promotion cannot be dated in the future.');

    const [mine, theirs] = await Promise.all([
      this.prisma.userDiscipline.findUnique({ where: { userId_disciplineKey: { userId: coach.id, disciplineKey: discipline.key } }, select: { beltKey: true, beltStripes: true } }),
      this.prisma.userDiscipline.findUnique({ where: { userId_disciplineKey: { userId: body.athleteId, disciplineKey: discipline.key } }, select: { beltKey: true } }),
    ]);
    const coachLevel = mine?.beltKey ? (ladderLevel(discipline, mine.beltKey, mine.beltStripes ?? 0) ?? -1) : -1;
    const blackLevel = ladderLevel(discipline, 'black') ?? Infinity;
    const awarded = ladderLevel(discipline, step.key, body.stripes) ?? Infinity;
    const newBelt = theirs?.beltKey !== step.key;
    if (newBelt && coachLevel < blackLevel) throw new ConflictException(`Record your own black belt in ${discipline.name} before you award belts.`);
    if (coachLevel <= awarded) throw new ConflictException('You can only award a grade below your own.');

    const pending: PendingPush[] = [];
    const label = gradeLabel(discipline, step.key, body.stripes);
    const { value } = await this.progression.mutate(body.athleteId, async (tx) => {
      const recorded = await recordGrade(tx, { userId: body.athleteId, discipline, stepKey: step.key, stripes: body.stripes, achievedAt, federation: body.federation, details: body.details, coachId: coach.id });
      const coachName = (await tx.profile.findUnique({ where: { userId: coach.id }, select: { displayName: true } }))?.displayName ?? 'Your coach';
      pending.push(...(await this.notifications.create([{ userId: body.athleteId, category: 'milestone', title: newBelt ? 'You were promoted' : 'New stripe on your belt', body: `${coachName} recorded your ${label}.`, data: { screen: 'belt', disciplineKey: discipline.key }, actorId: coach.id }], tx)));
      return { value: recorded, trigger: { type: 'milestone_recorded', ref: recorded.milestone.id }, events: recorded.events };
    });
    void this.notifications.push(pending);
    this.logger.log(`Coach ${coach.id} recorded ${step.key}+${body.stripes} for athlete ${body.athleteId}`);
    return { milestone: { id: value.milestone.id, label: value.milestone.label, achievedAt: value.milestone.achievedAt, verification: value.milestone.verification }, issues: value.issues };
  }
}
