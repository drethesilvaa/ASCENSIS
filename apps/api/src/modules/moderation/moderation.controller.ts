import { Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { Role } from '../../generated/prisma/client.js';
import { resolveActivity, resolveAssessment } from '../assessments/review-decision.js';
import { ProgressionService } from '../progression/progression.service.js';
import { endCreatorClubMemberships } from '../orgs/creator-club-rules.js';
import { cardsFor } from '../social/players.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StaffService } from '../staff/staff.service.js';

const targetSchema = z.object({ userId: z.uuid() });
/** A report about a person, or about one of their posts (`activityId`) or photos (`photoId`). */
const reportSchema = z.object({ userId: z.uuid(), category: z.enum(['harassment', 'spam', 'unsafe', 'impersonation', 'other']), details: z.string().trim().max(2000).optional(), activityId: z.uuid().optional(), photoId: z.uuid().optional() });
const reviewSchema = z.object({ activityId: z.uuid().optional(), assessmentId: z.uuid().optional(), reason: z.string().trim().min(3).max(500) }).refine((v) => v.activityId || v.assessmentId, 'Choose a result to review.');
const proofSchema = z.object({ kind: z.enum(['video', 'race_link', 'document', 'other']), uri: z.string().url().max(2000), note: z.string().trim().max(1000).optional() });
const decisionSchema = z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().max(1000).optional() });

@Controller()
export class ModerationController {
  constructor(private readonly prisma: PrismaService, private readonly progression: ProgressionService, private readonly staff: StaffService, private readonly notifications: NotificationsService) {}

  /** The athletes you have blocked or muted, for Settings › Privacy. */
  @Get('safety')
  async mine(@CurrentUser() user: AuthUser) {
    const [blocks, mutes] = await Promise.all([
      this.prisma.block.findMany({ where: { blockerId: user.id }, orderBy: { createdAt: 'desc' }, select: { blockedId: true, createdAt: true } }),
      this.prisma.mute.findMany({ where: { muterId: user.id }, orderBy: { createdAt: 'desc' }, select: { mutedId: true, createdAt: true } }),
    ]);
    const cards = await cardsFor(this.prisma, [...blocks.map((b) => b.blockedId), ...mutes.map((m) => m.mutedId)]);
    const entry = (userId: string, since: Date) => ({ userId, since, player: cards.get(userId) ?? null });
    return { blocked: blocks.map((b) => entry(b.blockedId, b.createdAt)), muted: mutes.map((m) => entry(m.mutedId, m.createdAt)) };
  }

  @Post('safety/block')
  @HttpCode(204)
  async block(@CurrentUser() user: AuthUser, @Body(new ZodPipe(targetSchema)) body: z.infer<typeof targetSchema>) {
    await this.assertOther(user.id, body.userId);
    const pair = [{ requesterId: user.id, addresseeId: body.userId }, { requesterId: body.userId, addresseeId: user.id }];
    const rivals = [{ challengerId: user.id, opponentId: body.userId }, { challengerId: body.userId, opponentId: user.id }];
    // Blocking ends the friendship and any rivalry that has not started. Active rivalries run their course.
    await this.prisma.$transaction([
      this.prisma.block.upsert({ where: { blockerId_blockedId: { blockerId: user.id, blockedId: body.userId } }, create: { blockerId: user.id, blockedId: body.userId }, update: {} }),
      this.prisma.friendship.deleteMany({ where: { OR: pair } }),
      this.prisma.rivalry.updateMany({ where: { status: 'pending', OR: rivals }, data: { status: 'cancelled' } }),
      endCreatorClubMemberships(this.prisma, user.id, body.userId),
    ]);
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
    // The post or photo must belong to the person being reported.
    let activityId = body.activityId;
    if (body.photoId) {
      const photo = await this.prisma.activityPhoto.findFirst({ where: { id: body.photoId, userId: body.userId }, select: { activityId: true } });
      if (!photo) throw new NotFoundException('Photo not found.');
      activityId = photo.activityId;
    } else if (activityId && !(await this.prisma.activity.findFirst({ where: { id: activityId, userId: body.userId }, select: { id: true } }))) {
      throw new NotFoundException('Post not found.');
    }
    const report = await this.prisma.report.create({ data: { reporterId: user.id, reportedId: body.userId, category: body.category, details: body.details, activityId, photoId: body.photoId }, select: { id: true, status: true, createdAt: true } });
    const what = body.photoId ? 'Photo' : activityId ? 'Post' : 'User';
    await this.staff.tell({ kind: 'report', itemId: report.id, title: `${what} reported`, body: `A ${what.toLowerCase()} was reported for ${body.category}.` });
    return report;
  }

  /** Your review requests, newest first, with the proof you attached and the result they are about. */
  @Get('me/reviews')
  async myReviews(@CurrentUser() user: AuthUser) {
    const reviews = await this.prisma.reviewItem.findMany({ where: { userId: user.id }, include: { proofs: { orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'desc' }, take: 50 });
    const [activities, assessments] = await Promise.all([
      this.prisma.activity.findMany({ where: { id: { in: reviews.flatMap((r) => (r.activityId ? [r.activityId] : [])) } }, select: { id: true, typeKey: true, startedAt: true, status: true } }),
      this.prisma.assessment.findMany({ where: { id: { in: reviews.flatMap((r) => (r.assessmentId ? [r.assessmentId] : [])) } }, select: { id: true, typeKey: true, rawValue: true, unit: true, measuredAt: true, status: true } }),
    ]);
    return reviews.map((r) => ({
      ...r,
      activity: activities.find((a) => a.id === r.activityId) ?? null,
      assessment: assessments.find((a) => a.id === r.assessmentId) ?? null,
    }));
  }

  @Post('me/reviews')
  async submitReview(@CurrentUser() user: AuthUser, @Body(new ZodPipe(reviewSchema)) body: z.infer<typeof reviewSchema>) {
    // Only your own results, and only once at a time.
    if (body.activityId && !(await this.prisma.activity.findFirst({ where: { id: body.activityId, userId: user.id, deletedAt: null }, select: { id: true } }))) throw new NotFoundException('Result not found.');
    if (body.assessmentId && !(await this.prisma.assessment.findFirst({ where: { id: body.assessmentId, userId: user.id, deletedAt: null }, select: { id: true } }))) throw new NotFoundException('Result not found.');
    const open = await this.prisma.reviewItem.findFirst({ where: { userId: user.id, status: 'pending', OR: [...(body.activityId ? [{ activityId: body.activityId }] : []), ...(body.assessmentId ? [{ assessmentId: body.assessmentId }] : [])] } });
    if (open) throw new ConflictException('A review of this result is already waiting.');
    const review = await this.prisma.reviewItem.create({ data: { userId: user.id, activityId: body.activityId, assessmentId: body.assessmentId, reason: body.reason }, include: { proofs: true } });
    await this.staff.tell({ kind: 'review', itemId: review.id, title: 'Review requested', body: body.reason });
    return { review, next: 'A staff reviewer will check the evidence and update this result. Until then it remains flagged and does not award normal progression.' };
  }

  @Post('me/reviews/:id/proof')
  async addProof(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(proofSchema)) body: z.infer<typeof proofSchema>) {
    const review = await this.prisma.reviewItem.findFirst({ where: { id, userId: user.id, status: 'pending' } });
    if (!review) throw new NotFoundException('Review request not found or already decided.');
    const proof = await this.prisma.reviewProof.create({ data: { reviewItemId: id, ...body } });
    // Same group as the request, so a burst of proof gives one push.
    await this.staff.tell({ kind: 'review', itemId: id, title: 'New proof on a review', body: review.reason });
    return proof;
  }

  @Get('staff/reviews')
  @Roles(Role.ADMIN)
  async queue() {
    const snoozed = await this.staff.snoozed('review');
    return this.prisma.reviewItem.findMany({ where: { status: 'pending', ...(snoozed.length ? { id: { notIn: snoozed } } : {}) }, include: { proofs: true, user: { select: { id: true, email: true } } }, orderBy: { createdAt: 'asc' } });
  }

  @Post('staff/reviews/:id/decision')
  @Roles(Role.ADMIN)
  async decide(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(decisionSchema)) body: z.infer<typeof decisionSchema>) {
    const review = await this.prisma.reviewItem.findUnique({ where: { id } });
    if (!review) throw new NotFoundException('Review item not found.');
    if (review.status !== 'pending') throw new ConflictException('This review has already been decided.');
    // The decision applies to the result itself, not only to the request.
    const decision = body.status === 'approved' ? 'accept' : 'reject';
    if (review.activityId) await resolveActivity(this.prisma, this.progression, review.activityId, decision);
    else if (review.assessmentId) await resolveAssessment(this.prisma, this.progression, review.assessmentId, decision);
    const decided = await this.prisma.$transaction(async (tx) => {
      await tx.staffSnooze.deleteMany({ where: { kind: 'review', itemId: id } });
      await this.staff.clear('review', id, tx);
      return tx.reviewItem.update({ where: { id }, data: { status: body.status, decisionNote: body.note, decidedAt: new Date() }, include: { proofs: true } });
    });
    const approved = body.status === 'approved';
    const data = review.activityId ? { screen: 'activity', activityId: review.activityId } : { screen: 'reviews' };
    void this.notifications.push(await this.notifications.create([{
      userId: review.userId,
      category: 'milestone',
      title: approved ? 'Review approved' : 'Review rejected',
      body: body.note ?? (approved ? 'Your result was approved and counts again.' : 'Your result was not approved. It stays on your record but does not count.'),
      data,
    }]));
    return decided;
  }

  private async assertOther(userId: string, targetId: string) { if (userId === targetId) throw new ConflictException('You cannot apply this action to yourself.'); const target = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } }); if (!target) throw new NotFoundException('Athlete not found.'); }
}
