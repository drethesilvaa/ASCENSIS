import { addDays, conditionProgress, getRank, muscleSets, ownedStickerIds, SPORT_STICKERS, stickerProgress, type AchievementCondition, type AchievementFacts } from '@ascensis/engine';
import { randomInt } from 'node:crypto';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Put, NotFoundException, Param, ParseUUIDPipe, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { AppLinks } from '../../common/app-links.js';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { requestLang, trFor } from '../../common/i18n.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { isBlockedBetween } from '../moderation/safety.js';
import { cardsFor, friendIds } from '../social/players.js';
import { bodyMap, byMonth, calendarDays, periodRange, previousPeriod, sharedStreak, totals, weeklyProgress, type StatActivity } from './stats.js';
import { EntitlementsService, proLimitReached } from '../billing/entitlements.service.js';

/** Letters and digits without look-alikes (no 0/O, 1/I/L). */
const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const WEEKS = 12;
/** The calendar covers about six months. */
const CALENDAR_DAYS = 182;
/** The body map covers the last four weeks. */
const BODY_DAYS = 28;
const NEXT_TROPHIES = 3;

const pinBody = z.object({ id: z.string().regex(/^sport_[a-z_]+$/).nullable() });
const reportQuery = z.object({ period: z.string().regex(/^\d{4}(-\d{2})?$/).optional() });

const trainingWhere = (userId: string, from: string, to: string) => ({
  userId, status: 'accepted' as const, deletedAt: null, category: { in: ['fitness', 'sport'] }, localDate: { gte: from, lte: to },
});
const activitySelect = { localDate: true, durationSec: true, disciplineKey: true } as const;

/**
 * The profile's own statistics: progress over time, the training calendar,
 * a body map, the trophies closest to being earned, monthly and yearly
 * reports, and puzzle streaks shared with friends.
 */
@Controller()
export class ProfileController {
  constructor(private readonly prisma: PrismaService, private readonly links: AppLinks, private readonly entitlements: EntitlementsService) {}

  private async today(userId: string): Promise<string> {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { utcOffsetMinutes: true } });
    return todayFor(profile?.utcOffsetMinutes ?? 0);
  }

  private async progress(userId: string, today: string, historyFloor: string | null) {
    const calendarFrom = addDays(today, -(CALENDAR_DAYS - 1));
    const from = historyFloor ?? addDays(today, -Math.max(WEEKS * 7 + 7, CALENDAR_DAYS));
    const [activities, xp] = await Promise.all([
      this.prisma.activity.findMany({ where: trainingWhere(userId, from, today), select: activitySelect }),
      this.prisma.xpEntry.findMany({ where: { userId, localDate: { gte: from, lte: today } }, select: { localDate: true, amount: true } }),
    ]);
    return {
      today,
      ...weeklyProgress(activities, xp, today, WEEKS),
      calendar: { from: historyFloor && historyFloor > calendarFrom ? historyFloor : calendarFrom, to: today, days: calendarDays(activities, historyFloor && historyFloor > calendarFrom ? historyFloor : calendarFrom, today) },
    };
  }

  /** Everything the Profile tab shows below the profile card. */
  @Get('me/profile-stats')
  async mine(@CurrentUser() user: AuthUser) {
    const today = await this.today(user.id);
    const window = await this.entitlements.historyWindow(user);
    const [progress, sets, character, unlocked, definitions, puzzle, custom] = await Promise.all([
      this.progress(user.id, today, window?.floor ?? null),
      this.prisma.activitySet.findMany({ where: { activity: trainingWhere(user.id, addDays(today, -(BODY_DAYS - 1)), today) }, select: { exerciseKey: true, isWarmup: true } }),
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { achievementFacts: true } }),
      this.prisma.userAchievement.findMany({ where: { userId: user.id }, select: { key: true } }),
      this.prisma.achievementDefinition.findMany({ where: { active: true }, select: { key: true, title: true, description: true, icon: true, category: true, condition: true } }),
      this.puzzleFriends(user.id, today),
      this.prisma.customExercise.findMany({ where: { userId: user.id }, select: { key: true, muscles: true, secondaryMuscles: true } }),
    ]);

    const facts = character?.achievementFacts as unknown as AchievementFacts | null;
    const have = new Set(unlocked.map((u) => u.key));
    const nextTrophies = facts
      ? definitions
        .filter((d) => !have.has(d.key))
        .flatMap((d) => {
          const p = conditionProgress(d.condition as unknown as AchievementCondition, facts);
          return p && p.target > 0 ? [{ key: d.key, title: d.title, description: d.description, icon: d.icon, category: d.category, ...p }] : [];
        })
        // Closest first; ties go to the smaller goal.
        .sort((a, b) => b.current / b.target - a.current / a.target || a.target - b.target)
        // Practice and signature trophies are many: at most one of each, so they do not crowd out the other goals.
        .filter((t, i, all) => !t.key.startsWith('practice_') || all.findIndex((x) => x.key.startsWith('practice_')) === i)
        .filter((t, i, all) => !t.key.startsWith('sig_') || all.findIndex((x) => x.key.startsWith('sig_')) === i)
        .slice(0, NEXT_TROPHIES)
      : [];

    // `sets` (four regions) is kept for app versions from before the muscle map.
    const muscles = muscleSets(sets, new Map(custom.map((c) => [c.key, { primary: c.muscles, secondary: c.secondaryMuscles }])));
    return { ...progress, body: { days: BODY_DAYS, sets: bodyMap(sets), muscles }, nextTrophies, puzzleFriends: puzzle };
  }

  /**
   * Earned sport stickers (docs/PROGRESSION.md "Stickers"). Ownership is
   * computed from the athlete's days per sport and trophies, never stored, so
   * existing athletes get everything they already qualify for.
   */
  @Get('me/stickers')
  async stickers(@CurrentUser() user: AuthUser) {
    await this.entitlements.assertPro(user, 'stickers');
    return this.stickerBook(user.id);
  }

  /** Computes a sticker book for the owner or for a friend whose stickers are shared. */
  private async stickerBook(userId: string) {
    const [character, unlocked] = await Promise.all([
      this.prisma.character.findUnique({ where: { userId }, select: { achievementFacts: true, pinnedSticker: true } }),
      this.prisma.userAchievement.findMany({ where: { userId, key: { startsWith: 'practice_' } }, select: { key: true } }),
    ]);
    const facts = { sportDays: (character?.achievementFacts as unknown as AchievementFacts | null)?.sportDays ?? {}, trophies: unlocked.map((u) => u.key) };
    const owned = ownedStickerIds(facts);
    const have = new Set(owned);
    const progress = Object.fromEntries(SPORT_STICKERS.filter((d) => !have.has(d.id)).map((d) => [d.id, stickerProgress(d, facts)]));
    return { owned, progress, pinned: character?.pinnedSticker && have.has(character.pinnedSticker) ? character.pinnedSticker : null };
  }

  /** Pin an owned sport sticker to the profile, or `{ id: null }` to take it off. */
  @Put('me/stickers/pin')
  async pinSticker(@CurrentUser() user: AuthUser, @Body(new ZodPipe(pinBody)) body: z.infer<typeof pinBody>) {
    if (body.id) {
      // Pinning is Pro. Taking a pin off is always allowed, and a pin set earlier stays visible.
      await this.entitlements.assertPro(user, 'stickers');
      const { owned } = await this.stickerBook(user.id);
      if (!owned.includes(body.id)) throw new ForbiddenException('You have not earned this sticker yet.');
    }
    const { count } = await this.prisma.character.updateMany({ where: { userId: user.id }, data: { pinnedSticker: body.id } });
    if (count === 0) throw new NotFoundException('Create your character first.');
    return { pinned: body.id };
  }

  /**
   * A friend's sticker book: what they earned and pinned, without day counts.
   * Same audience as the trophy room: accepted friends, unless the athlete
   * keeps their recognition private.
   */
  @Get('players/:userId/stickers')
  async theirStickers(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) {
    if (userId !== user.id) {
      const [friends, blocked, profile] = await Promise.all([
        friendIds(this.prisma, user.id),
        isBlockedBetween(this.prisma, user.id, userId),
        this.prisma.profile.findUnique({ where: { userId }, select: { publicRecognition: true } }),
      ]);
      if (blocked || !friends.includes(userId)) throw new NotFoundException('Character not found.');
      if (!(profile?.publicRecognition ?? true)) return { visible: false as const };
    }
    const { owned, pinned } = await this.stickerBook(userId);
    return { visible: true as const, owned, pinned };
  }

  /** A friend's 12-week chart and calendar, when they share their activity summary. */
  @Get('players/:userId/progress')
  async theirs(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) {
    if (userId !== user.id) {
      const [friends, blocked, profile] = await Promise.all([
        friendIds(this.prisma, user.id),
        isBlockedBetween(this.prisma, user.id, userId),
        this.prisma.profile.findUnique({ where: { userId }, select: { publicActivitySummary: true } }),
      ]);
      if (blocked || !friends.includes(userId)) throw new NotFoundException('Character not found.');
      if (!(profile?.publicActivitySummary ?? true)) return { shared: false as const };
    }
    const today = await this.today(userId);
    const [progress, myDailies, theirDailies] = await Promise.all([
      this.progress(userId, today, null),
      this.prisma.gameResult.findMany({ where: { userId: user.id, dailyDate: { not: null } }, select: { dailyDate: true } }),
      this.prisma.gameResult.findMany({ where: { userId, dailyDate: { not: null } }, select: { dailyDate: true } }),
    ]);
    const puzzleStreak = userId === user.id ? 0 : sharedStreak(myDailies.map((d) => d.dailyDate!), theirDailies.map((d) => d.dailyDate!), await this.today(user.id));
    return { shared: true as const, ...progress, puzzleStreak };
  }

  /**
   * A month ("2026-10") or year ("2026") in review. Defaults to the last
   * finished month. The current, unfinished period is allowed: it reads as
   * "so far".
   */
  @Get('me/report')
  async report(@CurrentUser() user: AuthUser, @Query(new ZodPipe(reportQuery)) query: z.infer<typeof reportQuery>) {
    const today = await this.today(user.id);
    const key = query.period ?? previousPeriod(today.slice(0, 7));
    const range = periodRange(key);
    if (!range) throw new BadRequestException('Use a month like 2026-10 or a year like 2026.');
    if (range.from > today) throw new BadRequestException('That period has not started yet.');
    // Free: monthly reports that reach into the last 60 days. Yearly and older reports are Pro.
    const window = await this.entitlements.historyWindow(user);
    if (window && (key.length === 4 || range.to < window.floor)) throw proLimitReached('historyDays');
    const prev = periodRange(previousPeriod(key))!;
    const to = range.to < today ? range.to : today;
    const from = new Date(`${range.from}T00:00:00Z`);
    const until = new Date(`${addDays(to, 1)}T00:00:00Z`);

    const [activities, before, xp, records, achievements, character, dailies] = await Promise.all([
      this.prisma.activity.findMany({ where: trainingWhere(user.id, range.from, to), select: activitySelect }),
      this.prisma.activity.findMany({ where: trainingWhere(user.id, prev.from, prev.to), select: activitySelect }),
      this.prisma.xpEntry.aggregate({ where: { userId: user.id, localDate: { gte: range.from, lte: to } }, _sum: { amount: true } }),
      this.prisma.recordEntry.findMany({ where: { userId: user.id, isRecord: true, localDate: { gte: range.from, lte: to }, activity: { deletedAt: null, status: 'accepted' } }, orderBy: { achievedAt: 'desc' }, take: 5, select: { label: true, value: true, unit: true, localDate: true } }),
      this.prisma.userAchievement.findMany({ where: { userId: user.id, unlockedAt: { gte: from, lt: until } }, orderBy: { unlockedAt: 'asc' }, select: { key: true, achievement: { select: { title: true, icon: true, category: true } } } }),
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true, rankKey: true, ranks: { where: { revokedAt: null, achievedAt: { gte: from, lt: until } }, orderBy: { achievedAt: 'asc' }, select: { rankKey: true } } } }),
      this.prisma.gameResult.count({ where: { userId: user.id, dailyDate: { gte: range.from, lte: to } } }),
    ]);
    const recordCount = await this.prisma.recordEntry.count({ where: { userId: user.id, isRecord: true, localDate: { gte: range.from, lte: to }, activity: { deletedAt: null, status: 'accepted' } } });

    return {
      period: key,
      kind: range.kind,
      from: range.from,
      to,
      complete: range.to < today,
      name: character?.name ?? null,
      ...totals(activities as StatActivity[]),
      xp: Math.round(xp._sum.amount ?? 0),
      previous: { period: previousPeriod(key), ...totals(before as StatActivity[]) },
      records: { count: recordCount, top: records },
      achievements: achievements.map((a) => ({ key: a.key, title: a.achievement.title, icon: a.achievement.icon, category: a.achievement.category })),
      ranksEarned: (character?.ranks ?? []).map((r) => ({ key: r.rankKey, name: getRank(r.rankKey)?.name ?? r.rankKey })),
      rank: character ? { key: character.rankKey, name: getRank(character.rankKey)?.name ?? character.rankKey } : null,
      puzzles: dailies,
      months: range.kind === 'year' ? byMonth(activities as StatActivity[], key) : null,
    };
  }

  /**
   * A link to share with a friend who does not have the app yet. It is the
   * athlete's own (…/i/<slug>), so the page can say who invited them, and the
   * message comes back in the athlete's language.
   */
  @Get('me/invite')
  async invite(@CurrentUser() user: AuthUser, @Req() req: Request) {
    const [character, slug, signedUp, profile] = await Promise.all([
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { name: true } }),
      this.inviteSlug(user.id),
      this.prisma.friendInvite.count({ where: { inviterId: user.id } }),
      this.prisma.profile.findUnique({ where: { userId: user.id }, select: { inviteTaps: true } }),
    ]);
    const url = slug ? this.links.friendInviteLink(slug) : this.links.creatorStoreLink('friend');
    const name = character?.name ?? 'me';
    const lang = requestLang(req);
    // The code is in the message too: a store redirect cannot carry it, and a friend types it at sign-up.
    const message = trFor(lang, `Train with me on ${this.links.product}. Search for ${name} once you're in. ${url}`)
      + (slug ? `\n${trFor(lang, `Invite code at sign-up: ${slug.toUpperCase()}`)}` : '');
    // `signedUp`: accounts that used the code (a count, never who). `taps`: people who opened the link.
    return { url, name, message, code: slug ? slug.toUpperCase() : null, signedUp, taps: profile?.inviteTaps ?? 0 };
  }

  /** The athlete's invite slug, made on first use. Null only if the profile is missing. */
  private async inviteSlug(userId: string): Promise<string | null> {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { inviteSlug: true } });
    if (!profile) return null;
    if (profile.inviteSlug) return profile.inviteSlug;
    // Eight letters and digits, no look-alikes: about 2.8 trillion links, so a clash is retried, not expected.
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = Array.from({ length: 8 }, () => SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)]).join('');
      try {
        // Only fills an empty slot, so two taps at once keep the first slug.
        const made = await this.prisma.profile.updateMany({ where: { userId, inviteSlug: null }, data: { inviteSlug: slug } });
        if (made.count === 1) return slug;
        return (await this.prisma.profile.findUnique({ where: { userId }, select: { inviteSlug: true } }))?.inviteSlug ?? null;
      } catch {
        // Unique clash with another athlete's slug: try another.
      }
    }
    return null;
  }

  /** Friends with whom the athlete has done the daily puzzle at least two days running. */
  private async puzzleFriends(userId: string, today: string) {
    const friends = await friendIds(this.prisma, userId);
    if (friends.length === 0) return [];
    const since = addDays(today, -400);
    const rows = await this.prisma.gameResult.findMany({ where: { userId: { in: [userId, ...friends] }, dailyDate: { gte: since } }, select: { userId: true, dailyDate: true } });
    const byUser = new Map<string, string[]>();
    for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r.dailyDate!]);
    const mine = byUser.get(userId) ?? [];
    const streaks = friends
      .map((id) => ({ id, days: sharedStreak(mine, byUser.get(id) ?? [], today) }))
      .filter((s) => s.days >= 2)
      .sort((a, b) => b.days - a.days)
      .slice(0, 5);
    const cards = await cardsFor(this.prisma, streaks.map((s) => s.id));
    return streaks.flatMap((s) => (cards.get(s.id) ? [{ player: cards.get(s.id)!, days: s.days }] : []));
  }
}
