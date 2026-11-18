import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { ProgressionService } from '../progression/progression.service.js';

const INTERVAL_MS = 15 * 60 * 1000;

/**
 * Runs the same authoritative refresh used when an athlete opens the app.
 * `ensureFresh` is idempotent; the due-rivalry query makes sure a rivalry can
 * settle even when the athlete's cached calculation is already from today.
 */
@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly progression: ProgressionService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { void this.runOnce('interval'); }, INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void { if (this.timer) clearInterval(this.timer); }

  async runOnce(trigger: 'interval' | 'manual'): Promise<{ trigger: string; athletes: number; refreshed: number; failed: number }> {
    if (this.running) return { trigger, athletes: 0, refreshed: 0, failed: 0 };
    this.running = true;
    try {
      const cutoff = new Date(Date.now() - 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const [characters, due] = await Promise.all([
        this.prisma.character.findMany({ select: { userId: true } }),
        this.prisma.rivalry.findMany({ where: { status: 'active', endsOn: { lt: cutoff } }, select: { challengerId: true, opponentId: true } }),
      ]);
      const ids = new Set(characters.map((row) => row.userId));
      for (const row of due) { ids.add(row.challengerId); ids.add(row.opponentId); }
      let refreshed = 0;
      let failed = 0;
      for (const userId of ids) {
        try { await this.progression.ensureFresh(userId); refreshed++; }
        catch (error) { failed++; this.logger.error(`Scheduled refresh failed for ${userId}: ${(error as Error).message}`); }
      }
      if (failed > 0) this.logger.warn(`Scheduler ${trigger}: ${failed}/${ids.size} athlete refreshes failed.`);
      return { trigger, athletes: ids.size, refreshed, failed };
    } finally { this.running = false; }
  }
}
