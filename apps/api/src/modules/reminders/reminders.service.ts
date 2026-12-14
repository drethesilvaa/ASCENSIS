import { addDays, assessmentXpDue, dailyStreak, dueRetests, getAssessmentType, getEdition, guildStreakNeeded, isPaused, RIVALRY_METRICS, TEST_DUEL, weekStart, XP_RULES } from '@ascensis/engine';
import { Injectable, Logger } from '@nestjs/common';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { NotificationsService, type NewNotification } from '../notifications/notifications.service.js';
import { QUEST_SLOTS } from '../progression/quest-sync.js';
import { rivalryScore } from '../progression/social-sync.js';
import { guildWeekStats } from '../social/guild-rules.js';
import { isMonday, lastReminderDay, LOG_NUDGE_ACTIVE_DAYS, localHour, overtaken, pickReminder, REMINDER_WINDOWS, RETEST_EVERY_DAYS, RIVALRY_HOURS, type ReminderFacts, type ReminderQuest, type ReminderWords } from './pick.js';

const inAnyWindow = (hour: number) => Object.values(REMINDER_WINDOWS).some((w) => hour >= w.from && hour < w.to);

/**
 * Sends the daily reminders (see pick.ts) and rivalry lead changes. Runs on
 * each scheduler tick after the athletes are refreshed, so quests, expiry and
 * new weekly assignments are current. Each send is first written to the
 * reminder log under a unique key, so overlapping ticks or instances never
 * send the same nudge twice.
 */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger('Reminders');

  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  async runOnce(now: Date = new Date()): Promise<{ reminders: number; rivalries: number }> {
    const words: ReminderWords = getEdition() === 'reality' ? { one: 'goal', many: 'goals' } : { one: 'quest', many: 'quests' };
    let reminders = 0;
    let rivalries = 0;

    // Only athletes a push can reach: no device, no reminder (they would just pile up in the inbox).
    const users = await this.prisma.user.findMany({
      where: { character: { isNot: null }, pushTokens: { some: {} } },
      select: { id: true, pausedAt: true, pauseUntil: true, profile: { select: { utcOffsetMinutes: true, lastSeenAt: true } } },
    });
    for (const u of users) {
      try {
        if (!u.profile || isPaused(u, now)) continue;
        const hour = localHour(now, u.profile.utcOffsetMinutes);
        if (!inAnyWindow(hour)) continue;
        if (await this.remind(u.id, todayFor(u.profile.utcOffsetMinutes, now), hour, words, now, u.profile)) reminders++;
      } catch (error) {
        this.logger.error(`Reminder failed for ${u.id}: ${(error as Error).message}`);
      }
    }

    try { rivalries = await this.rivalryLeads(now); }
    catch (error) { this.logger.error(`Rivalry lead check failed: ${(error as Error).message}`); }
    return { reminders, rivalries };
  }

  private async remind(userId: string, today: string, hour: number, words: ReminderWords, now: Date, profile: { utcOffsetMinutes: number; lastSeenAt: Date | null }): Promise<boolean> {
    const [logs, quests, dailies] = await Promise.all([
      this.prisma.reminderLog.findMany({ where: { userId, localDate: today }, select: { kind: true } }),
      this.prisma.userQuest.findMany({ where: { userId, status: { in: ['active', 'completed'] } }, include: { quest: { select: { title: true, category: true, reward: true } } } }),
      this.prisma.gameResult.findMany({ where: { userId, dailyDate: { not: null } }, select: { dailyDate: true } }),
    ]);
    const puzzle = dailyStreak(dailies.map((d) => d.dailyDate!), today);
    // Status is only as fresh as the last recalculation (athletes away for a while are refreshed weekly),
    // so drop quests whose window, or claim grace, has already passed.
    // Gentle quests are optional by design: never a reminder about them.
    const live = quests.filter((q) => q.quest.category !== 'gentle').filter((q) => (q.status === 'active' ? q.windowEnd >= today : (lastReminderDay(q.windowEnd, q.completedAt ? todayFor(profile.utcOffsetMinutes, q.completedAt) : null, QUEST_SLOTS.claimGraceDays) ?? '') >= today));
    const open: ReminderQuest[] = live.map((q) => ({
      id: q.id, title: q.quest.title, category: q.quest.category, status: q.status as 'active' | 'completed',
      progress: q.progress, target: q.target, windowEnd: q.windowEnd, xp: (q.quest.reward as { xp?: number } | null)?.xp ?? 0,
    }));

    let lastWeek: ReminderFacts['lastWeek'];
    if (isMonday(today)) {
      const from = addDays(weekStart(today), -7);
      const to = addDays(from, 6);
      const [xp, sessions] = await Promise.all([
        this.prisma.xpEntry.aggregate({ where: { userId, localDate: { gte: from, lte: to } }, _sum: { amount: true } }),
        this.prisma.activity.count({ where: { userId, deletedAt: null, status: 'accepted', localDate: { gte: from, lte: to } } }),
      ]);
      lastWeek = { xp: Math.round(xp._sum.amount ?? 0), sessions, newWeekly: open.filter((q) => q.category === 'weekly' && q.status === 'active' && q.progress === 0).length, guild: await this.guildWeek(userId, { start: from, end: to }) };
    }

    let lastPeriod: { period: string; sessions: number; activeDays: number } | undefined;
    if (today.endsWith('-01')) {
      // 1 January reviews the year; every other 1st reviews the month.
      const period = today.endsWith('-01-01') ? String(Number(today.slice(0, 4)) - 1) : addDays(today, -1).slice(0, 7);
      const where = { userId, deletedAt: null, status: 'accepted' as const, category: { in: ['fitness', 'sport'] }, localDate: { gte: period.length === 4 ? `${period}-01-01` : `${period}-01`, lt: today } };
      const [sessions, days] = await Promise.all([this.prisma.activity.count({ where }), this.prisma.activity.groupBy({ by: ['localDate'], where })]);
      lastPeriod = { period, sessions, activeDays: days.length };
    }

    const coachToday = await this.coachToday(userId, today);
    const retest = hour >= REMINDER_WINDOWS.evening.from && hour < REMINDER_WINDOWS.evening.to ? await this.retestFact(userId, today, now) : undefined;
    const quietToday = hour >= REMINDER_WINDOWS.evening.from && hour < REMINDER_WINDOWS.evening.to ? await this.quietToday(userId, today, now, profile) : false;
    const reminder = pickReminder({ today, hour, quests: open, claimGraceDays: QUEST_SLOTS.claimGraceDays, puzzle, lastWeek, lastPeriod, coachToday, ...retest, quietToday, sentToday: new Set(logs.map((l) => l.kind)) }, words);
    if (!reminder) return false;
    if (!(await this.claim(userId, reminder.kind, today))) return false;
    return this.send([{ userId, category: 'reminder', title: reminder.title, body: reminder.body, data: { ...reminder.data, reminder: reminder.kind } }]);
  }

  /**
   * The test to suggest retesting (R7): the most overdue standardized test the
   * athlete took themselves, with the XP it would pay now, and when this
   * reminder last went out (it goes out at most once a week).
   */
  private async retestFact(userId: string, today: string, now: Date): Promise<Pick<ReminderFacts, 'retest' | 'retestLastSent'> | undefined> {
    const last = await this.prisma.reminderLog.findFirst({ where: { userId, kind: 'retest_due' }, orderBy: { localDate: 'desc' }, select: { localDate: true } });
    if (last && addDays(last.localDate, RETEST_EVERY_DAYS) > today) return { retestLastSent: last.localDate };
    const taken = await this.prisma.assessment.findMany({
      where: { userId, deletedAt: null, activityId: null, milestoneId: null, status: { not: 'rejected' } },
      select: { typeKey: true, localDate: true, source: true },
    });
    const due = dueRetests(taken, today)[0];
    const def = due ? getAssessmentType(due.typeKey) : undefined;
    if (!due || !def) return { retestLastSent: last?.localDate ?? null };
    const paid = await this.prisma.xpEntry.findFirst({ where: { userId, sourceType: 'assessment', detail: { path: ['typeKey'], equals: due.typeKey } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    const xp = assessmentXpDue(paid?.createdAt.toISOString(), now.toISOString()) ? XP_RULES.assessment.xp : 0;
    return { retest: { typeKey: due.typeKey, name: def.name, days: due.days, xp }, retestLastSent: last?.localDate ?? null };
  }

  /**
   * For the "log something" nudge: the athlete has not opened the app today (local date of
   * `lastSeenAt`, set on every app start) and has logged no activity today. Athletes with no
   * `lastSeenAt` (old builds) or not seen for LOG_NUDGE_ACTIVE_DAYS are left alone.
   */
  private async quietToday(userId: string, today: string, now: Date, profile: { utcOffsetMinutes: number; lastSeenAt: Date | null }): Promise<boolean> {
    if (!profile.lastSeenAt) return false;
    const seenOn = todayFor(profile.utcOffsetMinutes, profile.lastSeenAt);
    if (seenOn >= today || addDays(seenOn, LOG_NUDGE_ACTIVE_DAYS) < today) return false;
    const logged = await this.prisma.activity.count({ where: { userId, deletedAt: null, localDate: today } });
    return logged === 0;
  }

  /** Workouts from a coach the athlete still works with (or an organisation they belong to), due today. */
  private async coachToday(userId: string, today: string): Promise<ReminderFacts['coachToday']> {
    const [coaches, orgs] = await Promise.all([
      this.prisma.coachAttestation.findMany({ where: { athleteId: userId, status: 'verified' }, select: { coachId: true } }),
      this.prisma.organisationMember.findMany({ where: { userId }, select: { organisationId: true } }),
    ]);
    if (coaches.length === 0 && orgs.length === 0) return undefined;
    const due = await this.prisma.coachWorkout.findMany({
      where: { athleteId: userId, status: 'assigned', dueOn: today, OR: [{ organisationId: null, coachId: { in: coaches.map((c) => c.coachId) } }, { organisationId: { in: orgs.map((o) => o.organisationId) } }] },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, coach: { select: { profile: { select: { displayName: true } } } } },
    });
    if (due.length === 0) return undefined;
    return { id: due[0]!.id, name: due[0]!.name, coach: due[0]!.coach.profile?.displayName ?? 'Your coach', count: due.length };
  }

  /** Last week in the athlete's first guild, for the Monday recap. Live numbers: the league settles later in the day. */
  private async guildWeek(userId: string, window: { start: string; end: string }) {
    const membership = await this.prisma.guildMember.findFirst({ where: { userId }, orderBy: { joinedAt: 'asc' }, select: { guild: { select: { id: true, name: true } } } });
    if (!membership) return undefined;
    const stats = (await guildWeekStats(this.prisma, [membership.guild.id], window)).get(membership.guild.id);
    if (!stats) return undefined;
    return { name: membership.guild.name, trained: stats.trained, members: stats.members, streakKept: stats.members >= 2 && stats.trained >= guildStreakNeeded(stats.members) };
  }

  /** Tell an athlete when their rival takes the lead in a live rivalry. */
  private async rivalryLeads(now: Date): Promise<number> {
    const today = now.toISOString().slice(0, 10);
    const active = await this.prisma.rivalry.findMany({
      where: { status: 'active', startsOn: { lte: today } },
      include: {
        challenger: { select: { id: true, pausedAt: true, pauseUntil: true, character: { select: { name: true } }, profile: { select: { utcOffsetMinutes: true } } } },
        opponent: { select: { id: true, pausedAt: true, pauseUntil: true, character: { select: { name: true } }, profile: { select: { utcOffsetMinutes: true } } } },
      },
    });
    let sent = 0;
    for (const r of active) {
      const [a, b] = [await rivalryScore(this.prisma, r, r.challengerId), await rivalryScore(this.prisma, r, r.opponentId)];
      const { leader, notify } = overtaken(r.leaderId, { a: { id: r.challengerId, score: a }, b: { id: r.opponentId, score: b } });
      if (leader === r.leaderId) continue;
      if (notify) {
        const behind = notify === r.challengerId ? r.challenger : r.opponent;
        const ahead = notify === r.challengerId ? r.opponent : r.challenger;
        const offset = behind.profile?.utcOffsetMinutes ?? 0;
        const hour = localHour(now, offset);
        // Asleep: keep the old leader so the change is announced once they are awake.
        if (hour < RIVALRY_HOURS.from || hour >= RIVALRY_HOURS.to) continue;
        const localDate = todayFor(offset, now);
        if (!isPaused(behind, now) && (await this.claim(notify, `rival:${r.id}`, localDate))) {
          const metric = r.metric === TEST_DUEL.metric ? TEST_DUEL : RIVALRY_METRICS.find((m) => m.key === r.metric);
          const [theirs, mine] = notify === r.challengerId ? [b, a] : [a, b];
          const daysLeft = r.endsOn ? Math.max(0, Math.round((Date.parse(r.endsOn) - Date.parse(localDate)) / 86_400_000)) : 0;
          const name = ahead.character?.name ?? 'Your rival';
          const score = (n: number) => `${Math.round(n * 10) / 10}${metric?.unit === '%' ? '%' : ''}`;
          const left = daysLeft === 0 ? 'Today is the last day.' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left to answer.`;
          if (await this.send([{ userId: notify, category: 'rivalry', title: `${name} pulled ahead`, body: `${metric?.name ?? 'Rivalry'}: ${score(theirs)} to your ${score(mine)}. ${left}`, data: { screen: 'rivalry', rivalryId: r.id }, actorId: ahead.id }])) sent++;
        }
      }
      await this.prisma.rivalry.update({ where: { id: r.id }, data: { leaderId: leader } });
    }
    return sent;
  }

  /** Reserve this reminder in the log. False when it was already sent (by this or another instance). */
  private async claim(userId: string, kind: string, localDate: string): Promise<boolean> {
    try {
      await this.prisma.reminderLog.create({ data: { userId, kind, localDate } });
      return true;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false;
      throw error;
    }
  }

  private async send(items: NewNotification[]): Promise<boolean> {
    const pending = await this.notifications.create(items);
    await this.notifications.push(pending);
    return pending.length > 0;
  }
}
