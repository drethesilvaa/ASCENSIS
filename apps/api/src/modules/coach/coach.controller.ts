import { getDiscipline, gradeLabel, ladderLevel, ladderStep } from '@ascensis/engine';
import { Feature } from '../../common/features.js';
import { BadRequestException, Body, ConflictException, Controller, Get, Logger, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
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
import { recordGrade } from '../assessments/belts.js';
import { ProgressionService } from '../progression/progression.service.js';
import { NotificationsService, type PendingPush } from '../notifications/notifications.service.js';
import { StaffService } from '../staff/staff.service.js';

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
      ...coachInviteMessage({ product: this.links.product, name: athlete.profile?.displayName, coachName: coachProfile?.displayName ?? 'A coach', discipline: getDiscipline(body.disciplineKey)?.name ?? body.disciplineKey, url, lang: athleteLang }),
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
    return this.prisma.coachConsent.findMany({ where: { coachId: coach.id, revokedAt: null }, orderBy: { grantedAt: 'desc' }, select: { clientId: true, grantedAt: true, client: { select: { id: true, profile: { select: { displayName: true } }, character: { select: { name: true, level: true, rankKey: true, overallPower: true } }, disciplines: { where: { beltKey: { not: null } }, select: { disciplineKey: true, beltKey: true, beltStripes: true, beltSince: true, beltMarkAt: true, beltVerified: true } } } } } });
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
