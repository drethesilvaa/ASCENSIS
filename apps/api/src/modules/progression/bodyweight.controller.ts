import { localDateFor, PROFILE_LIMITS } from '@ascensis/engine';
import { Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Post, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { Clock } from '../../common/dates.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { rescoreFrom } from './bodyweight.js';
import { ProgressionService } from './progression.service.js';
import { EntitlementsService } from '../billing/entitlements.service.js';

const entrySchema = z.object({
  kg: z.number().min(PROFILE_LIMITS.bodyweightKg.min).max(PROFILE_LIMITS.bodyweightKg.max),
  measuredAt: z.iso.datetime({ offset: true }).optional(),
});

/**
 * Bodyweight history (A8). The newest entry is also the profile's current
 * bodyweight. Adding or removing an entry re-scores the bodyweight-relative
 * results it covers and recalculates progression.
 */
@Controller('progression/bodyweight')
export class BodyweightController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly progression: ProgressionService,
    private readonly clock: Clock,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const window = await this.entitlements.historyWindow(user);
    const [entries, profile] = await Promise.all([
      this.prisma.bodyweightEntry.findMany({ where: { userId: user.id, ...(window ? { measuredAt: { gte: window.since } } : {}) }, orderBy: { measuredAt: 'desc' }, take: 200 }),
      this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { bodyweightKg: true, hideBodyweightViews: true } }),
    ]);
    return { current: profile.bodyweightKg, hidden: profile.hideBodyweightViews, entries, historyFloor: window?.floor ?? null };
  }

  @Post()
  async add(@CurrentUser() user: AuthUser, @Body(new ZodPipe(entrySchema)) body: z.infer<typeof entrySchema>) {
    const now = this.clock.now();
    const measuredAt = body.measuredAt ? new Date(body.measuredAt) : now;
    if (measuredAt.getTime() > now.getTime() + 10 * 60_000) throw new UnprocessableEntityException('A bodyweight cannot be dated in the future.');
    const { value, outcome } = await this.progression.mutate(user.id, async (tx) => {
      const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id } });
      // First entry: the profile's bodyweight becomes the history's current point, so a backdated
      // entry describes the past without replacing today's weight.
      if (profile.bodyweightKg !== null && (await tx.bodyweightEntry.count({ where: { userId: user.id } })) === 0) {
        const seededAt = new Date(now.getTime() - 1000);
        await tx.bodyweightEntry.create({ data: { userId: user.id, kg: profile.bodyweightKg, measuredAt: seededAt, localDate: localDateFor(seededAt, profile.utcOffsetMinutes), source: 'profile' } });
      }
      const entry = await tx.bodyweightEntry.create({ data: { userId: user.id, kg: body.kg, measuredAt, localDate: localDateFor(measuredAt, profile.utcOffsetMinutes) } });
      await this.syncCurrent(tx, user.id);
      const rescored = await rescoreFrom(tx, user.id, measuredAt);
      return { value: { entry, rescored }, trigger: { type: 'bodyweight_logged', ref: entry.id } };
    });
    return { ...value, power: outcome.power };
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { value, outcome } = await this.progression.mutate(user.id, async (tx) => {
      const entry = await tx.bodyweightEntry.findFirst({ where: { id, userId: user.id } });
      if (!entry) throw new NotFoundException('Entry not found.');
      await tx.bodyweightEntry.delete({ where: { id } });
      await this.syncCurrent(tx, user.id);
      const rescored = await rescoreFrom(tx, user.id, entry.measuredAt);
      return { value: { rescored }, trigger: { type: 'bodyweight_removed', ref: id } };
    });
    return { ...value, power: outcome.power };
  }

  /** The newest entry is the current bodyweight. */
  private async syncCurrent(tx: Tx, userId: string) {
    const latest = await tx.bodyweightEntry.findFirst({ where: { userId }, orderBy: { measuredAt: 'desc' }, select: { kg: true } });
    if (latest) await tx.profile.update({ where: { userId }, data: { bodyweightKg: latest.kg } });
  }
}
