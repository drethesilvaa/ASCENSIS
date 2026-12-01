import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../common/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ENGINE_VERSION } from '@ascensis/engine';
import { isStale, ProgressionService } from '../progression/progression.service.js';
import { RemindersService } from '../reminders/reminders.service.js';
import { GuildSeasonService } from '../social/guild-season.service.js';
import { StaffService } from '../staff/staff.service.js';
import { ClubNudgesService } from '../orgs/club-nudges.service.js';
import { RetentionService } from './retention.service.js';
import { DetectedActivitiesService } from '../integrations/detected-activities.service.js';
import { syncTimezoneOffsets } from './timezones.js';

const INTERVAL_MS = 15 * 60 * 1000;
const DAY_MS = 86_400_000;
/** Opened the app within this many days: refreshed every local day. */
const ACTIVE_DAYS = 14;
/** Everyone else is refreshed this often, so leaderboards and freshness do not drift far. */
const INACTIVE_REFRESH_DAYS = 7;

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

  constructor(private readonly prisma: PrismaService, private readonly progression: ProgressionService, private readonly reminders: RemindersService, private readonly guilds: GuildSeasonService, private readonly notifications: NotificationsService, private readonly staff: StaffService, private readonly clubs: ClubNudgesService, private readonly retention: RetentionService, private readonly detected: DetectedActivitiesService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { void this.runOnce('interval'); }, INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void { if (this.timer) clearInterval(this.timer); }

  /**
   * Athletes whose cached calculation needs the daily refresh, read in one query instead of one per athlete.
   * Athletes who opened the app in the last ACTIVE_DAYS are refreshed every local day; the others once every
   * INACTIVE_REFRESH_DAYS (opening the app refreshes them at once through ensureFresh). Both sides of a
   * rivalry that is due to settle are always refreshed. Returns userId → engine version of the cached state.
   */
  private async dueForRefresh(now: Date): Promise<{ ids: Map<string, string | null>; athletes: number }> {
    const cutoff = new Date(now.getTime() - 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const [characters, due] = await Promise.all([
      this.prisma.character.findMany({ select: { userId: true, calculatedAt: true, engineVersion: true, user: { select: { profile: { select: { utcOffsetMinutes: true, lastSeenAt: true } } } } } }),
      this.prisma.rivalry.findMany({ where: { status: 'active', endsOn: { lt: cutoff } }, select: { challengerId: true, opponentId: true } }),
    ]);
    const activeSince = now.getTime() - ACTIVE_DAYS * DAY_MS;
    const inactiveStaleBefore = now.getTime() - INACTIVE_REFRESH_DAYS * DAY_MS;
    const rivals = new Set(due.flatMap((r) => [r.challengerId, r.opponentId]));
    const ids = new Map<string, string | null>();
    for (const c of characters) {
      const profile = c.user.profile;
      const offset = profile?.utcOffsetMinutes ?? 0;
      // No lastSeenAt yet (builds that do not send the client headers): treat as active.
      const active = !profile?.lastSeenAt || profile.lastSeenAt.getTime() >= activeSince || rivals.has(c.userId);
      const stale = isStale(c.calculatedAt, c.engineVersion, offset, now);
      const due = active ? stale : stale && (c.engineVersion !== ENGINE_VERSION || !c.calculatedAt || c.calculatedAt.getTime() < inactiveStaleBefore);
      if (due) ids.set(c.userId, c.engineVersion);
    }
    return { ids, athletes: characters.length };
  }

  async runOnce(trigger: 'interval' | 'manual'): Promise<{ trigger: string; athletes: number; refreshed: number; failed: number; reminders?: number; rivalries?: number; guildWeeks?: number; duels?: number; heldPushes?: number; deadTokens?: number; staffWoken?: number; staffFlagged?: number; challengeNudges?: number; retentionDeleted?: number; timezonesMoved?: number; detectedAutoConfirmed?: number }> {
    if (this.running) return { trigger, athletes: 0, refreshed: 0, failed: 0 };
    const owner = randomUUID();
    const now = new Date();
    await this.prisma.schedulerLease.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
    const claimed = await this.prisma.schedulerLease.updateMany({ where: { id: 1, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] }, data: { owner, lockedUntil: new Date(now.getTime() + 10 * 60_000) } });
    if (claimed.count === 0) return { trigger, athletes: 0, refreshed: 0, failed: 0 };
    this.running = true;
    try {
      // First, so a daylight-saving change moves "today" before quests are assigned for it.
      const timezonesMoved = await syncTimezoneOffsets(this.prisma, now).catch((error: Error) => { this.logger.error(`Timezone sync failed: ${error.message}`); return 0; });
      // Workouts held for review that nobody answered: added as they came, before the refresh so today's XP includes them.
      const detectedAutoConfirmed = await this.detected.autoConfirmDue(now).catch((error: Error) => { this.logger.error(`Detected activities failed: ${error.message}`); return 0; });
      const { ids, athletes } = await this.dueForRefresh(now);
      let refreshed = 0;
      let failed = 0;
      for (const [userId, engineVersion] of ids) {
        try { await this.progression.refresh(userId, engineVersion); refreshed++; }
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
      // Once a UTC day: trim tables that only grow (tokens, history, logs). See RetentionService.
      const retained = await this.retention.runDaily(now).catch((error: Error) => { this.logger.error(`Retention failed: ${error.message}`); return null; });
      return { trigger, athletes, refreshed, timezonesMoved, detectedAutoConfirmed, ...(retained === null ? {} : { retentionDeleted: retained }), failed, ...sent, ...season, ...nudges, heldPushes, deadTokens, ...staff };
    } finally {
      this.running = false;
      await this.prisma.schedulerLease.updateMany({ where: { id: 1, owner }, data: { owner: null, lockedUntil: null } });
    }
  }
}
