import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import type { Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { silencedRecipients } from '../moderation/safety.js';
import { toLang, trFor } from '../../common/i18n.js';

export const NOTIFICATION_CATEGORIES = ['quest', 'reminder', 'challenge', 'guild', 'cheer', 'organisation', 'rivalry', 'achievement', 'milestone'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/**
 * Push defaults. Routine updates (quests, guild activity) stay in the in-app
 * inbox unless the athlete opts in. Things that involve another person, a
 * genuine milestone, or a reminder reach the lock screen by default. Reminders
 * are capped at one per morning and one per evening (see RemindersService).
 */
export const DEFAULT_PREFERENCES: Record<NotificationCategory, { inApp: boolean; push: boolean }> = {
  quest: { inApp: true, push: false },
  reminder: { inApp: true, push: true },
  guild: { inApp: true, push: false },
  /** A guild mate cheering you on: a person, so it reaches the lock screen. Capped at one per guild per week. */
  cheer: { inApp: true, push: true },
  organisation: { inApp: true, push: true },
  challenge: { inApp: true, push: true },
  rivalry: { inApp: true, push: true },
  achievement: { inApp: true, push: true },
  milestone: { inApp: true, push: true },
};

export interface NewNotification {
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  /** The athlete whose action caused this. Recipients who muted or blocked them are skipped. */
  actorId?: string;
}

export interface PendingPush {
  notificationId: string;
  userId: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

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
      const row = await tx.notification.create({
        data: { userId: item.userId, category: item.category, title: item.title, body: item.body, data: (item.data ?? undefined) as Prisma.InputJsonValue | undefined },
      });
      if (pref.push) pending.push({ notificationId: row.id, userId: item.userId, title: item.title, body: item.body, data: item.data });
    }
    return pending;
  }

  /**
   * Deliver pushes through the Expo push service. Never throws: a failed
   * push must not fail the request that caused it. Failures are logged.
   */
  async push(pending: PendingPush[]): Promise<void> {
    if (pending.length === 0 || !this.config.get('PUSH_ENABLED', { infer: true })) return;
    try {
      const limit = this.config.get('PUSH_DAILY_LIMIT', { infer: true });
      const since = new Date(Date.now() - 24 * 3600 * 1000);
      for (const userId of new Set(pending.map((p) => p.userId))) {
        const mine = pending.filter((p) => p.userId === userId);
        const sentToday = await this.prisma.notification.count({ where: { userId, pushedAt: { gte: since } } });
        const allowance = Math.max(0, limit - sentToday);
        const toSend = mine.slice(0, allowance);
        if (toSend.length === 0) continue;
        const tokens = await this.prisma.pushToken.findMany({ where: { userId } });
        if (tokens.length === 0) continue;
        // Pushes go out in the athlete's app language. The inbox copy stays in English and the app translates it on screen.
        const lang = toLang((await this.prisma.profile.findUnique({ where: { userId }, select: { language: true } }))?.language);

        const messages = toSend.flatMap((p) => tokens.map((t) => ({ to: t.token, title: trFor(lang, p.title), body: trFor(lang, p.body), data: { ...p.data, notificationId: p.notificationId }, sound: 'default' })));
        const accessToken = this.config.get('EXPO_ACCESS_TOKEN', { infer: true });
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json', ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
          body: JSON.stringify(messages),
        });
        if (!response.ok) {
          this.logger.error(`Expo push service responded ${response.status}: ${(await response.text()).slice(0, 300)}`);
          continue;
        }
        const { data } = (await response.json()) as { data: ExpoTicket[] };
        // Tokens Expo reports as no longer registered are removed so they are not retried forever.
        const dead = messages.filter((_, i) => data[i]?.details?.error === 'DeviceNotRegistered').map((m) => m.to);
        if (dead.length > 0) await this.prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
        const failed = data.filter((t) => t.status === 'error');
        if (failed.length > 0) this.logger.warn(`${failed.length} push message(s) were rejected: ${failed[0]?.message ?? 'unknown error'}`);
        await this.prisma.notification.updateMany({ where: { id: { in: toSend.map((p) => p.notificationId) } }, data: { pushedAt: new Date() } });
      }
    } catch (error) {
      this.logger.error(`Push delivery failed: ${(error as Error).message}`, (error as Error).stack);
    }
  }
}
