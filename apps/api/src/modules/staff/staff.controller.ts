import { Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { PhotoStorage } from '../../common/photo-storage.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { cardsFor } from '../social/players.js';
import { deleteOrganisation } from '../orgs/org-access.js';
import { STAFF_KINDS, type StaffKind, StaffService } from './staff.service.js';

const snoozeSchema = z.object({ kind: z.enum(STAFF_KINDS), itemId: z.uuid(), days: z.union([z.literal(1), z.literal(3), z.literal(7)]) });
const reportsQuery = z.object({ status: z.enum(['open', 'all']).default('open') });
const reportDecisionSchema = z.object({ status: z.enum(['resolved', 'dismissed']), note: z.string().trim().max(1000).optional() });
const removePhotoSchema = z.object({ note: z.string().trim().max(1000).optional() });

/** Staff-only: counts for the badges, snoozing, and the user-report queue. */
@Controller('staff')
@Roles('ADMIN')
export class StaffController {
  constructor(private readonly prisma: PrismaService, private readonly staff: StaffService, private readonly notifications: NotificationsService, private readonly storage: PhotoStorage) {}

  /** Every organisation, newest first, for staff to review or remove. */
  @Get('organisations')
  async organisations(@Query('q') q?: string) {
    const term = q?.trim().slice(0, 100);
    const rows = await this.prisma.organisation.findMany({
      where: term ? { name: { contains: term, mode: 'insensitive' } } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, name: true, kind: true, createdAt: true, influencerId: true, owner: { select: { email: true } }, _count: { select: { members: true, challenges: true } } },
    });
    return rows.map(({ owner, _count, influencerId, ...o }) => ({ ...o, creatorClub: !!influencerId, ownerEmail: owner.email, members: _count.members, challenges: _count.challenges }));
  }

  @HttpCode(204)
  @Delete('organisations/:id')
  async deleteOrganisation(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    if (!(await deleteOrganisation(this.prisma, this.storage, id))) throw new NotFoundException('Organisation not found.');
  }

  @Get('counts')
  counts() { return this.staff.counts(); }

  @Post('snooze')
  async snooze(@CurrentUser() user: AuthUser, @Body(new ZodPipe(snoozeSchema)) body: z.infer<typeof snoozeSchema>) {
    const item = (await this.staff.describe([{ kind: body.kind, itemId: body.itemId }])).get(`${body.kind}:${body.itemId}`);
    if (!item) throw new NotFoundException('Item not found.');
    if (!item.open) throw new ConflictException('This item has already been decided.');
    const row = await this.staff.snooze(body.kind, body.itemId, body.days, user.id);
    return { kind: row.kind, itemId: row.itemId, until: row.until };
  }

  @HttpCode(204)
  @Delete('snooze/:kind/:itemId')
  async unsnooze(@Param('kind', new ZodPipe(z.enum(STAFF_KINDS))) kind: StaffKind, @Param('itemId', ParseUUIDPipe) itemId: string): Promise<void> {
    await this.staff.unsnooze(kind, itemId);
  }

  /** Items put off for later, soonest back first. */
  @Get('snoozed')
  async snoozed() {
    const rows = await this.prisma.staffSnooze.findMany({ where: { until: { gt: new Date() } }, orderBy: { until: 'asc' }, take: 200 });
    const items = await this.staff.describe(rows.map((r) => ({ kind: r.kind as StaffKind, itemId: r.itemId })));
    return rows.flatMap((r) => {
      const item = items.get(`${r.kind}:${r.itemId}`);
      return item ? [{ ...item, until: r.until }] : [];
    });
  }

  /** User reports, oldest open first, with both people and how often the reported user was reported before. */
  @Get('reports')
  async reports(@Query(new ZodPipe(reportsQuery)) query: z.infer<typeof reportsQuery>) {
    const open = query.status === 'open';
    const snoozed = open ? await this.staff.snoozed('report') : [];
    const rows = await this.prisma.report.findMany({
      where: open ? { status: { in: ['open', 'triaged'] }, ...(snoozed.length ? { id: { notIn: snoozed } } : {}) } : {},
      orderBy: { createdAt: open ? 'asc' : 'desc' },
      take: 100,
      select: { id: true, reporterId: true, reportedId: true, category: true, details: true, status: true, createdAt: true, resolvedAt: true, resolutionNote: true, activityId: true, photoId: true, contentRemovedAt: true, reporter: { select: { email: true } }, reported: { select: { email: true } } },
    });
    const photoIds = rows.flatMap((r) => (r.photoId ? [r.photoId] : []));
    const livePhotos = new Set(photoIds.length ? (await this.prisma.activityPhoto.findMany({ where: { id: { in: photoIds } }, select: { id: true } })).map((p) => p.id) : []);
    const reportedIds = [...new Set(rows.map((r) => r.reportedId))];
    const [cards, totals] = await Promise.all([
      cardsFor(this.prisma, rows.flatMap((r) => [r.reporterId, r.reportedId])),
      reportedIds.length ? this.prisma.report.groupBy({ by: ['reportedId'], where: { reportedId: { in: reportedIds } }, _count: { _all: true } }) : Promise.resolve([]),
    ]);
    const total = new Map(totals.map((t) => [t.reportedId, t._count._all]));
    return rows.map(({ reporter, reported, ...r }) => ({
      ...r,
      reporter: { email: reporter.email, player: cards.get(r.reporterId) ?? null },
      reported: { email: reported.email, player: cards.get(r.reportedId) ?? null },
      // Reports against the same person, this one included.
      reportsAgainst: total.get(r.reportedId) ?? 1,
      // False once the photo is gone, whether staff or its owner removed it.
      photoExists: r.photoId ? livePhotos.has(r.photoId) : false,
    }));
  }

  /**
   * Take a reported photo down. Every open report about the same photo is
   * resolved with it, and the owner is told a photo was removed.
   */
  @Post('reports/:id/remove-photo')
  async removeReportedPhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(removePhotoSchema)) body: z.infer<typeof removePhotoSchema>) {
    const report = await this.prisma.report.findUnique({ where: { id }, select: { id: true, photoId: true } });
    if (!report) throw new NotFoundException('Report not found.');
    if (!report.photoId) throw new ConflictException('This report is not about a photo.');
    const photo = await this.prisma.activityPhoto.findUnique({ where: { id: report.photoId }, select: { id: true, userId: true, storageKey: true } });
    const now = new Date();
    const pending = await this.prisma.$transaction(async (tx) => {
      const open = await tx.report.findMany({ where: { photoId: report.photoId, status: { in: ['open', 'triaged'] } }, select: { id: true, reporterId: true } });
      if (photo) await tx.activityPhoto.deleteMany({ where: { id: photo.id } });
      await tx.report.updateMany({ where: { photoId: report.photoId }, data: { contentRemovedAt: now } });
      await tx.report.updateMany({ where: { id: { in: open.map((r) => r.id) } }, data: { status: 'resolved', resolvedAt: now, resolvedById: user.id, resolutionNote: body.note ?? 'Photo removed.' } });
      await tx.staffSnooze.deleteMany({ where: { kind: 'report', itemId: { in: open.map((r) => r.id) } } });
      for (const r of open) await this.staff.clear('report', r.id, tx);
      return this.notifications.create([
        ...[...new Set(open.map((r) => r.reporterId))].map((userId) => ({ userId, category: 'social' as const, title: 'Report reviewed', body: 'Thanks for your report. Our team has looked into it.' })),
        ...(photo ? [{ userId: photo.userId, category: 'social' as const, title: 'Photo removed', body: 'One of your event photos was removed because it goes against our community rules.' }] : []),
      ], tx);
    });
    await this.storage.discard(photo?.storageKey);
    void this.notifications.push(pending);
    return { id, removed: !!photo };
  }

  @Post('reports/:id/decision')
  async decideReport(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(reportDecisionSchema)) body: z.infer<typeof reportDecisionSchema>) {
    const report = await this.prisma.report.findUnique({ where: { id }, select: { id: true, status: true, reporterId: true } });
    if (!report) throw new NotFoundException('Report not found.');
    if (report.status === 'resolved' || report.status === 'dismissed') throw new ConflictException('This report has already been handled.');
    const pending = await this.prisma.$transaction(async (tx) => {
      await tx.report.update({ where: { id }, data: { status: body.status, resolvedAt: new Date(), resolvedById: user.id, resolutionNote: body.note } });
      await tx.staffSnooze.deleteMany({ where: { kind: 'report', itemId: id } });
      await this.staff.clear('report', id, tx);
      // The reporter hears it was looked at, never what was done.
      return this.notifications.create([{ userId: report.reporterId, category: 'social', title: 'Report reviewed', body: 'Thanks for your report. Our team has looked into it.' }], tx);
    });
    void this.notifications.push(pending);
    return { id, status: body.status };
  }
}
