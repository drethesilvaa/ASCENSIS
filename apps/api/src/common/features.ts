import { type CanActivate, type ExecutionContext, Injectable, Logger, ServiceUnavailableException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { AuthUser } from './auth.js';
import { PrismaService } from './prisma.service.js';

/**
 * Server-side kill switches. Each one turns off an area of the API without a
 * new app build: the routes answer 503 with a message, which every released
 * version of the app already shows as an error (and the offline outbox keeps
 * the item and retries later).
 *
 * - `maintenance`  every signed-in route except sign-in/refresh (so nobody is signed out)
 * - `read_only`    every write (POST/PUT/PATCH/DELETE) except sign-in/refresh
 * - the rest       the routes tagged with `@Feature(key)`
 *
 * Public routes (health, legal pages, email links) and staff accounts are never
 * blocked, so staff can still check the app and turn the switch back on.
 */
export const FEATURE_KEYS = [
  'maintenance',
  'read_only',
  'registration',
  'quest_claims',
  'leaderboards',
  'guilds',
  'rivalries',
  'challenges',
  'games',
  'imports',
  'health_sync',
  'coach',
  'organisations',
  'photo_uploads',
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const FEATURE_DEFAULT_MESSAGE: Record<FeatureKey, string> = {
  maintenance: 'Ascensis is down for a short maintenance. Your progress is safe. Try again in a few minutes.',
  read_only: 'Ascensis is in read-only mode for a few minutes. Nothing you log is lost: try again shortly.',
  registration: 'New accounts are paused for a moment. Try again later.',
  quest_claims: 'Quest rewards are paused for a moment. Your completed quests stay ready to claim.',
  leaderboards: 'Leaderboards are paused for a moment. Try again later.',
  guilds: 'Guilds are paused for a moment. Try again later.',
  rivalries: 'Rivalries are paused for a moment. Try again later.',
  challenges: 'Challenges are paused for a moment. Try again later.',
  games: 'Games are paused for a moment. Try again later.',
  imports: 'Imports are paused for a moment. Try again later.',
  health_sync: 'Health sync is paused for a moment. Nothing is lost: it catches up once it is back.',
  coach: 'Coaching is paused for a moment. Try again later.',
  organisations: 'Clubs are paused for a moment. Try again later.',
  photo_uploads: 'Photo uploads are paused for a moment. Try again later.',
};

/** Error `code` the API returns while a switch is off. */
export const FEATURE_DISABLED = 'FEATURE_DISABLED';
/** Response header naming the switch that refused the request. */
export const FEATURE_DISABLED_HEADER = 'x-feature-disabled';

const FEATURE_META = 'ascensis:feature';
const PUBLIC_META = 'ascensis:public';
const CACHE_MS = 15_000;

/** Tag a controller or a route with the switch that can turn it off. */
export const Feature = (key: FeatureKey) => SetMetadata(FEATURE_META, key);

export interface SwitchState {
  enabled: boolean;
  message: string | null;
}

@Injectable()
export class FeatureSwitches {
  private readonly logger = new Logger(FeatureSwitches.name);
  private cache: { at: number; off: Map<string, SwitchState> } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Switches that are off. Cached briefly; on a database error the last known state is used (fail open). */
  async off(): Promise<Map<string, SwitchState>> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.off;
    try {
      const rows = await this.prisma.featureSwitch.findMany({ where: { enabled: false }, select: { key: true, enabled: true, message: true } });
      this.cache = { at: Date.now(), off: new Map(rows.map((r) => [r.key, { enabled: r.enabled, message: r.message }])) };
    } catch (error) {
      this.logger.error(`Could not read feature switches, keeping the last known state: ${(error as Error).message}`);
      this.cache = { at: Date.now(), off: this.cache?.off ?? new Map() };
    }
    return this.cache.off;
  }

  invalidate(): void {
    this.cache = null;
  }
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Global guard; runs after the auth guard so it knows who is asking. */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly switches: FeatureSwitches) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    // A route can sit under two switches (a guild photo: `guilds` on the class, `photo_uploads` on the route).
    const tags = targets.map((t) => this.reflector.get<FeatureKey | undefined>(FEATURE_META, t)).filter((k): k is FeatureKey => Boolean(k));
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_META, targets) && tags.length === 0) return true;
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (request.user?.role === 'ADMIN') return true;

    const off = await this.switches.off();
    if (off.size === 0) return true;
    // Sign-in, refresh and sign-out keep working, or a pause would sign everyone out.
    const isAuth = request.path.startsWith('/api/v1/auth/');
    const tagged = tags.find((k) => off.has(k));

    const blocked: FeatureKey | undefined =
      tagged ? tagged
      : !isAuth && off.has('maintenance') ? 'maintenance'
      : !isAuth && off.has('read_only') && WRITE_METHODS.has(request.method) ? 'read_only'
      : undefined;
    if (!blocked) return true;
    // Marks the answer as deliberate, so it is not logged or reported as a server failure.
    context.switchToHttp().getResponse<Response>().setHeader(FEATURE_DISABLED_HEADER, blocked);
    throw new ServiceUnavailableException({ message: off.get(blocked)?.message || FEATURE_DEFAULT_MESSAGE[blocked], code: FEATURE_DISABLED, feature: blocked });
  }
}
