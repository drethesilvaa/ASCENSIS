import { randomUUID } from 'node:crypto';
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { Feature } from '../../common/features.js';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PhotoStorage, PhotoStore } from '../../common/photo-storage.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { assertNotBlocked } from '../moderation/safety.js';
import { RequiresFeature } from '../billing/requires-feature.js';
import { decodePhoto } from '../users/photo.js';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { EntitlementsService } from '../billing/entitlements.service.js';

const uploadSchema = z.object({ takenOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), label: z.string().trim().max(80).nullable().optional(), mimeType: z.literal('image/jpeg'), data: z.string().min(1) }).strict();
const photo = { id: true, athleteId: true, takenOn: true, label: true, mimeType: true, byteSize: true, createdAt: true } as const;

@Controller()
export class CoachProgressPhotosController {
  constructor(private readonly prisma: PrismaService, private readonly storage: PhotoStorage, private readonly entitlements: EntitlementsService) {}

  @Feature('photo_uploads')
  @Post('me/progress-photos')
  async upload(@CurrentUser() athlete: AuthUser, @Body(new ZodPipe(uploadSchema)) body: z.infer<typeof uploadSchema>) {
    const { bytes } = decodePhoto(body.data);
    const id = randomUUID();
    const columns = await this.storage.stash(PhotoStore.progressKey(athlete.id, id), new Uint8Array(bytes));
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await this.entitlements.assertFreeLimitLocked(tx, athlete, 'progressPhotos', () => tx.progressPhoto.count({ where: { athleteId: athlete.id } }));
        return tx.progressPhoto.create({ data: { id, athleteId: athlete.id, takenOn: body.takenOn, label: body.label ?? null, ...columns, mimeType: 'image/jpeg', byteSize: bytes.length }, select: photo });
      });
      return { ...created, imageData: bytes.toString('base64') };
    } catch (error) {
      await this.storage.discard(columns.storageKey);
      throw error;
    }
  }

  @Feature('photo_uploads')
  @Get('me/progress-photos')
  async mine(@CurrentUser() athlete: AuthUser) {
    const rows = await this.prisma.progressPhoto.findMany({ where: { athleteId: athlete.id }, orderBy: [{ takenOn: 'desc' }, { createdAt: 'desc' }], include: { shares: { select: { coachId: true } } } });
    return Promise.all(rows.map(async ({ data, storageKey, shares, ...row }) => ({ ...row, imageData: (await this.storage.load({ data, storageKey }))?.toString('base64') ?? null, shares: shares.map((share) => share.coachId) })));
  }

  @Feature('photo_uploads')
  @Delete('me/progress-photos/:id')
  async remove(@CurrentUser() athlete: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.prisma.progressPhoto.findFirst({ where: { id, athleteId: athlete.id }, select: { storageKey: true } });
    if (!row) throw new NotFoundException('Progress photo not found.');
    await this.prisma.progressPhoto.delete({ where: { id } });
    await this.storage.discard(row.storageKey);
    return { deleted: true };
  }

  @Feature('photo_uploads')
  @Post('me/progress-photos/:id/share/:coachId')
  async share(@CurrentUser() athlete: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('coachId', ParseUUIDPipe) coachId: string) {
    const owned = await this.prisma.progressPhoto.findFirst({ where: { id, athleteId: athlete.id }, select: { id: true } });
    if (!owned) throw new NotFoundException('Progress photo not found.');
    const relationship = await this.prisma.coachAttestation.findFirst({ where: { coachId, athleteId: athlete.id, status: 'verified' }, select: { id: true } });
    if (!relationship) throw new ForbiddenException('Share progress photos only with a verified coach.');
    await assertNotBlocked(this.prisma, coachId, athlete.id);
    return this.prisma.progressPhotoShare.upsert({ where: { photoId_coachId: { photoId: id, coachId } }, create: { photoId: id, coachId }, update: {} });
  }

  @Feature('photo_uploads')
  @Delete('me/progress-photos/:id/share/:coachId')
  async unshare(@CurrentUser() athlete: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('coachId', ParseUUIDPipe) coachId: string) {
    await this.prisma.progressPhotoShare.deleteMany({ where: { photoId: id, coachId, photo: { athleteId: athlete.id } } });
    return { revoked: true };
  }

  @RequiresFeature('coach')
  @Get('coach/clients/:clientId/progress-photos')
  async clientPhotos(@CurrentUser() coach: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string) {
    const relationship = await this.prisma.coachAttestation.findFirst({ where: { coachId: coach.id, athleteId: clientId, status: 'verified' }, select: { id: true } });
    if (!relationship) throw new NotFoundException('Verified athlete relationship not found.');
    await assertNotBlocked(this.prisma, coach.id, clientId);
    const rows = await this.prisma.progressPhoto.findMany({ where: { athleteId: clientId, shares: { some: { coachId: coach.id } } }, orderBy: [{ takenOn: 'asc' }, { createdAt: 'asc' }], select: { ...photo, data: true, storageKey: true } });
    return Promise.all(rows.map(async ({ data, storageKey, ...row }) => ({ ...row, imageData: (await this.storage.load({ data, storageKey }))?.toString('base64') ?? null })));
  }
}
