import { Throttle } from '@nestjs/throttler';
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { DEFAULT_PREFERENCES, NOTIFICATION_CATEGORIES } from './notifications.service.js';

const listQuery = z.object({ unread: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) });
const prefsSchema = z.object({
  preferences: z.array(z.object({ category: z.enum(NOTIFICATION_CATEGORIES), inApp: z.boolean(), push: z.boolean() })).min(1).max(NOTIFICATION_CATEGORIES.length),
});
const tokenSchema = z.object({ token: z.string().min(10).max(255), platform: z.enum(['ios', 'android']) });

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId: user.id, ...(query.unread === 'true' ? { readAt: null } : {}) },
        orderBy: { createdAt: 'desc' },
        take: query.limit,
      }),
      this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);
    return { items, unread };
  }

  @HttpCode(204)
  @Post('read-all')
  async readAll(@CurrentUser() user: AuthUser): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  }

  @HttpCode(204)
  @Post(':id/read')
  async read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    // updateMany scoped by userId: another user's notification id simply matches nothing.
    await this.prisma.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  }

  @Get('preferences')
  async preferences(@CurrentUser() user: AuthUser) {
    const stored = await this.prisma.notificationPreference.findMany({ where: { userId: user.id } });
    return {
      // Staff notifications exist only for admins.
      preferences: NOTIFICATION_CATEGORIES.filter((category) => category !== 'staff' || user.role === 'ADMIN').map((category) => {
        const s = stored.find((p) => p.category === category);
        return { category, inApp: s?.inApp ?? DEFAULT_PREFERENCES[category].inApp, push: s?.push ?? DEFAULT_PREFERENCES[category].push };
      }),
    };
  }

  @Put('preferences')
  async updatePreferences(@CurrentUser() user: AuthUser, @Body(new ZodPipe(prefsSchema)) body: z.infer<typeof prefsSchema>) {
    await this.prisma.$transaction(
      body.preferences.map((p) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_category: { userId: user.id, category: p.category } },
          create: { userId: user.id, ...p },
          update: { inApp: p.inApp, push: p.push },
        }),
      ),
    );
    return this.preferences(user);
  }

  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('push-token')
  async registerToken(@CurrentUser() user: AuthUser, @Body(new ZodPipe(tokenSchema)) body: z.infer<typeof tokenSchema>): Promise<void> {
    // A device token belongs to whoever is signed in on that device now.
    await this.prisma.pushToken.upsert({
      where: { token: body.token },
      create: { userId: user.id, token: body.token, platform: body.platform },
      update: { userId: user.id, platform: body.platform, lastSeenAt: new Date() },
    });
  }

  @HttpCode(204)
  @Delete('push-token')
  async removeToken(@CurrentUser() user: AuthUser, @Body(new ZodPipe(z.object({ token: z.string().min(10).max(255) }))) body: { token: string }): Promise<void> {
    await this.prisma.pushToken.deleteMany({ where: { token: body.token, userId: user.id } });
  }
}
