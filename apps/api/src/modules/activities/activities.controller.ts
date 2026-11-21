import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import {
  type BatchActivitiesDto,
  batchActivitiesSchema,
  type CreateActivityDto,
  createActivitySchema,
  type ListActivitiesDto,
  listActivitiesSchema,
  type UpdateActivityDto,
  updateActivitySchema,
} from './activities.schemas.js';
import { ActivitiesService } from './activities.service.js';
import { ActivityTagsService } from './activity-tags.service.js';
import { EMPTY_REACTIONS, summariseReactions } from './reactions.js';
import { cleanJpeg, MAX_PHOTO_BYTES } from '../users/photo.js';
import { withEffort } from './effort.js';

const activityPhotoSchema = z.object({
  mimeType: z.literal('image/jpeg', { error: 'Send the photo as a JPEG.' }),
  data: z.string().min(1).max(Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 4),
  caption: z.string().trim().max(160).nullish(),
});

const lastQuery = z.object({ typeKey: z.string().min(1).max(40) });
const dailyQuery = z.object({ days: z.coerce.number().int().min(1).max(60).default(7) });

@Controller('activities')
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService, private readonly prisma: PrismaService, private readonly tags: ActivityTagsService) {}

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createActivitySchema)) body: CreateActivityDto) {
    const { tagUserIds, ...dto } = body;
    // Checked first, so a tag that cannot be sent never leaves a half-done log.
    const tagged = await this.tags.assertTaggable(user.id, dto.typeKey, tagUserIds ?? []);
    const result = await this.activities.create(user.id, dto);
    await this.tags.tag(user.id, result.activity, tagged);
    return result;
  }

  /** "Log the week" or a brick session, in one transaction (A6). */
  @Post('batch')
  batch(@CurrentUser() user: AuthUser, @Body(new ZodPipe(batchActivitiesSchema)) body: BatchActivitiesDto) {
    return this.activities.createBatch(user.id, body);
  }

  /** The most recent session of a type, with its sets — for "repeat last session" (A6). */
  @Get('last')
  async last(@CurrentUser() user: AuthUser, @Query(new ZodPipe(lastQuery)) query: z.infer<typeof lastQuery>) {
    const activity = await this.prisma.activity.findFirst({
      where: { userId: user.id, typeKey: query.typeKey, deletedAt: null, status: { in: ['accepted', 'flagged'] } },
      orderBy: { startedAt: 'desc' },
      include: { sets: { orderBy: { position: 'asc' } } },
    });
    return { activity: activity ? { ...activity, sets: withEffort(activity.sets) } : null };
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(listActivitiesSchema)) query: ListActivitiesDto) {
    return this.activities.list(user.id, query);
  }

  @Get('daily')
  daily(@CurrentUser() user: AuthUser, @Query(new ZodPipe(dailyQuery)) query: z.infer<typeof dailyQuery>) {
    return this.activities.daily(user.id, query.days);
  }

  @Post(':id/photos')
  async addPhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(activityPhotoSchema)) body: z.infer<typeof activityPhotoSchema>) {
    const bytes = await this.preparePhoto(user.id, id, body.data);
    const existing = await this.prisma.activityPhoto.findUnique({ where: { activityId: id }, select: { id: true } });
    if (existing) throw new BadRequestException('This activity already has an event photo.');
    const photo = await this.prisma.activityPhoto.create({ data: { userId: user.id, activityId: id, data: new Uint8Array(bytes.bytes), mimeType: 'image/jpeg', byteSize: bytes.bytes.length, caption: body.caption ?? null }, select: { id: true, caption: true, createdAt: true } });
    return { photo: { ...photo, photoId: photo.id, width: bytes.width, height: bytes.height } };
  }

  /** Swap the event photo for a new one in one step, so a failed upload never leaves the event without its photo. */
  @Put(':id/photo')
  async replacePhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(activityPhotoSchema)) body: z.infer<typeof activityPhotoSchema>) {
    const bytes = await this.preparePhoto(user.id, id, body.data);
    const photo = await this.prisma.$transaction(async (tx) => {
      const previous = await tx.activityPhoto.findUnique({ where: { activityId: id }, select: { caption: true } });
      await tx.activityPhoto.deleteMany({ where: { activityId: id, userId: user.id } });
      // A new id per photo, so clients that cache photo bytes by id never show the old image.
      return tx.activityPhoto.create({ data: { userId: user.id, activityId: id, data: new Uint8Array(bytes.bytes), mimeType: 'image/jpeg', byteSize: bytes.bytes.length, caption: body.caption ?? previous?.caption ?? null }, select: { id: true, caption: true, createdAt: true } });
    });
    return { photo: { ...photo, photoId: photo.id, width: bytes.width, height: bytes.height } };
  }

  private async preparePhoto(userId: string, activityId: string, data: string) {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new BadRequestException('The photo data is not valid base64.');
    const activity = await this.prisma.activity.findFirst({ where: { id: activityId, userId, deletedAt: null, status: 'accepted', category: { in: ['fitness', 'sport'] } }, select: { id: true } });
    if (!activity) throw new NotFoundException('Activity not found.');
    const raw = Buffer.from(data, 'base64');
    if (raw.length > MAX_PHOTO_BYTES) throw new BadRequestException('That photo is too large. Choose a smaller one.');
    return cleanJpeg(raw);
  }

  /** Authenticated photo bytes. Only the owner or an accepted friend may read them. */
  @Get('photos/:photoId')
  async getPhoto(@CurrentUser() user: AuthUser, @Param('photoId', new ParseUUIDPipe()) photoId: string) {
    const photo = await this.prisma.activityPhoto.findUnique({ where: { id: photoId }, select: { id: true, data: true, mimeType: true, userId: true, activity: { select: { status: true, deletedAt: true } } } });
    if (!photo || photo.activity.deletedAt || photo.activity.status !== 'accepted') throw new NotFoundException('Photo not found.');
    if (photo.userId !== user.id) {
      const [friendship, profile] = await Promise.all([
        this.prisma.friendship.findFirst({ where: { status: 'accepted', OR: [{ requesterId: user.id, addresseeId: photo.userId }, { requesterId: photo.userId, addresseeId: user.id }] }, select: { id: true } }),
        this.prisma.profile.findUnique({ where: { userId: photo.userId }, select: { publicActivityPhotos: true } }),
      ]);
      if (!friendship || !profile?.publicActivityPhotos) throw new NotFoundException('Photo not found.');
    }
    return { photoId: photo.id, mimeType: photo.mimeType, data: Buffer.from(photo.data).toString('base64') };
  }

  @Delete(':id/photos/:photoId')
  async removePhoto(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('photoId', ParseUUIDPipe) photoId: string) {
    const removed = await this.prisma.activityPhoto.deleteMany({ where: { id: photoId, activityId: id, userId: user.id } });
    if (!removed.count) throw new NotFoundException('Photo not found.');
    return { removed: true };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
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
