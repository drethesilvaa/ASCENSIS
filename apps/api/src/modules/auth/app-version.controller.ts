import { timingSafeEqual } from 'node:crypto';
import { Body, Controller, Get, Header, Headers, HttpCode, NotFoundException, Post, Query, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { Public } from '../../common/auth.js';
import { AppLinks } from '../../common/app-links.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Env } from '../../config/env.js';

type Platform = 'ios' | 'android';

export interface AppVersionInfo {
  platform: Platform;
  /** Newest version live in the store, or null when no prompt is set. */
  latest: string | null;
  /** Builds older than this are blocked until updated; null means none are. */
  minimumSupported: string | null;
  /** Newest uploaded build that testers can install now (TestFlight, Play closed testing), or null. */
  latestBuild: { version: string; buildNumber: number } | null;
  /** Where the update button goes; null when it is not known yet. */
  storeUrl: string | null;
}

const releaseSchema = z.object({
  platform: z.enum(['ios', 'android']),
  version: z.string().regex(/^\d+(\.\d+){0,2}$/),
  buildNumber: z.coerce.number().int().min(1),
  easBuildId: z.string().min(1).max(100).optional(),
  /** Minutes before the app may offer it. Defaults: iOS 30 (Apple processing), Android 0. */
  delayMinutes: z.number().int().min(0).max(24 * 60).optional(),
});

/**
 * Tells the app whether a newer build exists. Only native changes need a store update;
 * JavaScript changes reach people over the air.
 */
@Controller('app')
export class AppVersionController {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly links: AppLinks,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Get('version')
  @Header('Cache-Control', 'public, max-age=300')
  async version(@Query('platform') platform?: string): Promise<AppVersionInfo> {
    const p: Platform = platform === 'android' ? 'android' : 'ios';
    const build = await this.prisma.appRelease.findFirst({
      where: { platform: p, availableAt: { lte: new Date() } },
      orderBy: { buildNumber: 'desc' },
      select: { version: true, buildNumber: true },
    });
    if (p === 'android') {
      return {
        platform: p,
        latest: this.config.get('APP_LATEST_VERSION_ANDROID', { infer: true }) ?? null,
        minimumSupported: this.config.get('APP_MIN_VERSION_ANDROID', { infer: true }) ?? null,
        latestBuild: build,
        storeUrl: this.config.get('APP_ANDROID_UPDATE_URL', { infer: true }) ?? this.links.playStoreUrl(),
      };
    }
    return {
      platform: p,
      latest: this.config.get('APP_LATEST_VERSION_IOS', { infer: true }) ?? null,
      minimumSupported: this.config.get('APP_MIN_VERSION_IOS', { infer: true }) ?? null,
      latestBuild: build,
      storeUrl: this.config.get('APP_IOS_UPDATE_URL', { infer: true }) ?? this.links.appStoreUrl(),
    };
  }

  /** Called by tools/release-mobile.mjs after a build was uploaded to its store. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(201)
  @Post('releases')
  async record(@Headers('authorization') authorization: string | undefined, @Body(new ZodPipe(releaseSchema)) body: z.infer<typeof releaseSchema>) {
    const token = this.config.get('RELEASE_TOKEN', { infer: true });
    if (!token) throw new NotFoundException();
    const given = Buffer.from(authorization?.replace(/^Bearer /, '') ?? '');
    const expected = Buffer.from(token);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new UnauthorizedException();

    const delay = body.delayMinutes ?? (body.platform === 'ios' ? 30 : 0);
    const data = { platform: body.platform, version: body.version, buildNumber: body.buildNumber, availableAt: new Date(Date.now() + delay * 60_000) };
    const release = body.easBuildId
      ? await this.prisma.appRelease.upsert({ where: { easBuildId: body.easBuildId }, create: { ...data, easBuildId: body.easBuildId }, update: {} })
      : await this.prisma.appRelease.create({ data });
    return { id: release.id, platform: release.platform, version: release.version, buildNumber: release.buildNumber, availableAt: release.availableAt.toISOString() };
  }
}
