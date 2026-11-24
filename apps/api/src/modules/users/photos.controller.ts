import { Body, Controller, Delete, Get, Header, HttpCode, NotFoundException, Param, ParseUUIDPipe, Put, StreamableFile } from '@nestjs/common';
import type { z } from 'zod';
import { type AuthUser, CurrentUser, Public } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { decodePhoto, photoPath, photoUploadSchema } from './photo.js';

@Controller()
export class PhotosController {
  constructor(private readonly prisma: PrismaService) {}

  /** Set or replace the profile photo. The old URL stops working immediately. */
  @Put('me/photo')
  async upload(@CurrentUser() user: AuthUser, @Body(new ZodPipe(photoUploadSchema)) body: z.infer<typeof photoUploadSchema>) {
    const { bytes, width, height } = decodePhoto(body.data);
    const photo = await this.prisma.$transaction(async (tx) => {
      await tx.profilePhoto.deleteMany({ where: { userId: user.id } });
      return tx.profilePhoto.create({ data: { userId: user.id, data: new Uint8Array(bytes), mimeType: 'image/jpeg', byteSize: bytes.length }, select: { id: true } });
    });
    return { photoUrl: photoPath(photo.id), width, height };
  }

  @HttpCode(204)
  @Delete('me/photo')
  async remove(@CurrentUser() user: AuthUser): Promise<void> {
    await this.prisma.profilePhoto.deleteMany({ where: { userId: user.id } });
  }

  /**
   * Serves a photo. Public so that image components can load it without an
   * Authorization header; the id is random per upload and only ever handed to
   * signed-in athletes who can see that player, so it works as a capability URL.
   */
  @Public()
  @Get('photos/:id')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async serve(@Param('id', new ParseUUIDPipe()) id: string): Promise<StreamableFile> {
    const photo = await this.prisma.profilePhoto.findUnique({ where: { id }, select: { data: true, mimeType: true } });
    if (!photo) throw new NotFoundException('Photo not found.');
    return new StreamableFile(Buffer.from(photo.data), { type: photo.mimeType, length: photo.data.length });
  }

  /** Serves a guild photo. Public for the same reason as profile photos; guild photos are shown in the open directory. */
  @Public()
  @Get('guild-photos/:id')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  async serveGuild(@Param('id', new ParseUUIDPipe()) id: string): Promise<StreamableFile> {
    const photo = await this.prisma.guildPhoto.findUnique({ where: { id }, select: { data: true, mimeType: true } });
    if (!photo) throw new NotFoundException('Photo not found.');
    return new StreamableFile(Buffer.from(photo.data), { type: photo.mimeType, length: photo.data.length });
  }
}
