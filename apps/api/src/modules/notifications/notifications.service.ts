import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import type { Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { silencedRecipients } from '../moderation/safety.js';
import { toLang, trFor } from '../../common/i18n.js';
import { allowance, ANDROID_CHANNEL, awake, byPriority, DIRECT, GROUP_WINDOW_MS, HELD_MAX_AGE_MS, nextWake, type NotificationCategory } from './delivery.js';

export { NOTIFICATION_CATEGORIES, type NotificationCategory } from './delivery.js';

/**
 * Push defaults. Routine updates (quests, guild activity) stay in the in-app
 * inbox unless the athlete opts in. Things that involve another person (social:
 * friends, tags, kudos, join requests, group sessions), a
 * genuine milestone, or a reminder reach the lock screen by default. Reminders
 * are capped at one per morning and one per evening (see RemindersService).
 */
export const DEFAULT_PREFERENCES: Record<NotificationCategory, { inApp: boolean; push: boolean }> = {
  quest: { inApp: true, push: false },
  reminder: { inApp: true, push: true },
  guild: { inApp: true, push: false },
  /** Another person reaching out: friend requests, workout tags, kudos, join requests, group sessions. */
  social: { inApp: true, push: true },
  /** A guild mate cheering you on: a person, so it reaches the lock screen. Capped at one per guild per week. */
  cheer: { inApp: true, push: true },
  organisation: { inApp: true, push: true },
  challenge: { inApp: true, push: true },
  rivalry: { inApp: true, push: true },
  achievement: { inApp: true, push: true },
  milestone: { inApp: true, push: true },
  /** Admins only: a coach to verify, a review request, a user report. Never sent to anyone else. */
  staff: { inApp: true, push: true },
};

/** Expo's limit per send request, and how long to wait for it before giving up. */
const EXPO_BATCH = 100;
const EXPO_TIMEOUT_MS = 15_000;

export interface NewNotification {
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  /** The athlete whose action caused this. Recipients who muted or blocked them are skipped. */
  actorId?: string;
  /**
   * Pushes about the same thing share a group ("kudos:<activityId>"). While one is
   * unread on the lock screen, the next stays in the inbox only.
   */
  group?: string;
}

export interface PendingPush {
  notificationId: string;
  userId: string;
  category: NotificationCategory;
  group?: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');
  /** Ticket id → device token, for the receipt check (checkReceipts). Kept in memory: a restart only skips one round of cleanup. */
  private readonly tickets = new Map<string, { token: string; at: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Store notifications in the in-app inbox (honouring preferences) and
   * return the ones that should also be pushed. Call `push()` with the
   * result *after* the surrounding transaction commits.
   */
  async create(items: NewNotification[], tx: Tx = this.prisma): Promise<PendingPush[]> {
    if (items.length === 0) return [];
    // Recipients whose account is gone (e.g. a guild leader id with no foreign key) are skipped, not a failure.
    const existing = new Set((await tx.user.findMany({ where: { id: { in: [...new Set(items.map((i) => i.userId))] } }, select: { id: true } })).map((u) => u.id));
    const missing = [...new Set(items.filter((i) => !existing.has(i.userId)).map((i) => i.userId))];
    if (missing.length) this.logger.warn(`Skipped notifications for ${missing.length} recipient(s) with no account: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', …' : ''}`);
    items = items.filter((i) => existing.has(i.userId));
    if (items.length === 0) return [];
    const userIds = [...new Set(items.map((i) => i.userId))];
    const prefs = await tx.notificationPreference.findMany({ where: { userId: { in: userIds } } });
    const prefOf = (userId: string, category: NotificationCategory) =>
      prefs.find((p) => p.userId === userId && p.category === category) ?? DEFAULT_PREFERENCES[category];

    // Muted or blocked senders reach no one who silenced them.
    const silenced = new Map<string, Set<string>>();
    for (const actorId of new Set(items.map((i) => i.actorId).filter((id): id is string => !!id))) {
      silenced.set(actorId, await silencedRecipients(tx, actorId, items.filter((i) => i.actorId === actorId).map((i) => i.userId)));
    }

    const pending: PendingPush[] = [];
    for (const item of items) {
      if (item.actorId && silenced.get(item.actorId)?.has(item.userId)) continue;
      const pref = prefOf(item.userId, item.category);
      if (!pref.inApp && !pref.push) continue;
      const data = item.group ? { ...item.data, group: item.group } : item.data;
      const row = await tx.notification.create({
        data: { userId: item.userId, category: item.category, title: item.title, body: item.body, data: (data ?? undefined) as Prisma.InputJsonValue | undefined },
      });
      if (pref.push) pending.push({ notificationId: row.id, userId: item.userId, category: item.category, group: item.group, title: item.title, body: item.body, data: item.data });
    }
    return pending;
  }

  /**
   * Deliver pushes through the Expo push service. Never throws: a failed
   * push must not fail the request that caused it. Failures are logged.
   * Quiet hours, the daily cap and grouping are applied here (see delivery.ts).
   */
  async push(pending: PendingPush[], now: Date = new Date()): Promise<void> {
    if (pending.length === 0 || !this.config.get('PUSH_ENABLED', { infer: true })) return;
    try {
      const limit = this.config.get('PUSH_DAILY_LIMIT', { infer: true });
      const since = new Date(now.getTime() - 24 * 3600 * 1000);
      const userIds = [...new Set(pending.map((p) => p.userId))];
      // Read everything per-athlete up front in a few queries, instead of four or five per athlete.
      const [profiles, allTokens] = await Promise.all([
        this.prisma.profile.findMany({ where: { userId: { in: userIds } }, select: { userId: true, language: true, utcOffsetMinutes: true } }),
        this.prisma.pushToken.findMany({ where: { userId: { in: userIds } } }),
      ]);
      const profileOf = new Map(profiles.map((p) => [p.userId, p]));
      const tokensOf = new Map<string, typeof allTokens>();
      for (const t of allTokens) tokensOf.set(t.userId, [...(tokensOf.get(t.userId) ?? []), t]);
      const reachable = userIds.filter((id) => tokensOf.has(id));
      const [sentRows, unreadRows] = reachable.length === 0 ? [[], []] : await Promise.all([
        this.prisma.notification.groupBy({ by: ['userId'], where: { userId: { in: reachable }, pushedAt: { gte: since } }, _count: { _all: true } }),
        this.prisma.notification.groupBy({ by: ['userId'], where: { userId: { in: reachable }, readAt: null }, _count: { _all: true } }),
      ]);
      const sentOf = new Map(sentRows.map((r) => [r.userId, r._count._all]));
      const unreadOf = new Map(unreadRows.map((r) => [r.userId, r._count._all]));
      for (const userId of userIds) {
        const profile = profileOf.get(userId);
        const offset = profile?.utcOffsetMinutes ?? 0;
        const mine = byPriority(pending.filter((p) => p.userId === userId));

        // Night time: hold everything for the morning.
        if (!awake(now, offset)) {
          await this.prisma.notification.updateMany({ where: { id: { in: mine.map((p) => p.notificationId) }, pushedAt: null }, data: { pushDueAt: nextWake(now, offset) } });
          continue;
        }

        const tokens = tokensOf.get(userId) ?? [];
        // No device: nothing to deliver (the inbox row is already written).
        if (tokens.length === 0) continue;
        let sentToday = sentOf.get(userId) ?? 0;
        const groups = new Set<string>();
        const toSend: PendingPush[] = [];
        for (const p of mine) {
          if (allowance(p.category, limit, sentToday) === 0) continue;
          if (p.group && (groups.has(p.group) || (await this.groupShowing(userId, p.group, p.notificationId, now)))) continue;
          if (p.group) groups.add(p.group);
          toSend.push(p);
          sentToday++;
        }
        if (toSend.length === 0) continue;
        // Pushes go out in the athlete's app language. The inbox copy stays in English and the app translates it on screen.
        const lang = toLang(profile?.language);
        // The app icon badge mirrors the inbox's unread count (iOS; Android launchers count notifications themselves).
        const badge = unreadOf.get(userId) ?? 0;

        const messages = toSend.flatMap((p) => tokens.map((t) => ({
          to: t.token,
          title: trFor(lang, p.title),
          body: trFor(lang, p.body),
          data: { ...p.data, notificationId: p.notificationId },
          sound: 'default',
          badge,
          channelId: ANDROID_CHANNEL[p.category],
          // Someone waiting on you is delivered straight away; routine news may wait for Android's battery saver.
          priority: DIRECT.has(p.category) ? 'high' : 'default',
        })));
        // One athlete's failed send (timeout, Expo down) must not stop everyone else's.
        try {
          let delivered = false;
          // Expo accepts at most 100 messages per request.
          for (let i = 0; i < messages.length; i += EXPO_BATCH) {
            const batch = messages.slice(i, i + EXPO_BATCH);
            const response = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: this.expoHeaders(), body: JSON.stringify(batch), signal: AbortSignal.timeout(EXPO_TIMEOUT_MS) });
            if (!response.ok) {
              this.logger.error(`Expo push service responded ${response.status}: ${(await response.text()).slice(0, 300)}`);
              continue;
            }
            delivered = true;
            const { data } = (await response.json()) as { data: ExpoTicket[] };
            // Tokens Expo reports as no longer registered are removed so they are not retried forever.
            const dead = batch.filter((_, j) => data[j]?.details?.error === 'DeviceNotRegistered').map((m) => m.to);
            if (dead.length > 0) await this.prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
            data.forEach((ticket, j) => { if (ticket.status === 'ok' && ticket.id && batch[j]) this.tickets.set(ticket.id, { token: batch[j]!.to, at: now.getTime() }); });
            const failed = data.filter((t) => t.status === 'error');
            if (failed.length > 0) this.logger.warn(`${failed.length} push message(s) were rejected: ${failed[0]?.message ?? 'unknown error'}`);
          }
          if (delivered) await this.prisma.notification.updateMany({ where: { id: { in: toSend.map((p) => p.notificationId) } }, data: { pushedAt: now, pushDueAt: null } });
        } catch (error) {
          this.logger.error(`Push delivery failed for one athlete: ${(error as Error).message}`);
        }
      }
    } catch (error) {
      this.logger.error(`Push delivery failed: ${(error as Error).message}`, (error as Error).stack);
    }
  }

  /** True when a push of this group reached the athlete recently and is still unread. */
  private async groupShowing(userId: string, group: string, exceptId: string, now: Date): Promise<boolean> {
    const hit = await this.prisma.notification.findFirst({
      where: { userId, id: { not: exceptId }, readAt: null, pushedAt: { gte: new Date(now.getTime() - GROUP_WINDOW_MS) }, data: { path: ['group'], equals: group } },
      select: { id: true },
    });
    return hit !== null;
  }

  /**
   * Send the pushes held overnight whose morning has come. Ones read in the
   * app meanwhile, or older than a day, stay in the inbox only. Runs on each scheduler tick.
   */
  async sendDue(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.notification.findMany({ where: { pushDueAt: { lte: now }, pushedAt: null }, take: 2000 });
    if (due.length === 0) return 0;
    await this.prisma.notification.updateMany({ where: { id: { in: due.map((n) => n.id) } }, data: { pushDueAt: null } });
    const fresh = due.filter((n) => n.readAt === null && now.getTime() - n.createdAt.getTime() <= HELD_MAX_AGE_MS);
    await this.push(fresh.map((n) => {
      const { group, ...data } = (n.data ?? {}) as Record<string, unknown>;
      return { notificationId: n.id, userId: n.userId, category: n.category as NotificationCategory, group: typeof group === 'string' ? group : undefined, title: n.title, body: n.body, data };
    }), now);
    return fresh.length;
  }

  /**
   * Ask Expo how the pushes sent at least 15 minutes ago fared. Apple and Google
   * often report an uninstalled app only here, not in the first response.
   */
  async checkReceipts(now: Date = new Date()): Promise<number> {
    if (!this.config.get('PUSH_ENABLED', { infer: true })) return 0;
    const ready = [...this.tickets].filter(([, t]) => now.getTime() - t.at >= 15 * 60_000);
    let removed = 0;
    try {
      for (let i = 0; i < ready.length; i += 1000) {
        const chunk = ready.slice(i, i + 1000);
        const response = await fetch('https://exp.host/--/api/v2/push/getReceipts', { method: 'POST', headers: this.expoHeaders(), body: JSON.stringify({ ids: chunk.map(([id]) => id) }), signal: AbortSignal.timeout(EXPO_TIMEOUT_MS) });
        if (!response.ok) { this.logger.warn(`Expo receipts responded ${response.status}`); return removed; }
        const { data } = (await response.json()) as { data: Record<string, ExpoTicket> };
        const dead = chunk.filter(([id]) => data[id]?.details?.error === 'DeviceNotRegistered').map(([, t]) => t.token);
        if (dead.length > 0) removed += (await this.prisma.pushToken.deleteMany({ where: { token: { in: dead } } })).count;
        for (const [id] of chunk) this.tickets.delete(id);
      }
    } catch (error) {
      this.logger.error(`Push receipt check failed: ${(error as Error).message}`);
    }
    // Expo keeps receipts for a day; anything older is forgotten.
    for (const [id, t] of this.tickets) if (now.getTime() - t.at > HELD_MAX_AGE_MS) this.tickets.delete(id);
    return removed;
  }

  private expoHeaders(): Record<string, string> {
    const accessToken = this.config.get('EXPO_ACCESS_TOKEN', { infer: true });
    return { 'content-type': 'application/json', accept: 'application/json', ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) };
  }
}
