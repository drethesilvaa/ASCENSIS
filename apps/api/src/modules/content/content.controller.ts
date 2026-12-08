import { editionCopy, getRace, getRank, questSafetyIssues, type LoreUnlock, type QuestDefinition } from '@ascensis/engine';
import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { objectiveSchema } from '../social/challenges.controller.js';
import { ProgressionService } from '../progression/progression.service.js';

const key = z.string().regex(/^[a-z0-9_]{3,60}$/, 'Use lowercase letters, digits and underscores.');
const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

const questObjective = z.union([
  objectiveSchema,
  z.object({ kind: z.literal('sleep_regularity'), maxBedtimeStdMin: z.number().min(15).max(180), minNights: z.number().int().min(3).max(31) }),
  z.object({ kind: z.literal('assessment_completed'), typeKeys: z.array(z.string().max(60)).max(20).optional(), target: z.number().int().min(1).max(31) }),
  z.object({ kind: z.literal('personal_record'), recordKeyPrefix: z.string().max(60).optional(), target: z.number().int().min(1).max(31) }),
  z.object({ kind: z.literal('step_days'), steps: z.number().int().min(1000).max(30000), target: z.number().int().min(1).max(31) }),
]);

const questSchema = z.object({
  category: z.enum(['daily', 'weekly', 'monthly', 'milestone', 'event', 'friends', 'guild', 'community', 'gentle']),
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(3).max(300),
  lore: z.string().trim().max(500).nullish(),
  objective: questObjective,
  reward: z.object({ xp: z.number().int().min(0).max(1000), achievementKey: z.string().max(60).optional() }),
  minLevel: z.number().int().min(1).max(100).default(1),
  disciplineKey: z.string().max(40).nullish(),
  rediscoveryOnly: z.boolean().default(false),
  startsOn: z.iso.date().nullish(),
  endsOn: z.iso.date().nullish(),
  active: z.boolean().default(true),
});

const loreSchema = z.object({
  kind: z.enum(['chapter', 'codex', 'character', 'event']),
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(120).nullish(),
  body: z.string().trim().min(1).max(20_000),
  order: z.number().int().min(0).max(100_000).default(0),
  unlock: z.object({ minLevel: z.number().int().min(1).max(100).optional(), minRankTier: z.number().int().min(1).max(10).optional(), minEvolutionStage: z.number().int().min(0).max(3).optional() }).nullish(),
  active: z.boolean().default(true),
});

const palette = z.object({ primary: z.string().regex(/^#[0-9a-fA-F]{6}$/), secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/) });

const heroSchema = z.object({
  name: z.string().trim().min(2).max(60),
  epithet: z.string().trim().max(80),
  archetype: z.string().trim().max(120),
  raceKey: z.string().max(40),
  classKey: z.string().max(40),
  rankKey: z.string().max(40),
  lore: z.string().trim().max(4000),
  quote: z.string().trim().max(400),
  attributes: z.record(z.string(), z.number().min(0).max(100)),
  disciplineKey: z.string().max(40).nullish(),
  palette,
  art: z.record(z.string(), z.string().max(300)).nullish(),
  order: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
});

const universeSchema = z.object({
  name: z.string().trim().min(2).max(60),
  tagline: z.string().trim().max(120),
  description: z.string().trim().max(1000),
  disciplineKeys: z.array(z.string().max(40)).max(20).nullish(),
  defaultMetric: z.string().max(40),
  palette,
  order: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
});

/**
 * World content: readable by every athlete, managed by staff.
 *
 * Quests, lore, heroes and realms live in the database, so new chapters,
 * events and characters ship without an app release. Every quest written
 * here passes the same safety guardrails as the built-in ones.
 */
@Controller()
export class ContentController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
  ) {}

  /** The codex. Locked entries are listed by title only, so the athlete can see what is ahead. */
  @Get('lore')
  async lore(@CurrentUser() user: AuthUser) {
    const [entries, character] = await Promise.all([
      this.prisma.loreEntry.findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { key: 'asc' }] }),
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { level: true, rankTier: true, raceKey: true } }),
    ]);
    const level = character?.level ?? 1;
    const tier = character?.rankTier ?? 1;
    const stage = getRace(character?.raceKey ?? 'human')?.stage ?? 0;
    return {
      entries: entries.map((e) => {
        const unlock = (e.unlock ?? {}) as LoreUnlock;
        const missing: string[] = [];
        if (unlock.minLevel && level < unlock.minLevel) missing.push(`Reach level ${unlock.minLevel}`);
        if (unlock.minRankTier && tier < unlock.minRankTier) missing.push(`Earn the rank of ${getRankName(unlock.minRankTier)}`);
        if (unlock.minEvolutionStage && stage < unlock.minEvolutionStage) missing.push(editionCopy().loreStage(unlock.minEvolutionStage));
        const locked = missing.length > 0;
        return { key: e.key, kind: e.kind, title: e.title, subtitle: e.subtitle, order: e.order, locked, requirements: missing, body: locked ? null : e.body };
      }),
    };
  }

  // ───────────────────────── staff ─────────────────────────

  @Roles('ADMIN')
  @Get('admin/quests')
  async quests() {
    return { quests: await this.prisma.questDefinition.findMany({ orderBy: [{ category: 'asc' }, { key: 'asc' }] }) };
  }

  /** Every entry, including retired ones, with full bodies. */
  @Roles('ADMIN')
  @Get('admin/lore')
  async allLore() {
    return { lore: await this.prisma.loreEntry.findMany({ orderBy: [{ order: 'asc' }, { key: 'asc' }] }) };
  }

  @Roles('ADMIN')
  @Get('admin/heroes')
  async allHeroes() {
    return { heroes: await this.prisma.hero.findMany({ orderBy: [{ order: 'asc' }, { key: 'asc' }] }) };
  }

  @Roles('ADMIN')
  @Get('admin/universes')
  async allUniverses() {
    return { universes: await this.prisma.universe.findMany({ orderBy: [{ order: 'asc' }, { key: 'asc' }] }) };
  }

  @Roles('ADMIN')
  @Put('admin/quests/:key')
  async upsertQuest(@Param('key', new ZodPipe(key)) questKey: string, @Body(new ZodPipe(questSchema)) body: z.infer<typeof questSchema>) {
    const probe: QuestDefinition = { key: questKey, category: body.category, title: body.title, description: body.description, objective: body.objective as QuestDefinition['objective'], reward: body.reward };
    const issues = questSafetyIssues(probe);
    if (issues.length > 0) throw new BadRequestException({ message: 'This quest does not pass the safety guardrails.', issues, code: 'unsafe_quest' });
    if (body.reward.achievementKey && !(await this.prisma.achievementDefinition.findUnique({ where: { key: body.reward.achievementKey } }))) throw new BadRequestException('Unknown achievement key.');
    const data = { ...body, lore: body.lore ?? null, disciplineKey: body.disciplineKey ?? null, startsOn: body.startsOn ?? null, endsOn: body.endsOn ?? null, objective: json(body.objective), reward: json(body.reward) };
    const saved = await this.prisma.questDefinition.upsert({ where: { key: questKey }, create: { key: questKey, ...data }, update: data });
    const openInstances = await this.prisma.userQuest.findMany({
      where: { questKey, status: { in: ['active', 'completed'] } },
      select: { userId: true },
      distinct: ['userId'],
    });
    for (const { userId } of openInstances) {
      await this.progression.recalculate(userId, { type: 'quest_definition_updated', ref: questKey });
    }
    return saved;
  }

  @Roles('ADMIN')
  @Put('admin/lore/:key')
  async upsertLore(@Param('key', new ZodPipe(key)) loreKey: string, @Body(new ZodPipe(loreSchema)) body: z.infer<typeof loreSchema>) {
    const data = { ...body, subtitle: body.subtitle ?? null, unlock: body.unlock ? json(body.unlock) : undefined };
    return this.prisma.loreEntry.upsert({ where: { key: loreKey }, create: { key: loreKey, ...data }, update: data });
  }

  @Roles('ADMIN')
  @Put('admin/heroes/:key')
  async upsertHero(@Param('key', new ZodPipe(key)) heroKey: string, @Body(new ZodPipe(heroSchema)) body: z.infer<typeof heroSchema>) {
    const data = { ...body, disciplineKey: body.disciplineKey ?? null, attributes: json(body.attributes), palette: json(body.palette), art: body.art ? json(body.art) : undefined };
    return this.prisma.hero.upsert({ where: { key: heroKey }, create: { key: heroKey, ...data }, update: data });
  }

  @Roles('ADMIN')
  @Put('admin/universes/:key')
  async upsertUniverse(@Param('key', new ZodPipe(key)) universeKey: string, @Body(new ZodPipe(universeSchema)) body: z.infer<typeof universeSchema>) {
    const data = { ...body, disciplineKeys: body.disciplineKeys ? json(body.disciplineKeys) : undefined, palette: json(body.palette) };
    return this.prisma.universe.upsert({ where: { key: universeKey }, create: { key: universeKey, ...data }, update: data });
  }

  /** Retire content without destroying the history that refers to it. */
  @Roles('ADMIN')
  @HttpCode(204)
  @Delete('admin/:kind/:key')
  async retire(@Param('kind') kind: string, @Param('key', new ZodPipe(key)) contentKey: string): Promise<void> {
    const where = { key: contentKey };
    const data = { active: false };
    if (kind === 'quests') await this.prisma.questDefinition.update({ where, data });
    else if (kind === 'lore') await this.prisma.loreEntry.update({ where, data });
    else if (kind === 'heroes') await this.prisma.hero.update({ where, data });
    else if (kind === 'universes') await this.prisma.universe.update({ where, data });
    else throw new NotFoundException();
  }
}

function getRankName(tier: number): string {
  const keys = ['dormant', 'stirring', 'wayfarer', 'ridgewalker', 'cragsworn', 'stormcrest', 'highwarden', 'skyreach', 'zenithbound', 'apex_ascendant'];
  return getRank(keys[tier - 1] ?? 'dormant')?.name ?? 'the next rank';
}
