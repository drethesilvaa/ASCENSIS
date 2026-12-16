import {
  assessmentTypesForIndicator,
  CORE_ATTRIBUTES,
  getAssessmentType,
  LIFESTYLE_ATTRIBUTES,
  MIND_ATTRIBUTES,
  RANKS,
  SPECIALIZATION_ATTRIBUTES,
  type ProgressionResult,
} from '@ascensis/engine';
import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { ProgressionService } from './progression.service.js';
import { ageGradedFor } from './age-grade.js';
import { xpDayFor } from './xp-day.js';
import { EntitlementsService, proLimitReached } from '../billing/entitlements.service.js';
import { trimClassesForFree, trimEvolutionPathForFree } from '../billing/pro-trim.js';

const ALL_ATTRIBUTES = [...CORE_ATTRIBUTES, ...SPECIALIZATION_ATTRIBUTES];
const attributeKeys = new Set<string>([...ALL_ATTRIBUTES.map((a) => a.key), ...LIFESTYLE_ATTRIBUTES.map((a) => a.key), ...MIND_ATTRIBUTES.map((a) => a.key)]);

const limitQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) });
const xpQuery = z.object({ days: z.coerce.number().int().min(1).max(90).default(14) });
const seenSchema = z.object({ ids: z.array(z.uuid()).min(1).max(200) });
const reassessSchema = z.object({ attributeKey: z.string().max(80) });

@Controller('progression')
export class ProgressionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly progression: ProgressionService,
  ) {}

  private async snapshot(userId: string) {
    await this.progression.ensureFresh(userId);
    const character = await this.prisma.character.findUnique({ where: { userId } });
    if (!character?.snapshot) throw new NotFoundException('Create your character first.');
    return { character, result: character.snapshot as unknown as ProgressionResult };
  }

  /** Everything the dashboard and character screens need, in one call. */
  @Get()
  async overview(@CurrentUser() user: AuthUser) {
    const { character, result } = await this.snapshot(user.id);
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const today = todayFor(profile.utcOffsetMinutes);
    const xpToday = await this.prisma.xpEntry.aggregate({ where: { userId: user.id, localDate: today }, _sum: { amount: true } });
    const unseenEvents = await this.prisma.progressionEvent.count({ where: { userId: user.id, seenAt: null } });
    const xpDay = await xpDayFor(this.prisma, user.id, today);
    const { snapshot: _snapshot, ...characterFields } = character;
    // Free accounts (while Pro is on sale): every class's full path and the whole profile tree are Pro.
    const free = await this.entitlements.limited(user);
    return {
      character: characterFields,
      today,
      xpToday: xpToday._sum.amount ?? 0,
      xpDay,
      unseenEvents,
      level: result.level,
      power: result.power,
      rank: result.rank,
      potential: result.potential,
      attributes: result.attributes.filter((a) => a.layer !== 'specialization' || a.current !== null || result.power.specializations.some((s) => s.disciplineKey === a.disciplineKey)),
      classes: free ? trimClassesForFree(result.classes, character.classKey) : result.classes,
      evolutions: result.evolutions,
      evolutionPath: free ? trimEvolutionPathForFree(result.evolutionPath ?? []) : (result.evolutionPath ?? []),
      reassessments: result.reassessments,
      rediscovery: result.rediscovery.filter((r) => r.active),
      disciplineMastery: result.disciplineMastery,
      engineVersion: result.engineVersion,
      evaluatedAt: result.evaluatedAt,
    };
  }

  /** One attribute: current / peak / mastery, the evidence behind it, and its history. */
  @Get('attributes/:key')
  async attribute(@CurrentUser() user: AuthUser, @Param('key') key: string) {
    if (!attributeKeys.has(key)) throw new NotFoundException('Unknown attribute.');
    const { result } = await this.snapshot(user.id);
    const attribute = result.attributes.find((a) => a.key === key);
    if (!attribute) throw new NotFoundException('Unknown attribute.');

    // Free accounts: the chart covers the last 60 days. Older points stay saved and come back with Pro.
    const window = await this.entitlements.historyWindow(user);
    const typeKeys = [...new Set(attribute.indicators.flatMap((i) => assessmentTypesForIndicator(i.key).map((t) => t.key)))];
    const [evidence, history] = await Promise.all([
      typeKeys.length
        ? this.prisma.assessment.findMany({ where: { userId: user.id, deletedAt: null, typeKey: { in: typeKeys } }, orderBy: { measuredAt: 'desc' }, take: 60 })
        : Promise.resolve([]),
      // The latest 200, oldest first: the chart shows recent history, not the first 200 points ever recorded.
      this.prisma.attributeSnapshot.findMany({ where: { userId: user.id, attributeKey: key, ...(window ? { createdAt: { gte: window.since } } : {}) }, orderBy: { createdAt: 'desc' }, take: 200 }).then((rows) => rows.reverse()),
    ]);
    const used = new Set(attribute.indicators.flatMap((i) => i.evidenceIds));
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    return {
      attribute,
      definition: ALL_ATTRIBUTES.find((a) => a.key === key) ?? LIFESTYLE_ATTRIBUTES.find((a) => a.key === key) ?? MIND_ATTRIBUTES.find((a) => a.key === key),
      assessmentTypes: typeKeys.map((k) => getAssessmentType(k)).filter(Boolean),
      evidence: evidence.map((e) => ({ ...e, usedForCurrent: used.has(e.id), typeName: getAssessmentType(e.typeKey)?.name ?? e.typeKey, ageGraded: ageGradedFor(profile, e) })),
      history,
      historyFloor: window?.floor ?? null,
      reassessment: result.reassessments.find((r) => r.attributeKey === key) ?? null,
    };
  }

  /** Power: the full breakdown, its history and the rank ladder. */
  @Get('power')
  async power(@CurrentUser() user: AuthUser) {
    const { character, result } = await this.snapshot(user.id);
    const window = await this.entitlements.historyWindow(user);
    const [history, ranks] = await Promise.all([
      this.prisma.powerSnapshot.findMany({ where: { userId: user.id, ...(window ? { createdAt: { gte: window.since } } : {}) }, orderBy: { createdAt: 'desc' }, take: 365, select: { createdAt: true, overall: true, physical: true, rankPower: true, specializations: true } }).then((rows) => rows.reverse()),
      this.prisma.rankHistory.findMany({ where: { characterId: character.id }, orderBy: { tier: 'asc' } }),
    ]);
    return {
      power: result.power,
      rank: result.rank,
      potential: result.potential,
      history,
      historyFloor: window?.floor ?? null,
      ladder: RANKS.map((r) => {
        const earned = ranks.find((h) => h.rankKey === r.key && !h.revokedAt);
        return { ...r, earnedAt: r.tier === 1 ? character.createdAt : (earned?.achievedAt ?? null), current: r.key === result.rank.rankKey };
      }),
      notice: 'Overall Power is an in-game composite of your measured attributes. It is not a universal measure of athletic ability, and it never compares one sport against another.',
    };
  }

  /** Calculation history: why numbers changed. */
  @Get('history')
  async history(@CurrentUser() user: AuthUser, @Query(new ZodPipe(limitQuery)) query: z.infer<typeof limitQuery>) {
    const window = await this.entitlements.historyWindow(user);
    return { runs: await this.prisma.calculationRun.findMany({ where: { userId: user.id, ...(window ? { createdAt: { gte: window.since } } : {}) }, orderBy: { createdAt: 'desc' }, take: query.limit }), historyFloor: window?.floor ?? null };
  }

  @Get('events')
  async events(@CurrentUser() user: AuthUser, @Query(new ZodPipe(z.object({ unseen: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) }))) query: { unseen?: string; limit: number }) {
    // Unseen events (the celebration queue) are never cut; the log is.
    const window = query.unseen === 'true' ? null : await this.entitlements.historyWindow(user);
    return {
      historyFloor: window?.floor ?? null,
      events: await this.prisma.progressionEvent.findMany({
        where: { userId: user.id, ...(query.unseen === 'true' ? { seenAt: null } : {}), ...(window ? { createdAt: { gte: window.since } } : {}) },
        orderBy: { createdAt: query.unseen === 'true' ? 'asc' : 'desc' },
        take: query.limit,
      }),
    };
  }

  @HttpCode(204)
  @Post('events/seen')
  async markSeen(@CurrentUser() user: AuthUser, @Body(new ZodPipe(seenSchema)) body: z.infer<typeof seenSchema>): Promise<void> {
    await this.prisma.progressionEvent.updateMany({ where: { userId: user.id, id: { in: body.ids }, seenAt: null }, data: { seenAt: new Date() } });
  }

  /** XP ledger for the last N days, with per-day totals. */
  @Get('xp')
  async xp(@CurrentUser() user: AuthUser, @Query(new ZodPipe(xpQuery)) query: z.infer<typeof xpQuery>) {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const window = await this.entitlements.historyWindow(user);
    let from = todayFor(profile.utcOffsetMinutes, new Date(Date.now() - (query.days - 1) * 86_400_000));
    if (window && from < window.floor) from = window.floor;
    const entries = await this.prisma.xpEntry.findMany({ where: { userId: user.id, localDate: { gte: from } }, orderBy: [{ localDate: 'desc' }, { createdAt: 'desc' }] });
    const days = new Map<string, number>();
    for (const e of entries) days.set(e.localDate, (days.get(e.localDate) ?? 0) + e.amount);
    return { entries, days: [...days].map(([date, total]) => ({ date, total })) };
  }

  @Get('records')
  async records(@CurrentUser() user: AuthUser) {
    const entries = await this.prisma.recordEntry.findMany({
      where: { userId: user.id, activity: { deletedAt: null, status: 'accepted' } },
      orderBy: { achievedAt: 'desc' },
      take: 500,
    });
    const best = new Map<string, (typeof entries)[number]>();
    for (const e of entries) {
      const b = best.get(e.key);
      if (!b || (e.better === 'higher' ? e.value > b.value : e.value < b.value)) best.set(e.key, e);
    }
    // Current bests are always free; the dated list of PRs is history.
    const window = await this.entitlements.historyWindow(user);
    const recent = entries.filter((e) => e.isRecord && (!window || e.achievedAt >= window.since)).slice(0, 30);
    return { bests: [...best.values()].sort((a, b) => a.label.localeCompare(b.label)), recent, historyFloor: window?.floor ?? null };
  }

  /** Ask to reassess an attribute. The value is kept; a prompt is added until new evidence arrives. */
  @Post('reassessments')
  async requestReassessment(@CurrentUser() user: AuthUser, @Body(new ZodPipe(reassessSchema)) body: z.infer<typeof reassessSchema>) {
    if (!ALL_ATTRIBUTES.some((a) => a.key === body.attributeKey)) throw new NotFoundException('Unknown attribute.');
    await this.prisma.reassessmentRequest.upsert({
      where: { userId_attributeKey: { userId: user.id, attributeKey: body.attributeKey } },
      create: { userId: user.id, attributeKey: body.attributeKey },
      update: { createdAt: new Date() },
    });
    const outcome = await this.progression.recalculate(user.id, { type: 'reassessment_requested', ref: body.attributeKey });
    return { reassessments: outcome.result.reassessments };
  }

  @HttpCode(204)
  @Delete('reassessments/:key')
  async cancelReassessment(@CurrentUser() user: AuthUser, @Param('key') key: string): Promise<void> {
    await this.prisma.reassessmentRequest.deleteMany({ where: { userId: user.id, attributeKey: key } });
    await this.progression.recalculate(user.id, { type: 'reassessment_cancelled', ref: key });
  }
}
