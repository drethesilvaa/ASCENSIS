import { Feature } from '../../common/features.js';
import {
  BENCHMARK_MIN_ASSESSED,
  benchmarkLevel,
  benchmarkShapeMatch,
  bracketForRank,
  CORE_ATTRIBUTES,
  DISCIPLINES,
  editionContent,
  editionCopy,
  getDiscipline,
  LEADERBOARD_METRICS,
  percentile,
  RANK_BRACKETS,
  AGE_BRACKETS,
  ageBracket,
  weekStart,
  addDays,
  type ProgressionResult,
} from '@ascensis/engine';
import { BadRequestException, Controller, Get, NotFoundException, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ProgressionService } from '../progression/progression.service.js';
import { cardsFor, friendIds } from './players.js';
import { EntitlementsService } from '../billing/entitlements.service.js';

const RANKABLE = ['developing', 'established'];
const PAGE = 50;
/**
 * How many rows a board reads. Positions and totals are exact up to this; the
 * list itself still shows the top PAGE plus the athletes around you.
 */
const LIMIT = 20_000;
/** Athletes shown either side of you when you are below the top of the list. */
const NEIGHBOURS = 2;

const query = z.object({
  metric: z.enum(LEADERBOARD_METRICS.map((m) => m.key) as [string, ...string[]]).default('overall_power'),
  universe: z.string().max(40).optional(),
  discipline: z.enum(DISCIPLINES.map((d) => d.key) as [string, ...string[]]).optional(),
  bracket: z.enum(RANK_BRACKETS.map((b) => b.key) as [string, ...string[]]).optional(),
  ageBracket: z.enum(AGE_BRACKETS.map((b) => b.key) as [string, ...string[]]).optional(),
  scope: z.enum(['realm', 'friends', 'guild']).default('realm'),
  /** For the guild scope: which of your guilds. Defaults to the one you joined first. */
  guildId: z.uuid().optional(),
  /** Discipline boards with a belt ladder: only athletes whose current belt is this one. */
  belt: z.string().max(40).optional(),
});

interface Row {
  userId: string;
  value: number;
}

@Controller()
export class LeaderboardsController {
  constructor(
    private readonly entitlements: EntitlementsService,
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
  ) {}

  /**
   * Leaderboards.
   *
   * Capability boards (power) list only athletes whose rating rests on
   * enough evidence, inside one rank bracket, and always use *current*
   * capability. Progress boards (Ascent Rate) compare athletes against their
   * own starting point. The Hall of Legacy recognises lifetime mastery and is
   * kept apart from current standing.
   */
  @Feature('leaderboards')
  @Get('leaderboards')
  async board(@CurrentUser() user: AuthUser, @Query(new ZodPipe(query)) q: z.infer<typeof query>) {
    await this.progression.ensureFresh(user.id);
    const me = await this.prisma.character.findUnique({ where: { userId: user.id } });
    if (!me) throw new NotFoundException('Create your character first.');
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id } });
    const currentYear = new Date().getUTCFullYear();
    const viewerAge = profile.birthYear === null ? null : currentYear - profile.birthYear;
    if (q.ageBracket === 'u18' && (viewerAge === null || viewerAge >= 18)) throw new BadRequestException('The under-18 leaderboard is only available to minors.');
    // Friends, guild and the global board are free; narrowing it down (realm, sport, belt, another
    // bracket, an age group) is Pro. The under-18 board stays free for minors.
    if ((q.universe || q.discipline || q.belt || (q.bracket && q.bracket !== me.bracketKey) || (q.ageBracket && q.ageBracket !== 'u18'))) {
      const defaultUniverse = q.universe ? await this.prisma.universe.findFirst({ where: { key: q.universe, isDefault: true }, select: { key: true } }) : null;
      const filtered = (q.universe && !defaultUniverse) || q.discipline || q.belt || (q.bracket && q.bracket !== me.bracketKey) || (q.ageBracket && q.ageBracket !== 'u18');
      if (filtered) await this.entitlements.assertPro(user, 'leaderboardFilters');
    }
    const metric = LEADERBOARD_METRICS.find((m) => m.key === q.metric)!;
    const selectedAgeBracket = q.ageBracket ? AGE_BRACKETS.find((b) => b.key === q.ageBracket) : null;
    const ageBirthYear = selectedAgeBracket ? { gte: selectedAgeBracket.maxAge === null ? undefined : currentYear - selectedAgeBracket.maxAge, lte: currentYear - selectedAgeBracket.minAge } : undefined;

    const universe = q.universe ? await this.prisma.universe.findFirst({ where: { key: q.universe, active: true } }) : await this.prisma.universe.findFirst({ where: { isDefault: true } });
    if (!universe) throw new NotFoundException('Unknown realm.');
    const universeDisciplines = universe.disciplineKeys as string[] | null;

    // ── who is eligible to appear ──
    let scopeIds: string[] | null = null;
    if (q.scope === 'friends') scopeIds = [...(await friendIds(this.prisma, user.id)), user.id];
    if (q.scope === 'guild') {
      const membership = await this.prisma.guildMember.findFirst({ where: { userId: user.id, ...(q.guildId ? { guildId: q.guildId } : {}) }, orderBy: { joinedAt: 'asc' } });
      if (!membership) throw new BadRequestException(q.guildId ? 'You are not in this guild.' : 'Join a guild to see its leaderboard.');
      scopeIds = (await this.prisma.guildMember.findMany({ where: { guildId: membership.guildId }, select: { userId: true } })).map((m) => m.userId);
    }
    // Brackets apply to realm-wide capability boards; among friends or guild mates everyone is shown.
    const bracket = q.scope === 'realm' && (q.metric === 'overall_power' || q.metric === 'physical_power' || q.metric === 'specialization_power' || q.metric === 'weekly_xp') ? (q.bracket ?? me.bracketKey) : null;

    const profileWhere = { leaderboardVisible: true, ...(ageBirthYear ? { birthYear: ageBirthYear, ageBracketVisible: true } : {}), ...(viewerAge !== null && viewerAge < 18 ? { hideFromMinors: false } : {}) };
    const characterWhere: Prisma.CharacterWhereInput = {
      user: { profile: profileWhere, ...(universeDisciplines ? { specializationRatings: { some: { disciplineKey: { in: universeDisciplines } } } } : {}) },
      ...(scopeIds ? { userId: { in: scopeIds } } : {}),
      ...(bracket ? { bracketKey: bracket } : {}),
    };

    let rows: Row[] = [];
    let disciplineKey: string | null = null;
    let beltKey: string | null = null;
    let note: string | null = null;

    if (q.metric === 'overall_power' || q.metric === 'physical_power') {
      const field = q.metric === 'overall_power' ? 'overallPower' : 'physicalPower';
      const found = await this.prisma.character.findMany({ where: { ...characterWhere, powerConfidence: { in: RANKABLE } }, orderBy: [{ [field]: 'desc' }, { calculatedAt: 'asc' }], take: LIMIT, select: { userId: true, overallPower: true, physicalPower: true } });
      rows = found.map((c) => ({ userId: c.userId, value: c[field] }));
      if (!RANKABLE.includes(me.powerConfidence)) note = 'Your rating is still provisional. Record a few more results and it will be ranked.';
    } else if (q.metric === 'specialization_power' || q.metric === 'legacy_mastery') {
      const mine = await this.prisma.userDiscipline.findFirst({ where: { userId: user.id, ...(universeDisciplines ? { disciplineKey: { in: universeDisciplines } } : {}) }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] });
      disciplineKey = q.discipline ?? mine?.disciplineKey ?? universeDisciplines?.[0] ?? DISCIPLINES[0]!.key;
      if (universeDisciplines && !universeDisciplines.includes(disciplineKey)) throw new BadRequestException('That discipline is not part of this realm.');
      const legacy = q.metric === 'legacy_mastery';
      const ladder = getDiscipline(disciplineKey)?.milestoneLadder;
      if (q.belt && !ladder?.steps.some((st) => st.key === q.belt)) throw new BadRequestException('That belt is not part of this discipline.');
      beltKey = q.belt ?? null;
      const found = await this.prisma.specializationRating.findMany({
        where: {
          disciplineKey,
          ...(legacy ? { masteryHours: { gt: 0 } } : { confidenceLevel: { in: RANKABLE } }),
          user: {
            profile: profileWhere,
            character: legacy ? { isNot: null } : bracket ? { bracketKey: bracket } : { isNot: null },
            ...(beltKey ? { disciplines: { some: { disciplineKey, beltKey } } } : {}),
          },
          ...(scopeIds ? { userId: { in: scopeIds } } : {}),
        },
        orderBy: legacy ? { masteryHours: 'desc' } : { power: 'desc' },
        take: LIMIT,
        select: { userId: true, power: true, masteryHours: true },
      });
      rows = found.map((r) => ({ userId: r.userId, value: legacy ? Math.round(r.masteryHours) : r.power }));
      if (!legacy && !rows.some((r) => r.userId === user.id)) note = `Your ${getDiscipline(disciplineKey)?.name ?? 'discipline'} rating is not ranked yet. It needs more evidence.`;
    } else if (q.metric === 'ascent_rate') {
      const found = await this.prisma.character.findMany({ where: { ...characterWhere, powerConfidence: { in: RANKABLE }, ascentRate: { gt: 0 } }, orderBy: { ascentRate: 'desc' }, take: LIMIT, select: { userId: true, ascentRate: true } });
      rows = found.map((c) => ({ userId: c.userId, value: Math.round(c.ascentRate * 10_000) / 100 }));
      if (!rows.some((r) => r.userId === user.id)) note = 'Ascent Rate compares you with where you stood four weeks ago. It appears once you have a month of history.';
    } else {
      const eligible = (await this.prisma.character.findMany({ where: characterWhere, select: { userId: true }, take: LIMIT })).map((c) => c.userId);
      const since = weekStart(todayFor(profile.utcOffsetMinutes));
      const sums = await this.prisma.xpEntry.groupBy({ by: ['userId'], where: { userId: { in: eligible }, localDate: { gte: since } }, _sum: { amount: true }, orderBy: { _sum: { amount: 'desc' } }, take: LIMIT });
      rows = sums.map((s) => ({ userId: s.userId, value: s._sum.amount ?? 0 })).filter((r) => r.value > 0);
    }

    const myIndex = rows.findIndex((r) => r.userId === user.id);
    // The people just above and below you, so a mid-table athlete sees who to chase.
    const from = Math.max(0, myIndex - NEIGHBOURS);
    const around = myIndex >= 0 ? rows.slice(from, myIndex + NEIGHBOURS + 1).map((r, i) => ({ r, position: from + i + 1 })) : [];
    const ahead = myIndex > 0 ? rows[myIndex - 1]! : null;
    const cards = await cardsFor(this.prisma, [...rows.slice(0, PAGE).map((r) => r.userId), ...around.map((a) => a.r.userId), user.id]);
    const population = rows.map((r) => r.value);
    const thisWeek = weekStart(todayFor(profile.utcOffsetMinutes));
    // The weekly board resets every Monday, so movement on it would mean nothing.
    const movement = myIndex >= 0 && q.metric !== 'weekly_xp'
      ? await this.movement(user.id, [q.metric, universe.key, q.scope, q.scope === 'guild' ? (q.guildId ?? 'first') : '', bracket ?? '', q.ageBracket ?? '', disciplineKey ?? '', beltKey ?? ''].join('|'), thisWeek, myIndex + 1, rows.length, rows[myIndex]!.value)
      : null;
    return {
      metric: { ...metric, unit: q.metric === 'ascent_rate' ? '%' : q.metric === 'weekly_xp' ? 'XP' : q.metric === 'legacy_mastery' ? 'h' : '' },
      universe: { key: universe.key, name: universe.name, tagline: universe.tagline },
      scope: q.scope,
      bracket: bracket ? RANK_BRACKETS.find((b) => b.key === bracket) : null,
      brackets: RANK_BRACKETS,
      ageBracket: selectedAgeBracket,
      ageBrackets: AGE_BRACKETS,
      discipline: disciplineKey ? { key: disciplineKey, name: getDiscipline(disciplineKey)?.name } : null,
      // Belt divisions, as at a tournament: adult belts only, offered on discipline boards with a ladder.
      belt: beltKey,
      belts: disciplineKey ? (getDiscipline(disciplineKey)?.milestoneLadder?.steps.filter((st) => (st.track ?? 'adult') === 'adult').map((st) => ({ key: st.key, name: st.name })) ?? null) : null,
      total: rows.length,
      entries: rows.slice(0, PAGE).map((r, i) => ({ position: i + 1, value: r.value, isMe: r.userId === user.id, player: cards.get(r.userId) })).filter((e) => e.player),
      /** You and up to two athletes either side, for when you are below the listed top. */
      around: around.map(({ r, position }) => ({ position, value: r.value, isMe: r.userId === user.id, player: cards.get(r.userId) })).filter((e) => e.player),
      /** The weekly board resets after this local date (a Sunday). */
      weekEnds: q.metric === 'weekly_xp' ? addDays(thisWeek, 6) : null,
      me: {
        position: myIndex >= 0 ? myIndex + 1 : null,
        value: myIndex >= 0 ? rows[myIndex]!.value : null,
        percentile: myIndex >= 0 ? percentile(rows[myIndex]!.value, population) : null,
        bracket: bracketForRank(me.rankKey),
        ageBracket: ageBracket(profile.birthYear),
        note,
        player: cards.get(user.id),
        /** The athlete one place above you and the gap to them. */
        next: ahead ? { position: myIndex, gap: Math.round((ahead.value - rows[myIndex]!.value) * 100) / 100, player: cards.get(ahead.userId) ?? null } : null,
        /** Places gained (positive) or lost since your first look at this board in an earlier week. */
        movement,
      },
    };
  }

  /**
   * Records where you stand the first time you open a board each week, and
   * returns how far you have moved since the latest earlier week on record.
   * Only your own position is stored, and only you read it back.
   */
  private async movement(userId: string, boardKey: string, week: string, position: number, total: number, value: number): Promise<{ places: number; since: string } | null> {
    await this.prisma.leaderboardSnapshot.createMany({ data: [{ userId, boardKey, weekStart: week, position, total, value }], skipDuplicates: true });
    const before = await this.prisma.leaderboardSnapshot.findFirst({ where: { userId, boardKey, weekStart: { lt: week } }, orderBy: { weekStart: 'desc' }, select: { position: true, weekStart: true } });
    return before ? { places: before.position - position, since: before.weekStart } : null;
  }

  /** Realms (universes): themed competition environments, each with its own boards. */
  @Get('universes')
  async universes(@CurrentUser() user: AuthUser) {
    const [universes, mine, home] = await Promise.all([
      this.prisma.universe.findMany({ where: { active: true }, orderBy: { order: 'asc' } }),
      this.prisma.userDiscipline.findMany({ where: { userId: user.id }, select: { disciplineKey: true } }),
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { universeKey: true } }),
    ]);
    const practised = new Set(mine.map((d) => d.disciplineKey));
    const result = [];
    for (const u of universes) {
      const keys = u.disciplineKeys as string[] | null;
      const population = await this.prisma.character.count({
        where: { user: { profile: { leaderboardVisible: true }, ...(keys ? { specializationRatings: { some: { disciplineKey: { in: keys } } } } : {}) } },
      });
      result.push({
        key: u.key, name: u.name, tagline: u.tagline, description: u.description, palette: u.palette, defaultMetric: u.defaultMetric, isDefault: u.isDefault,
        disciplines: keys?.map((k) => ({ key: k, name: getDiscipline(k)?.name ?? k })) ?? null,
        member: !keys || keys.some((k) => practised.has(k)),
        isHome: home?.universeKey === u.key,
        population,
      });
    }
    return { universes: result };
  }

  /**
   * Benchmarks (elite archetypes and a club-level reference). The comparison uses the athlete's
   * current core attributes; unassessed attributes are reported as such
   * rather than as zero.
   */
  @Get('heroes')
  async heroes(@CurrentUser() user: AuthUser) {
    const [heroes, character] = await Promise.all([
      this.prisma.hero.findMany({ where: { active: true }, orderBy: { order: 'asc' } }),
      this.prisma.character.findUnique({ where: { userId: user.id }, select: { snapshot: true } }),
    ]);
    const result = character?.snapshot as unknown as ProgressionResult | null;
    const mine = new Map((result?.attributes ?? []).filter((a) => a.layer === 'core').map((a) => [a.key, a]));

    const defs = new Map(editionContent().heroes.map((d) => [d.key, d]));

    const view = heroes.map((h) => {
      const benchmark = h.attributes as Record<string, number>;
      const def = defs.get(h.key);
      const comparison = CORE_ATTRIBUTES.map((attr) => {
        const a = mine.get(attr.key);
        const hero = benchmark[attr.key] ?? 0;
        return { key: attr.key, name: attr.name, hero, you: a?.current ?? null, confidenceLevel: a?.confidenceLevel ?? 'none', ratio: a?.current != null && hero > 0 ? Math.round((a.current / hero) * 100) / 100 : null };
      });
      // Shape (are you built like them?) and level (how far toward their numbers) are separate answers.
      const pairs = comparison.map((c) => ({ you: c.you, benchmark: c.hero }));
      return {
        key: h.key, name: h.name, epithet: h.epithet, archetype: h.archetype, raceKey: h.raceKey, classKey: h.classKey, rankKey: h.rankKey, lore: h.lore, quote: h.quote,
        disciplineKey: h.disciplineKey, palette: h.palette, art: h.art, comparison,
        resemblance: benchmarkShapeMatch(pairs),
        progress: benchmarkLevel(pairs),
        assessed: comparison.filter((c) => c.you !== null).length,
        tier: def?.tier ?? 'elite',
        anchors: def?.anchors ?? [],
      };
    });
    // "Most like you" is about elite archetypes; the club benchmark is a level reference, not a shape.
    const ranked = view.filter((v) => v.resemblance !== null && v.tier === 'elite').sort((a, b) => b.resemblance! - a.resemblance!);
    return {
      heroes: view,
      closest: ranked[0]?.key ?? null,
      minAssessed: BENCHMARK_MIN_ASSESSED,
      notice: editionCopy().heroesNotice,
    };
  }
}
