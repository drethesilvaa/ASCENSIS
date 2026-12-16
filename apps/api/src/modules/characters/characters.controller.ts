import {
  canEvolve,
  CLASSES,
  DEFAULT_APPEARANCE,
  getClass,
  getRace,
  RECRUITER_TROPHIES,
  recruiterTier,
  getRank,
  invalidAppearanceFields,
  isProfileBanner,
  normalizeAppearance,
  RACES,
  type Appearance,
  type ProgressionResult,
} from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ProgressionService } from '../progression/progression.service.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { trimCharacterHistoryForFree } from '../billing/pro-trim.js';

const name = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters.')
  .max(24, 'Use at most 24 characters.')
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} '-]*$/u, 'Use letters, numbers, spaces, apostrophes and hyphens.');

const appearance = z.object({
  presentation: z.string(), build: z.string(), skinTone: z.string(), hairStyle: z.string(), hairColor: z.string(), eyeColor: z.string(), outfit: z.string(), accentColor: z.string(), sigil: z.string(),
});

const createSchema = z.object({ name, appearance: appearance.partial().default({}), universeKey: z.string().max(40).optional() });
const updateSchema = z.object({ name: name.optional(), appearance: appearance.partial().optional(), title: z.string().max(60).nullish(), featuredBadge: z.enum(['profile', 'class', 'recruiter', 'trophy']).optional(), bannerKey: z.string().max(40).nullish(), universeKey: z.string().max(40).optional() });
const classSchema = z.object({ classKey: z.string().max(40) });
const evolveSchema = z.object({ raceKey: z.string().max(40) });

function resolveAppearance(base: Appearance, patch: Partial<Appearance>): Appearance {
  const merged = normalizeAppearance({ ...normalizeAppearance(base), ...patch });
  const invalid = invalidAppearanceFields(merged);
  if (invalid.length > 0) throw new BadRequestException({ message: 'Some appearance options are not available.', issues: invalid.map((field) => ({ field: `appearance.${field}`, message: 'Unknown option.', severity: 'error', code: 'invalid_option' })) });
  return merged;
}

@Controller('character')
export class CharactersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly entitlements: EntitlementsService,
  ) {}

  /** Every athlete begins as a human. Power, rank and level come from the engine, never from this request. */
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    if (!profile.onboardedAt) throw new ConflictException('Finish setting up your profile first.');
    if (await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true } })) throw new ConflictException('You already have a character.');
    if (body.universeKey && !(await this.prisma.universe.findFirst({ where: { key: body.universeKey, active: true } }))) throw new BadRequestException('Unknown realm.');

    await this.prisma.character.create({
      data: {
        userId: user.id,
        name: body.name,
        appearance: resolveAppearance(DEFAULT_APPEARANCE, body.appearance) as unknown as Prisma.InputJsonValue,
        ...(body.universeKey ? { universeKey: body.universeKey } : {}),
      },
    });
    await this.progression.recalculate(user.id, { type: 'character_created' });
    return this.get(user);
  }

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const character = await this.prisma.character.findUnique({ where: { userId: user.id } });
    if (!character) throw new NotFoundException('You have not created a character yet.');
    const { snapshot, ...fields } = character;
    const result = snapshot as unknown as ProgressionResult | null;
    return {
      ...fields,
      race: getRace(character.raceKey),
      rank: getRank(character.rankKey),
      class: character.classKey ? getClass(character.classKey) : null,
      level: result?.level ?? null,
      classes: result?.classes ?? [],
      evolutions: result?.evolutions ?? [],
    };
  }

  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>) {
    const character = await this.prisma.character.findUnique({ where: { userId: user.id } });
    if (!character) throw new NotFoundException('You have not created a character yet.');

    const data: Prisma.CharacterUpdateInput = {};
    if (body.name) data.name = body.name;
    if (body.appearance) data.appearance = resolveAppearance(character.appearance as unknown as Appearance, body.appearance) as unknown as Prisma.InputJsonValue;
    if (body.universeKey) {
      if (!(await this.prisma.universe.findFirst({ where: { key: body.universeKey, active: true } }))) throw new BadRequestException('Unknown realm.');
      data.universeKey = body.universeKey;
    }
    if (body.featuredBadge) {
      if (body.featuredBadge === 'class' && !character.classKey) throw new BadRequestException('Choose a class before showing its badge.');
      if (body.featuredBadge === 'recruiter') {
        const earned = await this.prisma.userAchievement.findMany({ where: { userId: user.id, key: { in: [...RECRUITER_TROPHIES] } }, select: { key: true } });
        if (recruiterTier(earned.map((a) => a.key)) === 0) throw new BadRequestException('Invite a friend who finishes setup to earn the recruiter badge.');
      }
      if (body.featuredBadge === 'trophy' && !(await this.prisma.userAchievement.findFirst({ where: { userId: user.id, key: { startsWith: 'sig_' } }, select: { key: true } }))) {
        throw new BadRequestException('Earn a sport trophy to show it as your badge.');
      }
      data.featuredBadge = body.featuredBadge;
    }
    if (body.bannerKey !== undefined) {
      // Only the sport photos the app ships; null goes back to following the main sport.
      if (body.bannerKey !== null && !isProfileBanner(body.bannerKey)) throw new BadRequestException('That banner is not available.');
      data.bannerKey = body.bannerKey;
    }
    if (body.title !== undefined) {
      // A title must have been earned: a rank held, or an achievement unlocked.
      if (body.title !== null) {
        const [ranks, achievements] = await Promise.all([
          this.prisma.rankHistory.findMany({ where: { characterId: character.id, revokedAt: null }, select: { rankKey: true } }),
          this.prisma.userAchievement.findMany({ where: { userId: user.id }, include: { achievement: { select: { title: true } } } }),
        ]);
        const earned = new Set([...ranks.map((r) => getRank(r.rankKey)?.name), ...achievements.map((a) => a.achievement.title), getRank('dormant')?.name]);
        if (!earned.has(body.title)) throw new BadRequestException('You have not earned that title.');
      }
      data.title = body.title;
    }
    await this.prisma.character.update({ where: { userId: user.id }, data });
    return this.get(user);
  }

  /** Titles the character may wear. */
  @Get('titles')
  async titles(@CurrentUser() user: AuthUser) {
    const character = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true, title: true } });
    if (!character) throw new NotFoundException('You have not created a character yet.');
    const [ranks, achievements] = await Promise.all([
      this.prisma.rankHistory.findMany({ where: { characterId: character.id, revokedAt: null }, orderBy: { tier: 'asc' } }),
      this.prisma.userAchievement.findMany({ where: { userId: user.id }, include: { achievement: { select: { title: true } } }, orderBy: { unlockedAt: 'asc' } }),
    ]);
    return {
      current: character.title,
      titles: [
        { title: getRank('dormant')!.name, source: 'rank' },
        ...ranks.map((r) => ({ title: getRank(r.rankKey)?.name ?? r.rankKey, source: 'rank' })),
        ...achievements.map((a) => ({ title: a.achievement.title, source: 'achievement' })),
      ],
    };
  }

  /** Take a class the athlete's measured attributes have unlocked. */
  @Post('class')
  async chooseClass(@CurrentUser() user: AuthUser, @Body(new ZodPipe(classSchema)) body: z.infer<typeof classSchema>) {
    const character = await this.prisma.character.findUnique({ where: { userId: user.id } });
    if (!character) throw new NotFoundException('You have not created a character yet.');
    if (!CLASSES.some((c) => c.key === body.classKey)) throw new NotFoundException('Unknown class.');
    await this.progression.ensureFresh(user.id);
    const result = (await this.prisma.character.findUniqueOrThrow({ where: { userId: user.id } })).snapshot as unknown as ProgressionResult;
    const affinity = result.classes.find((c) => c.classKey === body.classKey);
    if (!affinity?.unlocked) throw new ConflictException('Your attributes have not unlocked this class yet.');
    if (character.classKey === body.classKey) return this.get(user);

    await this.prisma.$transaction([
      this.prisma.classHistory.updateMany({ where: { characterId: character.id, endedAt: null }, data: { endedAt: new Date() } }),
      this.prisma.classHistory.create({ data: { characterId: character.id, classKey: body.classKey, affinity: affinity.affinity } }),
      this.prisma.character.update({ where: { userId: user.id }, data: { classKey: body.classKey } }),
      this.prisma.progressionEvent.create({ data: { userId: user.id, type: 'class_chosen', payload: { classKey: body.classKey, name: affinity.name } } }),
    ]);
    return this.get(user);
  }

  /** Evolve into a form whose requirements the engine confirms are met. */
  @Post('evolve')
  async evolve(@CurrentUser() user: AuthUser, @Body(new ZodPipe(evolveSchema)) body: z.infer<typeof evolveSchema>) {
    const target = RACES.find((r) => r.key === body.raceKey);
    if (!target) throw new NotFoundException('Unknown form.');

    // Recalculate first so eligibility is judged on current data, not on a cached snapshot.
    const outcome = await this.progression.recalculate(user.id, { type: 'evolution_check' });
    const character = await this.prisma.character.findUniqueOrThrow({ where: { userId: user.id } });
    const result = outcome.result;
    const core = result.attributes.filter((a) => a.layer === 'core');
    const facts = {
      level: result.level.level,
      rankIndex: result.rank.rankIndex,
      coreAttributes: core,
      bestSpecializationPower: Math.max(0, ...result.power.specializations.map((s) => s.power)),
      maxDisciplineMasteryHours: result.disciplineMastery[0]?.hours ?? 0,
      lifestyleIndex: result.power.lifestyleIndex,
    };
    const option = result.evolutions.find((e) => e.raceKey === body.raceKey);
    const decision = canEvolve(character.raceKey, body.raceKey, facts, character.lastEvolvedAt?.toISOString() ?? null, new Date().toISOString());
    if (!decision.allowed || !option?.eligible) throw new ConflictException(decision.reason ?? 'The requirements for this form are not met.');

    const event = { fromRaceKey: character.raceKey, toRaceKey: target.key, name: target.name, aspect: target.aspect, tagline: target.tagline, lore: target.lore, palette: target.palette, reattunement: decision.reattunement };
    await this.prisma.$transaction([
      // The previous form stays in the history forever.
      this.prisma.evolutionHistory.create({
        data: {
          characterId: character.id,
          fromRaceKey: character.raceKey,
          toRaceKey: target.key,
          reattunement: decision.reattunement,
          snapshot: JSON.parse(JSON.stringify({ requirements: option.requirements, overallPower: result.power.overall, rankKey: result.rank.rankKey, level: result.level.level })) as Prisma.InputJsonValue,
        },
      }),
      this.prisma.character.update({ where: { userId: user.id }, data: { raceKey: target.key, lastEvolvedAt: new Date() } }),
      this.prisma.progressionEvent.create({ data: { userId: user.id, type: 'evolved', payload: event as unknown as Prisma.InputJsonValue } }),
    ]);
    // New form → new evolution options and possibly achievements.
    const after = await this.progression.recalculate(user.id, { type: 'evolved', ref: target.key });
    return { character: await this.get(user), event, events: after.events };
  }

  /** Forms, ranks and classes ever held. Nothing here is ever deleted. */
  @Get('history')
  async history(@CurrentUser() user: AuthUser) {
    const character = await this.prisma.character.findUnique({ where: { userId: user.id }, select: { id: true, createdAt: true } });
    if (!character) throw new NotFoundException('You have not created a character yet.');
    const [evolutions, ranks, classes] = await Promise.all([
      this.prisma.evolutionHistory.findMany({ where: { characterId: character.id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.rankHistory.findMany({ where: { characterId: character.id }, orderBy: { tier: 'asc' } }),
      this.prisma.classHistory.findMany({ where: { characterId: character.id }, orderBy: { selectedAt: 'asc' } }),
    ]);
    // Free accounts: what's still current plus the last 60 days; older, finished entries are Pro.
    const window = await this.entitlements.historyWindow(user);
    const kept = window ? trimCharacterHistoryForFree({ evolutions, ranks, classes }, window.since) : { evolutions, ranks, classes };
    return {
      createdAt: character.createdAt,
      historyFloor: window?.floor ?? null,
      evolutions: kept.evolutions.map((e) => ({ ...e, from: getRace(e.fromRaceKey)?.name, to: getRace(e.toRaceKey)?.name })),
      ranks: kept.ranks.map((r) => ({ ...r, name: getRank(r.rankKey)?.name })),
      classes: kept.classes.map((c) => ({ ...c, name: getClass(c.classKey)?.name })),
    };
  }
}
