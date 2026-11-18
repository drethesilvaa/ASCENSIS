import { ConflictException, Controller, Delete, Get, Param, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import type { Env } from '../../config/env.js';
import { PrismaService } from '../../common/prisma.service.js';

const provider = z.enum(['strava', 'garmin']);

@Controller('integrations/external')
export class ExternalController {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<Env, true>) {}

  @Get(':provider')
  async status(@CurrentUser() user: AuthUser, @Param('provider') rawProvider: string) {
    const p = provider.safeParse(rawProvider);
    if (!p.success) throw new ConflictException('Unsupported external provider.');
    const connection = await this.prisma.externalConnection.findUnique({ where: { userId_provider: { userId: user.id, provider: p.data } }, select: { provider: true, status: true, scopes: true, lastSyncAt: true, lastError: true, createdAt: true, updatedAt: true } });
    return { provider: p.data, enabled: this.config.get('EXTERNAL_IMPORTS_ENABLED', { infer: true }), connection };
  }

  /** OAuth scaffolding. It is deliberately unavailable until credentials are configured. */
  @Get(':provider/connect')
  connect(@Param('provider') rawProvider: string) {
    const p = provider.safeParse(rawProvider);
    if (!p.success) throw new ConflictException('Unsupported external provider.');
    if (!this.config.get('EXTERNAL_IMPORTS_ENABLED', { infer: true })) throw new ServiceUnavailableException('External imports are not enabled yet.');
    const clientId = this.config.get(p.data === 'strava' ? 'STRAVA_CLIENT_ID' : 'GARMIN_CLIENT_ID', { infer: true });
    const redirect = this.config.get(p.data === 'strava' ? 'STRAVA_REDIRECT_URI' : 'GARMIN_REDIRECT_URI', { infer: true });
    if (!clientId || !redirect) throw new ServiceUnavailableException('This provider is not configured yet.');
    const state = 'oauth-state-created-by-provider-adapter';
    const url = p.data === 'strava'
      ? `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(clientId)}&response_type=code&redirect_uri=${encodeURIComponent(redirect)}&approval_prompt=auto&scope=read,activity:read_all&state=${state}`
      : `https://connect.garmin.com/oauthConfirm?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirect)}&state=${state}`;
    return { provider: p.data, authorizationUrl: url };
  }

  @Delete(':provider')
  async disconnect(@CurrentUser() user: AuthUser, @Param('provider') rawProvider: string) {
    const p = provider.safeParse(rawProvider);
    if (!p.success) throw new ConflictException('Unsupported external provider.');
    await this.prisma.externalConnection.deleteMany({ where: { userId: user.id, provider: p.data } });
    return { disconnected: true };
  }
}
