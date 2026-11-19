import { getDiscipline } from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Get, Logger, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { MailService } from '../../common/mail.service.js';

const inviteSchema = z.object({ athleteId: z.uuid(), disciplineKey: z.string().max(40), note: z.string().trim().max(500).optional() });
const acceptSchema = z.object({ token: z.string().min(20).max(256) });
const competitionSchema = z.object({ athleteId: z.uuid(), disciplineKey: z.string().max(40), key: z.string().trim().min(1).max(60), label: z.string().trim().min(1).max(120), achievedAt: z.iso.datetime({ offset: true }), eventName: z.string().trim().max(160), placing: z.number().int().min(1).max(10000).optional(), federation: z.string().trim().max(120).optional(), details: z.string().trim().max(500).optional() });
const consentSchema = z.object({ coachId: z.uuid() });
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

@Controller('coach')
export class CoachController {
  private readonly logger = new Logger(CoachController.name);
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  @Post('attestations/invite')
  async invite(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(inviteSchema)) body: z.infer<typeof inviteSchema>) {
    if (coach.id === body.athleteId) throw new ConflictException('A coach invitation must target another athlete.');
    if (!getDiscipline(body.disciplineKey)) throw new BadRequestException('Unknown discipline.');
    const athlete = await this.prisma.user.findUnique({ where: { id: body.athleteId }, select: { id: true, email: true } });
    if (!athlete) throw new NotFoundException('Athlete not found.');
    const raw = randomBytes(32).toString('base64url');
    const attestation = await this.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: body.disciplineKey, note: body.note, inviteTokenHash: hashToken(raw), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) }, select: { id: true, disciplineKey: true, status: true, expiresAt: true } });
    this.logger.log(`Coach invitation created id=${attestation.id} for athlete=${athlete.id}`);
    await this.mail.send({ to: athlete.email, subject: 'Ascensis coach invitation', text: `You have a coach invitation. Use this token in Ascensis: ${raw}`, html: `<p>You have a coach invitation in Ascensis.</p><p>Use this invitation token in the app:</p><p><code>${raw}</code></p>` });
    return { attestation, inviteToken: raw, next: 'Send this one-time link to the athlete. They must accept it before you can attest results.' };
  }

  @Post('attestations/accept')
  async accept(@CurrentUser() athlete: AuthUser, @Body(new ZodPipe(acceptSchema)) body: z.infer<typeof acceptSchema>) {
    const row = await this.prisma.coachAttestation.findFirst({ where: { inviteTokenHash: hashToken(body.token), athleteId: athlete.id, status: 'pending' } });
    if (!row || (row.expiresAt && row.expiresAt <= new Date())) throw new NotFoundException('This coach invitation is invalid or has expired.');
    return this.prisma.coachAttestation.update({ where: { id: row.id }, data: { status: 'accepted', inviteTokenHash: null }, select: { id: true, coachId: true, athleteId: true, disciplineKey: true, status: true } });
  }

  @Post('attestations/:id/attest')
  @Roles('ADMIN')
  async attest(@Param('id', ParseUUIDPipe) id: string) {
    const row = await this.prisma.coachAttestation.findFirst({ where: { id, status: 'accepted' } });
    if (!row) throw new NotFoundException('Accepted coach relationship not found.');
    return this.prisma.coachAttestation.update({ where: { id }, data: { status: 'verified' }, select: { id: true, athleteId: true, disciplineKey: true, status: true } });
  }

  @Get('attestations')
  async list(@CurrentUser() user: AuthUser) {
    return this.prisma.coachAttestation.findMany({ where: { OR: [{ coachId: user.id }, { athleteId: user.id }] }, orderBy: { createdAt: 'desc' }, select: { id: true, coachId: true, athleteId: true, disciplineKey: true, note: true, status: true, expiresAt: true, createdAt: true } });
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

  @Get('clients')
  async clients(@CurrentUser() coach: AuthUser) {
    return this.prisma.coachConsent.findMany({ where: { coachId: coach.id, revokedAt: null }, orderBy: { grantedAt: 'desc' }, select: { clientId: true, grantedAt: true, client: { select: { id: true, profile: { select: { displayName: true } }, character: { select: { name: true, level: true, rankKey: true, overallPower: true } } } } } });
  }

  @Get('clients/:clientId/activities')
  async clientActivities(@CurrentUser() coach: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string) {
    const consent = await this.prisma.coachConsent.findUnique({ where: { coachId_clientId: { coachId: coach.id, clientId } } });
    if (!consent || consent.revokedAt) throw new NotFoundException('Client access is not active.');
    const items = await this.prisma.activity.findMany({ where: { userId: clientId, deletedAt: null }, orderBy: { startedAt: 'desc' }, take: 100, select: { id: true, typeKey: true, category: true, startedAt: true, durationSec: true, localDate: true, source: true, metrics: true, status: true, notes: true } });
    return { clientId, items };
  }

  @Post('competition-results')
  async competitionResult(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(competitionSchema)) body: z.infer<typeof competitionSchema>) {
    if (!getDiscipline(body.disciplineKey)) throw new BadRequestException('Unknown discipline.');
    const consent = await this.prisma.coachAttestation.findFirst({ where: { coachId: coach.id, athleteId: body.athleteId, disciplineKey: body.disciplineKey, status: 'verified' } });
    if (!consent) throw new ConflictException('The athlete must accept and verify a coach relationship for this discipline first.');
    const achievedAt = new Date(body.achievedAt);
    if (achievedAt.getTime() > Date.now() + 10 * 60_000) throw new BadRequestException('A competition result cannot be dated in the future.');
    const milestone = await this.prisma.milestone.create({ data: { userId: body.athleteId, disciplineKey: body.disciplineKey, kind: 'competition', key: body.key, label: body.label, achievedAt, verification: 'pending', data: json({ eventName: body.eventName, placing: body.placing, federation: body.federation, details: body.details, coachId: coach.id, source: 'coach_attestation' }) }, select: { id: true, disciplineKey: true, key: true, label: true, verification: true, achievedAt: true } });
    return { milestone, next: 'Staff must verify this competition result before it becomes verified evidence for progression.' };
  }
}
