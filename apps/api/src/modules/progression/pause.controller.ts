import { isPaused, PAUSE_REASONS } from '@ascensis/engine';
import { Body, ConflictException, Controller, Delete, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { Clock } from '../../common/dates.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { PAUSE_ENDED } from './pause.js';
import { ProgressionService } from './progression.service.js';

const startSchema = z
  .object({
    reason: z.enum(PAUSE_REASONS),
    /** Optional end date; without one the pause runs until the athlete ends it. */
    until: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

/**
 * Pause / modified mode (A10). While paused, evidence confidence does not age,
 * reassessment prompts stop and only gentle quests are offered. The reason is
 * private and never shown to anyone else.
 */
@Controller('progression/pause')
export class PauseController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly clock: Clock,
  ) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { pausedAt: true, pauseReason: true, pauseUntil: true } });
    return { ...u, paused: isPaused(u, this.clock.now()) };
  }

  @Post()
  async start(@CurrentUser() user: AuthUser, @Body(new ZodPipe(startSchema)) body: z.infer<typeof startSchema>) {
    const now = this.clock.now();
    const until = body.until ? new Date(body.until) : null;
    if (until && until.getTime() <= now.getTime()) throw new ConflictException('The end of a pause must be in the future.');
    await this.progression.mutate(user.id, async (tx) => {
      const u = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { pausedAt: true, pauseReason: true, pauseUntil: true } });
      if (isPaused(u, now)) {
        // Already paused: change the reason or end date, keep the start.
        await tx.user.update({ where: { id: user.id }, data: { pauseReason: body.reason, pauseUntil: until } });
      } else {
        await closeExpired(tx, user.id, u);
        await tx.user.update({ where: { id: user.id }, data: { pausedAt: now, pauseReason: body.reason, pauseUntil: until } });
      }
      return { value: null, trigger: { type: 'pause_started' } };
    });
    return this.get(user);
  }

  @Delete()
  async end(@CurrentUser() user: AuthUser) {
    const now = this.clock.now();
    await this.progression.mutate(user.id, async (tx) => {
      const u = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { pausedAt: true, pauseReason: true, pauseUntil: true } });
      if (!u.pausedAt) throw new ConflictException('You are not paused.');
      await closeExpired(tx, user.id, u, now);
      return { value: null, trigger: { type: 'pause_ended' } };
    });
    return this.get(user);
  }
}

/** Move the stored pause into the event log (as of `endedAt`, or its own end date) and clear it. */
async function closeExpired(
  tx: Tx,
  userId: string,
  u: { pausedAt: Date | null; pauseReason: string | null; pauseUntil: Date | null },
  endedAt?: Date,
) {
  if (!u.pausedAt) return;
  const to = endedAt && (!u.pauseUntil || endedAt < u.pauseUntil) ? endedAt : (u.pauseUntil ?? endedAt);
  if (!to) return;
  await tx.progressionEvent.create({ data: { userId, type: PAUSE_ENDED, seenAt: new Date(), payload: { from: u.pausedAt.toISOString(), to: to.toISOString(), reason: u.pauseReason } } });
  await tx.user.update({ where: { id: userId }, data: { pausedAt: null, pauseReason: null, pauseUntil: null } });
}
