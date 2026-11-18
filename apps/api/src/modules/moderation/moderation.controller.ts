import { Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { Role } from '../../generated/prisma/client.js';

const targetSchema = z.object({ userId: z.uuid() });
const reportSchema = z.object({ userId: z.uuid(), category: z.enum(['harassment', 'spam', 'unsafe', 'impersonation', 'other']), details: z.string().trim().max(2000).optional() });
const reviewSchema = z.object({ activityId: z.uuid().optional(), assessmentId: z.uuid().optional(), reason: z.string().trim().min(3).max(500) }).refine((v) => v.activityId || v.assessmentId, 'Choose a result to review.');
const proofSchema = z.object({ kind: z.enum(['video', 'race_link', 'document', 'other']), uri: z.string().url().max(2000), note: z.string().trim().max(1000).optional() });
const decisionSchema = z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().max(1000).optional() });

@Controller()
export class ModerationController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('safety/block')
  @HttpCode(204)
  async block(@CurrentUser() user: AuthUser, @Body(new ZodPipe(targetSchema)) body: z.infer<typeof targetSchema>) {
    await this.assertOther(user.id, body.userId);
    await this.prisma.block.upsert({ where: { blockerId_blockedId: { blockerId: user.id, blockedId: body.userId } }, create: { blockerId: user.id, blockedId: body.userId }, update: {} });
  }

  @Delete('safety/block/:userId')
  @HttpCode(204)
  async unblock(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) { await this.prisma.block.deleteMany({ where: { blockerId: user.id, blockedId: userId } }); }

  @Post('safety/mute')
  @HttpCode(204)
  async mute(@CurrentUser() user: AuthUser, @Body(new ZodPipe(targetSchema)) body: z.infer<typeof targetSchema>) { await this.assertOther(user.id, body.userId); await this.prisma.mute.upsert({ where: { muterId_mutedId: { muterId: user.id, mutedId: body.userId } }, create: { muterId: user.id, mutedId: body.userId }, update: {} }); }

  @Delete('safety/mute/:userId')
  @HttpCode(204)
  async unmute(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) { await this.prisma.mute.deleteMany({ where: { muterId: user.id, mutedId: userId } }); }

  @Post('safety/report')
  async report(@CurrentUser() user: AuthUser, @Body(new ZodPipe(reportSchema)) body: z.infer<typeof reportSchema>) {
    await this.assertOther(user.id, body.userId);
    return this.prisma.report.create({ data: { reporterId: user.id, reportedId: body.userId, category: body.category, details: body.details } , select: { id: true, status: true, createdAt: true } });
  }

  @Post('me/reviews')
  async submitReview(@CurrentUser() user: AuthUser, @Body(new ZodPipe(reviewSchema)) body: z.infer<typeof reviewSchema>) {
    const review = await this.prisma.reviewItem.create({ data: { userId: user.id, activityId: body.activityId, assessmentId: body.assessmentId, reason: body.reason }, include: { proofs: true } });
    return { review, next: 'A staff reviewer will check the evidence and update this result. Until then it remains flagged and does not award normal progression.' };
  }

  @Post('me/reviews/:id/proof')
  async addProof(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(proofSchema)) body: z.infer<typeof proofSchema>) {
    const review = await this.prisma.reviewItem.findFirst({ where: { id, userId: user.id, status: 'pending' } });
    if (!review) throw new NotFoundException('Review request not found or already decided.');
    return this.prisma.reviewProof.create({ data: { reviewItemId: id, ...body } });
  }

  @Get('staff/reviews')
  @Roles(Role.ADMIN)
  async queue() { return this.prisma.reviewItem.findMany({ where: { status: 'pending' }, include: { proofs: true, user: { select: { id: true, email: true } } }, orderBy: { createdAt: 'asc' } }); }

  @Post('staff/reviews/:id/decision')
  @Roles(Role.ADMIN)
  async decide(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(decisionSchema)) body: z.infer<typeof decisionSchema>) {
    const review = await this.prisma.reviewItem.findUnique({ where: { id } });
    if (!review) throw new NotFoundException('Review item not found.');
    if (review.status !== 'pending') throw new ConflictException('This review has already been decided.');
    return this.prisma.reviewItem.update({ where: { id }, data: { status: body.status, decisionNote: body.note, decidedAt: new Date() }, include: { proofs: true } });
  }

  private async assertOther(userId: string, targetId: string) { if (userId === targetId) throw new ConflictException('You cannot apply this action to yourself.'); const target = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } }); if (!target) throw new NotFoundException('Athlete not found.'); }
}
