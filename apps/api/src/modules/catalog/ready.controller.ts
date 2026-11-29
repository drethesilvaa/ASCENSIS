import { Controller, Get, HttpCode, Logger, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ENGINE_VERSION } from '@ascensis/engine';
import { Public } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';

const DB_TIMEOUT_MS = 3_000;
/** The scheduler ticks every 15 minutes; two missed ticks is worth an alert. */
const SCHEDULER_STALE_MS = 35 * 60_000;

const withTimeout = <T>(work: Promise<T>, ms: number): Promise<T> =>
  Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms).unref())]);

/**
 * Deep readiness check for uptime monitors. `/health` only says the process is up
 * (Coolify uses it to decide whether to keep the container); `/ready` also proves
 * the database answers and says whether the background scheduler is ticking.
 *
 * 503 only when the database is unreachable: a late scheduler is reported, not
 * fatal, so a monitor can alert on `scheduler.ok` separately.
 * The answer holds no personal data and no configuration values.
 */
@Controller()
export class ReadyController {
  private readonly logger = new Logger(ReadyController.name);
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('ready')
  @HttpCode(200)
  async ready(@Res({ passthrough: true }) res: Response) {
    const started = Date.now();
    let database: { ok: boolean; ms?: number; error?: string };
    let scheduler: { ok: boolean; lastTickAt: string | null } = { ok: false, lastTickAt: null };
    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, DB_TIMEOUT_MS);
      database = { ok: true, ms: Date.now() - started };
      const lease = await withTimeout(this.prisma.schedulerLease.findUnique({ where: { id: 1 }, select: { updatedAt: true } }), DB_TIMEOUT_MS);
      const at = lease?.updatedAt ?? null;
      scheduler = { ok: at !== null && Date.now() - at.getTime() < SCHEDULER_STALE_MS, lastTickAt: at?.toISOString() ?? null };
    } catch (error) {
      // The driver's message can name the database host: log it, answer with a fixed word.
      this.logger.error(`Readiness check failed: ${(error as Error).message}`);
      database = { ok: false, error: /timed out/.test((error as Error).message) ? 'timeout' : 'unreachable' };
    }
    const ok = database.ok;
    if (!ok) res.status(503);
    return { status: ok ? 'ok' : 'unavailable', engineVersion: ENGINE_VERSION, uptimeSec: Math.round(process.uptime()), database, scheduler };
  }
}
