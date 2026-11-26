import { addDays } from '@ascensis/engine';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { utcToday } from '../social/guild-rules.js';

/** Days before the end when participants hear where they stand. */
export const ENDING_NUDGE_DAYS = 3;
/** Shorter challenges are over too soon for a reminder to help. */
const MIN_LENGTH_DAYS = 7;

/**
 * "3 days left, you're #14 of 52": one reminder per organisation challenge,
 * to the participants who have not finished it yet. The scheduler calls this
 * every run; each challenge is claimed once, so a reminder is never sent twice.
 */
@Injectable()
export class ClubNudgesService {
  private readonly logger = new Logger(ClubNudgesService.name);

  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  async runOnce(now: Date = new Date()): Promise<{ challengeNudges: number }> {
    const today = utcToday(now);
    const due = await this.prisma.challenge.findMany({
      where: { scope: 'organisation', endingNudgeAt: null, startsOn: { lte: addDays(today, -(MIN_LENGTH_DAYS - ENDING_NUDGE_DAYS)) }, endsOn: { gte: today, lte: addDays(today, ENDING_NUDGE_DAYS - 1) } },
      select: { id: true, title: true, endsOn: true },
      take: 50,
    });
    let sent = 0;
    for (const challenge of due) {
      const claimed = await this.prisma.challenge.updateMany({ where: { id: challenge.id, endingNudgeAt: null }, data: { endingNudgeAt: now } });
      if (claimed.count === 0) continue;
      try {
        const entries = await this.prisma.challengeParticipant.findMany({ where: { challengeId: challenge.id, status: { in: ['joined', 'completed'] } }, orderBy: [{ progress: 'desc' }, { joinedAt: 'asc' }], select: { userId: true, status: true } });
        const days = Math.round((Date.parse(`${challenge.endsOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) + 1;
        const items = entries.flatMap((e, i) => (e.status === 'completed' ? [] : [{
          userId: e.userId,
          category: 'challenge' as const,
          title: days === 1 ? `Last day: ${challenge.title}` : `${days} days left: ${challenge.title}`,
          body: `You're #${i + 1} of ${entries.length}. A session or two could move you up.`,
          data: { screen: 'challenge', challengeId: challenge.id },
          group: `challenge-ending:${challenge.id}`,
        }]));
        const pending = await this.notifications.create(items);
        await this.notifications.push(pending, now);
        sent += items.length;
      } catch (error) {
        this.logger.error(`Ending reminder failed for challenge ${challenge.id}: ${(error as Error).message}`);
      }
    }
    return { challengeNudges: sent };
  }
}
