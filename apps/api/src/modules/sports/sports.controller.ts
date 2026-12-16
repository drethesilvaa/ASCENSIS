import {
  CONDITIONING_TYPES, hybridSummary, LIFTING_TYPES, localDateFor, publicHybrid, publicRunning, publicStrength, runningSummary, strengthSummary,
  type HybridRace, type LiftSessionItem, type RunItem,
} from '@ascensis/engine';
import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { isBlockedBetween } from '../moderation/safety.js';
import { friendIds } from '../social/players.js';

type Hub = 'strength' | 'running' | 'hybrid';
const HUBS: readonly Hub[] = ['strength', 'running', 'hybrid'];

const asHub = (sport: string): Hub => {
  if (!(HUBS as readonly string[]).includes(sport)) throw new NotFoundException('Unknown sport.');
  return sport as Hub;
};

/**
 * Sport hubs (engine sports/hubs.ts): "Your lifts", "Your running" and the
 * hybrid view, for the athlete and, in their public shape, for friends.
 * BJJ has its own controller (bjj.controller.ts). Bodyweight, and anything
 * that reveals it, never leaves the athlete's own summary.
 */
@Controller('sports')
export class SportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':sport/summary')
  async summary(@CurrentUser() user: AuthUser, @Param('sport') sport: string) {
    return (await this.build(asHub(sport), user.id)).summary;
  }

  /** A friend's hub, public shape. Open to accepted friends unless they keep their training summary private. */
  @Get(':sport/players/:userId')
  async player(@CurrentUser() user: AuthUser, @Param('sport') sport: string, @Param('userId', ParseUUIDPipe) userId: string) {
    const hub = asHub(sport);
    if (userId !== user.id) {
      if (!(await friendIds(this.prisma, user.id)).includes(userId) || (await isBlockedBetween(this.prisma, user.id, userId))) {
        throw new NotFoundException('Athlete not found.');
      }
      const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { publicActivitySummary: true } });
      if (profile && !profile.publicActivitySummary) return { shared: false, game: null };
    }
    const built = await this.build(hub, userId);
    if (built.sport === 'strength') return { shared: true, game: built.summary.sessions > 0 ? publicStrength(built.summary) : null };
    if (built.sport === 'running') return { shared: true, game: built.summary.runs > 0 ? publicRunning(built.summary) : null };
    const h = built.summary;
    const active = h.weeks.some((w) => w.runs + w.liftSessions + w.conditioning > 0) || h.races.length > 0;
    return { shared: true, game: active ? publicHybrid(h) : null };
  }

  private async build(hub: Hub, userId: string) {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { utcOffsetMinutes: true, bodyweightKg: true } });
    const today = localDateFor(new Date(), profile?.utcOffsetMinutes ?? 0);
    const bodyweightKg = profile?.bodyweightKg ?? null;
    if (hub === 'strength') return { sport: 'strength' as const, summary: strengthSummary(await this.lifts(userId), bodyweightKg, today) };
    if (hub === 'running') return { sport: 'running' as const, summary: runningSummary(await this.runs(userId), today) };

    const [lifts, runs, conditioning, attributes, races] = await Promise.all([
      this.lifts(userId),
      this.runs(userId),
      this.prisma.activity.findMany({ where: { userId, typeKey: { in: [...CONDITIONING_TYPES] }, deletedAt: null, status: 'accepted' }, select: { localDate: true } }),
      this.prisma.attributeState.findMany({ where: { userId, attributeKey: { in: ['strength', 'endurance'] } }, select: { attributeKey: true, current: true } }),
      this.prisma.milestone.findMany({ where: { userId, disciplineKey: { in: ['hybrid', 'running'] }, kind: { in: ['competition', 'event'] }, deletedAt: null }, orderBy: { achievedAt: 'desc' }, take: 10, select: { label: true, data: true, achievedAt: true } }),
    ]);
    const score = (key: string) => {
      const v = attributes.find((a) => a.attributeKey === key)?.current;
      return v === null || v === undefined ? null : Math.round(v);
    };
    const raceList: HybridRace[] = races.map((m) => {
      const d = (m.data ?? {}) as { event?: unknown; result?: unknown };
      return { label: m.label, event: typeof d.event === 'string' ? d.event : null, result: typeof d.result === 'string' ? d.result : typeof d.result === 'number' ? String(d.result) : null, on: m.achievedAt.toISOString().slice(0, 10) };
    });
    return {
      sport: 'hybrid' as const,
      summary: hybridSummary({ lifts, runs, conditioning, strengthScore: score('strength'), enduranceScore: score('endurance'), bodyweightKg, races: raceList, today }),
    };
  }

  /** Lifting sessions, and any other session that logged sets (a WOD with a barbell counts towards your bests). */
  private async lifts(userId: string): Promise<LiftSessionItem[]> {
    const rows = await this.prisma.activity.findMany({
      where: { userId, deletedAt: null, status: 'accepted', OR: [{ typeKey: { in: [...LIFTING_TYPES] } }, { sets: { some: {} } }] },
      orderBy: { startedAt: 'asc' },
      select: { id: true, startedAt: true, localDate: true, durationSec: true, typeKey: true, assisted: true, sets: { where: { fromWod: false }, orderBy: { position: 'asc' }, select: { exerciseKey: true, reps: true, weightKg: true, isWarmup: true } } },
    });
    return rows.map((r) => ({ ...r, startedAt: r.startedAt.toISOString() }));
  }

  private async runs(userId: string): Promise<RunItem[]> {
    const rows = await this.prisma.activity.findMany({
      where: { userId, typeKey: 'running', deletedAt: null, status: 'accepted' },
      orderBy: { startedAt: 'asc' },
      select: { id: true, startedAt: true, localDate: true, durationSec: true, metrics: true },
    });
    return rows.map((r) => {
      const metrics = (r.metrics as { distanceKm?: unknown; avgHeartRate?: unknown; elevationGainM?: unknown } | null) ?? {};
      const km = metrics.distanceKm;
      return {
        id: r.id,
        startedAt: r.startedAt.toISOString(),
        localDate: r.localDate,
        durationSec: r.durationSec,
        distanceKm: typeof km === 'number' && km > 0 ? km : null,
        avgHeartRate: typeof metrics.avgHeartRate === 'number' ? metrics.avgHeartRate : null,
        elevationGainM: typeof metrics.elevationGainM === 'number' ? metrics.elevationGainM : null,
      };
    });
  }
}
