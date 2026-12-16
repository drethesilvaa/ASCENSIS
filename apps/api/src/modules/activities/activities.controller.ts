import { Throttle } from '@nestjs/throttler';
import { CoachWorkoutsService } from '../coach/coach-workouts.service.js';
import { Feature } from '../../common/features.js';
import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PhotoStorage, PhotoStore } from '../../common/photo-storage.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import {
  type BatchActivitiesDto,
  batchActivitiesSchema,
  bjjUpdateSchema,
  matchUpdateSchema, pitchUpdateSchema,
  type CreateActivityDto,
  createActivitySchema,
  type ListActivitiesDto,
  listActivitiesSchema,
  type UpdateActivityDto,
  updateActivitySchema,
  bulkClassificationSchema,
} from './activities.schemas.js';
import { ActivitiesService } from './activities.service.js';
import { ActivityTagsService } from './activity-tags.service.js';
import { EMPTY_REACTIONS, summariseReactions } from './reactions.js';
import { cleanJpeg, MAX_PHOTO_BYTES } from '../users/photo.js';
import { withEffort } from './effort.js';
import { photoCapable } from './photo-types.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { routeGpx, sessionsCsv } from './export-files.js';

const activityPhotoSchema = z.object({
  mimeType: z.literal('image/jpeg', { error: 'Send the photo as a JPEG.' }),
  data: z.string().min(1).max(Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 4),
  caption: z.string().trim().max(160).nullish(),
});

const lastQuery = z.object({ typeKey: z.string().min(1).max(40) });
const dailyQuery = z.object({ days: z.coerce.number().int().min(1).max(60).default(7) });

@Controller('activities')
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService, private readonly prisma: PrismaService, private readonly tags: ActivityTagsService, private readonly storage: PhotoStorage, private readonly coachWorkouts: CoachWorkoutsService, private readonly entitlements: EntitlementsService) {}

  // Generous: an offline outbox flushes its queue in one go, and released builds treat a 429 as a refusal.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createActivitySchema)) body: CreateActivityDto) {
    const { tagUserIds, coachWorkoutId, ...dto } = body;
    // Checked first, so a tag that cannot be sent never leaves a half-done log.
    const tagged = await this.tags.assertTaggable(user.id, dto.typeKey, tagUserIds ?? []);
    const result = await this.activities.create(user.id, dto);
    await this.tags.tag(user.id, result.activity, tagged);
    const coachWorkoutDone = coachWorkoutId && result.activity.status !== 'rejected' ? await this.coachWorkouts.complete(user.id, coachWorkoutId, result.activity) : false;
    return coachWorkoutId ? { ...result, coachWorkoutDone } : result;
  }

  /** "Log the week" or a brick session, in one transaction (A6). */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('batch')
  batch(@CurrentUser() user: AuthUser, @Body(new ZodPipe(batchActivitiesSchema)) body: BatchActivitiesDto) {
    return this.activities.createBatch(user.id, body);
  }

  /** The most recent session of a type, with its sets, for "repeat last session" (A6). */
  @Get('last')
  async last(@CurrentUser() user: AuthUser, @Query(new ZodPipe(lastQuery)) query: z.infer<typeof lastQuery>) {
    const window = await this.entitlements.historyWindow(user);
    const activity = await this.prisma.activity.findFirst({
      where: { userId: user.id, typeKey: query.typeKey, deletedAt: null, status: { in: ['accepted', 'flagged'] }, ...(window ? { localDate: { gte: window.floor } } : {}) },
      orderBy: { startedAt: 'desc' },
      include: { sets: { orderBy: { position: 'asc' } } },
    });
    return { activity: activity ? { ...activity, sets: withEffort(activity.sets) } : null };
  }

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(listActivitiesSchema)) query: ListActivitiesDto) {
    // Free accounts see the last 60 days of sessions; older ones stay saved and come back with Pro.
    const window = await this.entitlements.historyWindow(user);
    const from = window && (!query.from || query.from < window.floor) ? window.floor : query.from;
    return { ...(await this.activities.list(user.id, { ...query, from })), historyFloor: window?.floor ?? null };
  }

  @Get('classification-review')
  async classificationReview(@CurrentUser() user: AuthUser) {
    const window = await this.entitlements.historyWindow(user);
    return this.activities.classificationReview(user.id, window?.floor ?? null);
  }

  @Post('classification/bulk')
  async classifyBulk(@CurrentUser() user: AuthUser, @Body(new ZodPipe(bulkClassificationSchema)) body: z.infer<typeof bulkClassificationSchema>) {
    const results = [];
    for (const id of body.activityIds) results.push(await this.activities.update(user.id, id, { typeKey: body.typeKey }));
    return { classified: results.length, activities: results.map((r) => r.activity), progress: results.at(-1)?.progress ?? null };
  }

  @Get('daily')
  daily(@CurrentUser() user: AuthUser, @Query(new ZodPipe(dailyQuery)) query: z.infer<typeof dailyQuery>) {
    return this.activities.daily(user.id, query.days);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Feature('photo_uploads')
  @Post(':id/photos')
  async addPhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(activityPhotoSchema)) body: z.infer<typeof activityPhotoSchema>) {
    const bytes = await this.preparePhoto(user.id, id, body.data);
    const existing = await this.prisma.activityPhoto.findUnique({ where: { activityId: id }, select: { id: true } });
    if (existing) throw new BadRequestException('This activity already has an event photo.');
    const stored = await this.storePhoto(user.id, bytes.bytes);
    try {
      const photo = await this.prisma.activityPhoto.create({ data: { id: stored.id, userId: user.id, activityId: id, ...stored.columns, mimeType: 'image/jpeg', byteSize: bytes.bytes.length, caption: body.caption ?? null }, select: { id: true, caption: true, createdAt: true } });
      return { photo: { ...photo, photoId: photo.id, width: bytes.width, height: bytes.height } };
    } catch (error) {
      await this.discard(stored.columns.storageKey);
      throw error;
    }
  }

  /** Swap the event photo for a new one in one step, so a failed upload never leaves the event without its photo. */
  /** Rolls, gi and competition details of a BJJ session, imported sessions included. */
  @Put(':id/bjj')
  async setBjj(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(bjjUpdateSchema)) body: z.infer<typeof bjjUpdateSchema>) {
    return { activity: await this.activities.setBjj(user.id, id, body.bjj) };
  }

  /** How a match went (result, score, opponent), imported sessions included. */
  @Put(':id/match')
  async setMatch(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(matchUpdateSchema)) body: z.infer<typeof matchUpdateSchema>) {
    return { activity: await this.activities.setMatch(user.id, id, body.match) };
  }

  /** 5, 7 or 11-a-side, for the drawn pitch of a football session. */
  @Put(':id/pitch')
  async setPitch(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(pitchUpdateSchema)) body: z.infer<typeof pitchUpdateSchema>) {
    return { activity: await this.activities.setPitchFormat(user.id, id, body.format) };
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Feature('photo_uploads')
  @Put(':id/photo')
  async replacePhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(activityPhotoSchema)) body: z.infer<typeof activityPhotoSchema>) {
    const bytes = await this.preparePhoto(user.id, id, body.data);
    const stored = await this.storePhoto(user.id, bytes.bytes);
    let oldKey: string | null = null;
    try {
      const photo = await this.prisma.$transaction(async (tx) => {
        const previous = await tx.activityPhoto.findUnique({ where: { activityId: id }, select: { caption: true, storageKey: true } });
        oldKey = previous?.storageKey ?? null;
        await tx.activityPhoto.deleteMany({ where: { activityId: id, userId: user.id } });
        // A new id per photo, so clients that cache photo bytes by id never show the old image.
        return tx.activityPhoto.create({ data: { id: stored.id, userId: user.id, activityId: id, ...stored.columns, mimeType: 'image/jpeg', byteSize: bytes.bytes.length, caption: body.caption ?? previous?.caption ?? null }, select: { id: true, caption: true, createdAt: true } });
      });
      await this.discard(oldKey);
      return { photo: { ...photo, photoId: photo.id, width: bytes.width, height: bytes.height } };
    } catch (error) {
      await this.discard(stored.columns.storageKey);
      throw error;
    }
  }

  private async preparePhoto(userId: string, activityId: string, data: string) {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new BadRequestException('The photo data is not valid base64.');
    const activity = await this.prisma.activity.findFirst({ where: { id: activityId, userId, deletedAt: null, status: 'accepted', ...photoCapable }, select: { id: true } });
    if (!activity) throw new NotFoundException('Activity not found.');
    const raw = Buffer.from(data, 'base64');
    if (raw.length > MAX_PHOTO_BYTES) throw new BadRequestException('That photo is too large. Choose a smaller one.');
    return cleanJpeg(raw);
  }

  /** Put the bytes in R2 when it is set up, otherwise keep them for the database row. */
  private async storePhoto(userId: string, bytes: Uint8Array | Buffer) {
    const id = randomUUID();
    return { id, columns: await this.storage.stash(PhotoStore.keyFor(userId, id), new Uint8Array(bytes)) };
  }

  private discard(storageKey: string | null | undefined) {
    return this.storage.discard(storageKey);
  }

  /**
   * Authenticated photo. Only the owner or an accepted friend may read it.
   * With `?as=url` a photo kept in R2 comes back as a signed link the app
   * loads directly; otherwise (older apps) the bytes come back as base64.
   */
  @Get('photos/:photoId')
  async getPhoto(@CurrentUser() user: AuthUser, @Param('photoId', new ParseUUIDPipe()) photoId: string, @Query('as') as?: string) {
    const photo = await this.prisma.activityPhoto.findUnique({ where: { id: photoId }, select: { id: true, data: true, storageKey: true, mimeType: true, userId: true, activity: { select: { status: true, deletedAt: true } } } });
    if (!photo || photo.activity.deletedAt || photo.activity.status !== 'accepted') throw new NotFoundException('Photo not found.');
    // Staff can open any photo, so they can check one that was reported.
    if (photo.userId !== user.id && user.role !== 'ADMIN') {
      const [friendship, profile] = await Promise.all([
        this.prisma.friendship.findFirst({ where: { status: 'accepted', OR: [{ requesterId: user.id, addresseeId: photo.userId }, { requesterId: photo.userId, addresseeId: user.id }] }, select: { id: true } }),
        this.prisma.profile.findUnique({ where: { userId: photo.userId }, select: { publicActivityPhotos: true, publicSessionDetails: true } }),
      ]);
      if (!friendship || !profile?.publicActivityPhotos || !profile.publicSessionDetails) throw new NotFoundException('Photo not found.');
    }
    if (photo.storageKey && this.storage.enabled) {
      if (as === 'url') {
        const seconds = 3600;
        return { photoId: photo.id, mimeType: photo.mimeType, url: await this.storage.signedUrl(photo.storageKey, seconds), expiresAt: new Date(Date.now() + seconds * 1000).toISOString() };
      }
      return { photoId: photo.id, mimeType: photo.mimeType, data: (await this.storage.get(photo.storageKey)).toString('base64') };
    }
    if (!photo.data) throw new NotFoundException('Photo not found.');
    return { photoId: photo.id, mimeType: photo.mimeType, data: Buffer.from(photo.data).toString('base64') };
  }

  @Delete(':id/photos/:photoId')
  async removePhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('photoId', ParseUUIDPipe) photoId: string) {
    const photo = await this.prisma.activityPhoto.findFirst({ where: { id: photoId, activityId: id, userId: user.id }, select: { storageKey: true } });
    const removed = await this.prisma.activityPhoto.deleteMany({ where: { id: photoId, activityId: id, userId: user.id } });
    if (!removed.count) throw new NotFoundException('Photo not found.');
    await this.discard(photo?.storageKey);
    return { removed: true };
  }

  /** Ascensis Pro: every session as CSV. Returned as text in JSON so the app can save or share it. Not the GDPR export (always free). */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('export.csv')
  async exportCsv(@CurrentUser() user: AuthUser) {
    await this.entitlements.assertPro(user, 'export');
    const rows = await this.prisma.activity.findMany({
      where: { userId: user.id, deletedAt: null, status: { in: ['accepted', 'flagged'] } },
      orderBy: { startedAt: 'asc' },
      select: { id: true, typeKey: true, startedAt: true, localDate: true, durationSec: true, source: true, metrics: true },
    });
    return { filename: `ascensis-sessions-${new Date().toISOString().slice(0, 10)}.csv`, mimeType: 'text/csv', content: sessionsCsv(rows) };
  }

  /** Ascensis Pro: one of your own sessions' route as GPX. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get(':id/route.gpx')
  async exportGpx(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.entitlements.assertPro(user, 'export');
    const activity = await this.prisma.activity.findFirst({ where: { id, userId: user.id, deletedAt: null }, select: { typeKey: true, startedAt: true, localDate: true, route: { select: { polyline: true } } } });
    if (!activity?.route) throw new NotFoundException('This session has no route.');
    const name = `${activity.typeKey} ${activity.localDate}`;
    const content = routeGpx(activity.route.polyline, name, activity.startedAt);
    if (!content) throw new NotFoundException('This session has no route.');
    return { filename: `ascensis-${activity.typeKey}-${activity.localDate}.gpx`, mimeType: 'application/gpx+xml', content };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const window = await this.entitlements.historyWindow(user);
    if (window) {
      const row = await this.prisma.activity.findFirst({ where: { id, userId: user.id, deletedAt: null }, select: { localDate: true } });
      if (!row || row.localDate < window.floor) throw new NotFoundException('Activity not found.');
    }
    const activity = await this.activities.get(user.id, id);
    const [together, reactionRows] = await Promise.all([
      this.tags.forActivity(user.id, id),
      this.prisma.activityReaction.findMany({ where: { activityId: id }, select: { activityId: true, userId: true, emoji: true } }),
    ]);
    return { ...activity, ...together, reactions: summariseReactions(reactionRows, user.id).get(id) ?? EMPTY_REACTIONS };
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateActivitySchema)) body: UpdateActivityDto) {
    return this.activities.update(user.id, id, body);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.activities.remove(user.id, id);
  }
}
