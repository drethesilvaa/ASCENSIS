import { addDays, localDateFor, matchRecord, MATCH_SPORTS, weekStart, type MatchDetails, type ProgressionResult } from '@ascensis/engine';
import { Controller, Get, Param } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { Clock } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ProgressionService } from '../progression/progression.service.js';
import { composeOverview, RECENT_DAYS } from './disciplines-overview.js';

/**
 * The Disciplines overview (app: /disciplines). One call for every path, so the
 * page never fans out per discipline. Additive and read-only.
 */
@Controller('disciplines')
export class DisciplinesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly clock: Clock,
  ) {}

  /**
   * Win/loss record of a match sport (football, basketball, tennis…): results the athlete added to
   * their sessions of it. Other disciplines have none (record: null).
   */
  @Get(':key/record')
  async record(@CurrentUser() user: AuthUser, @Param('key') key: string) {
    const rows = await this.prisma.activity.findMany({
      where: { userId: user.id, deletedAt: null, status: 'accepted', disciplineKey: key, typeKey: { in: [...MATCH_SPORTS] } },
      select: { startedAt: true, metrics: true },
    });
    if (rows.length === 0) return { record: null };
    return { record: matchRecord(rows.map((r) => ({ startedAt: r.startedAt.toISOString(), match: (r.metrics as { match?: MatchDetails | null } | null)?.match ?? null }))) };
  }

  @Get('overview')
  async overview(@CurrentUser() user: AuthUser) {
    const userId = user.id;
    await this.progression.ensureFresh(userId);
    const now = this.clock.now();
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId }, select: { utcOffsetMinutes: true, removedDisciplines: true } });
    const today = localDateFor(now, profile.utcOffsetMinutes);
    // One day of slack either side of the window: the composer applies the exact local-day rules.
    const windowStart = addDays(today, -RECENT_DAYS - 1);
    const monday = weekStart(today);
    const windowFrom = new Date(`${windowStart}T00:00:00Z`);
    const [character, enrollments, milestones, windowSnapshots, baseline, activities, weekCounts] = await Promise.all([
      this.prisma.character.findUnique({ where: { userId }, select: { snapshot: true } }),
      this.prisma.userDiscipline.findMany({ where: { userId }, select: { disciplineKey: true, isPrimary: true, createdAt: true } }),
      this.prisma.milestone.findMany({ where: { userId, deletedAt: null }, select: { id: true, disciplineKey: true, kind: true, label: true, achievedAt: true } }),
      this.prisma.powerSnapshot.findMany({ where: { userId, createdAt: { gte: windowFrom } }, orderBy: { createdAt: 'asc' }, select: { createdAt: true, specializations: true } }),
      // The value before the window, so a change recorded by the window's first snapshot still counts.
      this.prisma.powerSnapshot.findFirst({ where: { userId, createdAt: { lt: windowFrom } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true, specializations: true } }),
      // Recent activity for the detail view: up to five per discipline (the composer trims), from the last 31 days.
      this.prisma.$queryRaw<{ id: string; disciplineKey: string; typeKey: string; localDate: string; startedAt: Date }[]>`
        SELECT id, "disciplineKey", "typeKey", "localDate", "startedAt" FROM (
          SELECT id, "disciplineKey", "typeKey", "localDate", "startedAt",
                 row_number() OVER (PARTITION BY "disciplineKey" ORDER BY "startedAt" DESC) AS n
          FROM "Activity"
          WHERE "userId" = ${userId}::uuid AND "deletedAt" IS NULL AND status = 'accepted' AND "disciplineKey" IS NOT NULL AND "localDate" >= ${windowStart}
        ) t WHERE n <= 5`,
      // Sessions this week, counted in the database, so no cap can undercount them.
      this.prisma.activity.groupBy({
        by: ['disciplineKey'],
        where: { userId, deletedAt: null, status: 'accepted', disciplineKey: { not: null }, localDate: { gte: monday, lte: addDays(monday, 6) } },
        _count: { _all: true },
      }),
    ]);
    const result = character?.snapshot as unknown as ProgressionResult | null | undefined;
    return composeOverview({
      now,
      utcOffsetMinutes: profile.utcOffsetMinutes,
      enrollments,
      removedDisciplines: (profile.removedDisciplines ?? {}) as Record<string, string>,
      specializations: result?.power.specializations ?? [],
      mastery: result?.disciplineMastery ?? [],
      attributes: (result?.attributes ?? []).filter((a) => a.layer === 'specialization').map((a) => ({ key: a.key, name: a.name, disciplineKey: a.disciplineKey, current: a.current })),
      milestones,
      powerSnapshots: baseline ? [baseline, ...windowSnapshots] : windowSnapshots,
      activities,
      sessionsThisWeek: Object.fromEntries(weekCounts.map((c) => [c.disciplineKey!, c._count._all])),
    });
  }
}
