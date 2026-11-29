import { Throttle } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import { Feature } from '../../common/features.js';
import { Body, Controller, Delete, Get, Header, HttpCode, NotFoundException, Param, ParseUUIDPipe, Put, StreamableFile } from '@nestjs/common';
import type { z } from 'zod';
import { type AuthUser, CurrentUser, Public } from '../../common/auth.js';
import { PhotoStorage, PhotoStore } from '../../common/photo-storage.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { decodePhoto, photoPath, photoUploadSchema } from './photo.js';

@Controller()
export class PhotosController {
  constructor(private readonly prisma: PrismaService, private readonly storage: PhotoStorage) {}

  /** Set or replace the profile photo. The old URL stops working immediately. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Feature('photo_uploads')
  @Put('me/photo')
  async upload(@CurrentUser() user: AuthUser, @Body(new ZodPipe(photoUploadSchema)) body: z.infer<typeof photoUploadSchema>) {
    const { bytes, width, height } = decodePhoto(body.data);
    const id = randomUUID();
    const columns = await this.storage.stash(PhotoStore.profileKey(user.id, id), new Uint8Array(bytes));
    let oldKey: string | null = null;
    try {
      const photo = await this.prisma.$transaction(async (tx) => {
        oldKey = (await tx.profilePhoto.findUnique({ where: { userId: user.id }, select: { storageKey: true } }))?.storageKey ?? null;
        await tx.profilePhoto.deleteMany({ where: { userId: user.id } });
        return tx.profilePhoto.create({ data: { id, userId: user.id, ...columns, mimeType: 'image/jpeg', byteSize: bytes.length }, select: { id: true } });
      });
      await this.storage.discard(oldKey);
      return { photoUrl: photoPath(photo.id), width, height };
    } catch (error) {
      await this.storage.discard(columns.storageKey);
      throw error;
    }
  }

  @HttpCode(204)
  @Delete('me/photo')
  async remove(@CurrentUser() user: AuthUser): Promise<void> {
    const photo = await this.prisma.profilePhoto.findUnique({ where: { userId: user.id }, select: { storageKey: true } });
    await this.prisma.profilePhoto.deleteMany({ where: { userId: user.id } });
    await this.storage.discard(photo?.storageKey);
  }

  /**
   * Serves a photo. Public so that image components can load it without an
   * Authorization header; the id is random per upload and only ever handed to
   * signed-in athletes who can see that player, so it works as a capability URL.
   * The bytes may live in R2 or Postgres; phones cache the answer for a year.
   */
  @Public()
  @Get('photos/:id')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async serve(@Param('id', new ParseUUIDPipe()) id: string): Promise<StreamableFile> {
    const photo = await this.prisma.profilePhoto.findUnique({ where: { id }, select: { data: true, storageKey: true, mimeType: true } });
    return this.file(photo);
  }

  /** Serves a guild photo. Public for the same reason as profile photos; guild photos are shown in the open directory. */
  @Public()
  @Get('guild-photos/:id')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async serveGuild(@Param('id', new ParseUUIDPipe()) id: string): Promise<StreamableFile> {
    const photo = await this.prisma.guildPhoto.findUnique({ where: { id }, select: { data: true, storageKey: true, mimeType: true } });
    return this.file(photo);
  }

  /** Serves a club photo. Public for the same reason as guild photos: a creator club's page is shown before joining. */
  @Public()
  @Get('organisation-photos/:id')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async serveOrganisation(@Param('id', new ParseUUIDPipe()) id: string): Promise<StreamableFile> {
    const photo = await this.prisma.organisationPhoto.findUnique({ where: { id }, select: { data: true, storageKey: true, mimeType: true } });
    return this.file(photo);
  }

  private async file(photo: { data: Uint8Array | null; storageKey: string | null; mimeType: string } | null): Promise<StreamableFile> {
    const bytes = photo ? await this.storage.load(photo) : null;
    if (!photo || !bytes) throw new NotFoundException('Photo not found.');
    return new StreamableFile(bytes, { type: photo.mimeType, length: bytes.length });
  }
}
