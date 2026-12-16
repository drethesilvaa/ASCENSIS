import { decodePolyline, friendVisibleRoute, ROUTE_ACTIVITY_TYPES, routeLengthM } from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { isBlockedBetween } from '../moderation/safety.js';
import { friendIds } from '../social/players.js';
import { attemptDistanceM, routeStats, SAVED_ROUTE_LIMIT } from './saved-routes.js';
import { EntitlementsService } from '../billing/entitlements.service.js';

const name = z.string().trim().min(1).max(60);
const createSchema = z.object({ activityId: z.uuid(), name: name.optional() });
const renameSchema = z.object({ name });

const attemptSelect = { id: true, startedAt: true, durationSec: true, metrics: true } as const;
const routeSelect = {
  id: true, name: true, typeKey: true, polyline: true, distanceM: true, elevationGainM: true, sourceActivityId: true, fromFriend: true, createdAt: true,
  attempts: { where: { deletedAt: null }, select: attemptSelect },
} as const;

type RouteRow = { id: string; name: string; typeKey: string; polyline: string; distanceM: number; elevationGainM: number | null; sourceActivityId: string | null; fromFriend: boolean; createdAt: Date; attempts: { id: string; startedAt: Date; durationSec: number; metrics: unknown }[] };

const view = (r: RouteRow) => {
  const { attempts, ...rest } = r;
  return { ...rest, createdAt: r.createdAt.toISOString(), ...routeStats(r.distanceM, attempts) };
};

/**
 * Routes the athlete keeps to run again (from their own sessions or a friend's
 * shared one). The phone sends them to the watch, which guides the athlete
 * along one; the sessions recorded that way are its attempts.
 */
@Controller('routes')
export class RoutesController {
  constructor(private readonly prisma: PrismaService, private readonly entitlements: EntitlementsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.savedRoute.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, select: routeSelect });
    return { items: rows.map(view) };
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.prisma.savedRoute.findFirst({ where: { id, userId: user.id }, select: routeSelect });
    if (!row) throw new NotFoundException('Route not found.');
    const recent = [...row.attempts].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).slice(0, 30);
    return {
      ...view(row),
      recent: recent.map((a) => ({ activityId: a.id, startedAt: a.startedAt.toISOString(), durationSec: a.durationSec, distanceM: attemptDistanceM(a.metrics) })),
    };
  }

  /** Save the route of a session: the athlete's own (whole route) or a friend's shared one (ends trimmed). */
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    const activity = await this.prisma.activity.findFirst({
      where: { id: body.activityId, deletedAt: null },
      select: { id: true, userId: true, typeKey: true, startedAt: true, metrics: true, route: { select: { polyline: true } } },
    });
    const missing = new NotFoundException('Session not found.');
    if (!activity?.route) throw missing;
    const own = activity.userId === user.id;
    let polyline: string | null = activity.route.polyline;
    if (!own) {
      // Exactly what the friend's feed shows: shared routes only, never past a block, ends trimmed.
      const [friends, blocked, owner] = await Promise.all([
        friendIds(this.prisma, user.id),
        isBlockedBetween(this.prisma, user.id, activity.userId),
        this.prisma.profile.findUnique({ where: { userId: activity.userId }, select: { publicRecentActivities: true, publicActivityRoutes: true, publicSessionDetails: true } }),
      ]);
      if (!friends.includes(activity.userId) || blocked || !owner?.publicRecentActivities || !owner.publicActivityRoutes || !owner.publicSessionDetails) throw missing;
      polyline = friendVisibleRoute(polyline);
    }
    const points = polyline ? decodePolyline(polyline) : null;
    if (!polyline || !points || points.length < 2 || !ROUTE_ACTIVITY_TYPES.includes(activity.typeKey)) throw new BadRequestException('This session has no route to save.');

    const existing = await this.prisma.savedRoute.findFirst({ where: { userId: user.id, sourceActivityId: activity.id }, select: routeSelect });
    if (existing) return view(existing);
    const elevation = (activity.metrics as { elevationGainM?: unknown } | null)?.elevationGainM;
    const row = await this.prisma.$transaction(async (tx) => {
      await this.entitlements.assertFreeLimitLocked(tx, user, 'savedRoutes', () => tx.savedRoute.count({ where: { userId: user.id } }));
      if ((await tx.savedRoute.count({ where: { userId: user.id } })) >= SAVED_ROUTE_LIMIT) throw new ConflictException(`You can keep up to ${SAVED_ROUTE_LIMIT} routes. Delete one to save another.`);
      return tx.savedRoute.create({
        data: {
          userId: user.id,
          name: body.name ?? 'Route',
          typeKey: activity.typeKey,
          polyline,
          distanceM: Math.round(routeLengthM(points)),
          elevationGainM: typeof elevation === 'number' && Number.isFinite(elevation) ? Math.round(elevation) : null,
          sourceActivityId: activity.id,
          fromFriend: !own,
        },
        select: routeSelect,
      });
    });
    // The session the route came from is its first attempt (own sessions only).
    if (own) await this.prisma.activity.updateMany({ where: { id: activity.id, savedRouteId: null }, data: { savedRouteId: row.id } });
    const fresh = await this.prisma.savedRoute.findUniqueOrThrow({ where: { id: row.id }, select: routeSelect });
    return view(fresh);
  }

  @Patch(':id')
  async rename(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(renameSchema)) body: z.infer<typeof renameSchema>) {
    const { count } = await this.prisma.savedRoute.updateMany({ where: { id, userId: user.id }, data: { name: body.name } });
    if (!count) throw new NotFoundException('Route not found.');
    return view(await this.prisma.savedRoute.findUniqueOrThrow({ where: { id }, select: routeSelect }));
  }

  /** Sessions that followed it stay; they just stop pointing at it. */
  @Delete(':id')
  @HttpCode(200)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { count } = await this.prisma.savedRoute.deleteMany({ where: { id, userId: user.id } });
    if (!count) throw new NotFoundException('Route not found.');
    return { deleted: true };
  }
}
