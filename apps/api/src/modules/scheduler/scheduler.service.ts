import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../common/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { RemindersService } from '../reminders/reminders.service.js';
import { GuildSeasonService } from '../social/guild-season.service.js';
import { StaffService } from '../staff/staff.service.js';
import { ClubNudgesService } from '../orgs/club-nudges.service.js';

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

  constructor(private readonly prisma: PrismaService, private readonly progression: ProgressionService, private readonly reminders: RemindersService, private readonly guilds: GuildSeasonService, private readonly notifications: NotificationsService, private readonly staff: StaffService, private readonly clubs: ClubNudgesService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { void this.runOnce('interval'); }, INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void { if (this.timer) clearInterval(this.timer); }

  async runOnce(trigger: 'interval' | 'manual'): Promise<{ trigger: string; athletes: number; refreshed: number; failed: number; reminders?: number; rivalries?: number; guildWeeks?: number; duels?: number; heldPushes?: number; deadTokens?: number; staffWoken?: number; staffFlagged?: number; challengeNudges?: number }> {
    if (this.running) return { trigger, athletes: 0, refreshed: 0, failed: 0 };
    const owner = randomUUID();
    const now = new Date();
    await this.prisma.schedulerLease.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
    const claimed = await this.prisma.schedulerLease.updateMany({ where: { id: 1, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] }, data: { owner, lockedUntil: new Date(now.getTime() + 10 * 60_000) } });
    if (claimed.count === 0) return { trigger, athletes: 0, refreshed: 0, failed: 0 };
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
      // Guild weeks and duels settle before reminders, so Monday's recap can mention them.
      const season = await this.guilds.runOnce(now).catch((error: Error) => { this.logger.error(`Guild season failed: ${error.message}`); return {}; });
      // Reminders read the state the refresh just wrote (new quests, expiry, settled rivalries).
      const sent = await this.reminders.runOnce().catch((error: Error) => { this.logger.error(`Reminders failed: ${error.message}`); return {}; });
      // Organisation challenges ending soon: participants hear where they stand.
      const nudges = await this.clubs.runOnce(now).catch((error: Error) => { this.logger.error(`Challenge reminders failed: ${error.message}`); return {}; });
      // Pushes held overnight go out once the athlete's morning comes; then clear tokens Expo reports as gone.
      const heldPushes = await this.notifications.sendDue(now).catch((error: Error) => { this.logger.error(`Held pushes failed: ${error.message}`); return 0; });
      const deadTokens = await this.notifications.checkReceipts(now);
      // Staff: snoozed items whose time is up come back, and new flags are announced as one count.
      const staff = await this.staff.runOnce(now).catch((error: Error) => { this.logger.error(`Staff inbox failed: ${error.message}`); return {}; });
      return { trigger, athletes: ids.size, refreshed, failed, ...sent, ...season, ...nudges, heldPushes, deadTokens, ...staff };
    } finally {
      this.running = false;
      await this.prisma.schedulerLease.updateMany({ where: { id: 1, owner }, data: { owner: null, lockedUntil: null } });
    }
  }
}
