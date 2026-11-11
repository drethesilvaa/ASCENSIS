import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, NotFoundException, Param, ParseUUIDPipe, Put, StreamableFile } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Public } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { cleanJpeg, MAX_PHOTO_BYTES, photoPath } from './photo.js';

const uploadSchema = z.object({
  mimeType: z.literal('image/jpeg', { error: 'Send the photo as a JPEG.' }),
  /** Base64 of the JPEG bytes, without a `data:` prefix. */
  data: z.string().min(1).max(Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 4),
});

@Controller()
export class PhotosController {
  constructor(private readonly prisma: PrismaService) {}

  /** Set or replace the profile photo. The old URL stops working immediately. */
  @Put('me/photo')
  async upload(@CurrentUser() user: AuthUser, @Body(new ZodPipe(uploadSchema)) body: z.infer<typeof uploadSchema>) {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body.data)) throw new BadRequestException('The photo data is not valid base64.');
    const raw = Buffer.from(body.data, 'base64');
    if (raw.length > MAX_PHOTO_BYTES) throw new BadRequestException('That photo is too large. Choose a smaller one.');
    const { bytes, width, height } = cleanJpeg(raw);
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
}
