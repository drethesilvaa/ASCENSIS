import { Feature } from '../../common/features.js';
import {
  addDays,
  checkSudokuMoves,
  checkSudokuSolution,
  dailySeed,
  dailyStreak,
  GAMES,
  GAMES_CONFIG,
  generateSudokuForLevel,
  getGame,
  getGameLevel,
  getMathLevel,
  getSudokuLevel,
  gradeAtLeast,
  gradeSudoku,
  localDateFor,
  MATH_QUESTIONS,
  MATH_SPRINT,
  MIND_ATTRIBUTES,
  MOVE_RULES,
  scoreMathSprint,
  SUDOKU,
  sudokuClues,
  XP_RULES_VERSION,
  type GameDef,
  type SudokuMove,
} from '@ascensis/engine';
import { Body, ConflictException, Controller, Get, NotFoundException, Param, Post, Query, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { Clock, todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { Prisma } from '../../generated/prisma/client.js';
import { ProgressionService } from '../progression/progression.service.js';
import { cardsFor, friendIds } from '../social/players.js';
import { EntitlementsService, proLimitReached, FREE_LIMITS } from '../billing/entitlements.service.js';

const LEVEL = z.enum(['easy', 'medium', 'hard']);
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Fields every game's result carries. */
const played = {
  level: LEVEL,
  /** When the game ended on the device. Absent: now. A result played offline is uploaded later with this set. */
  playedAt: z.iso.datetime({ offset: true }).optional(),
  /** Set when this was the daily puzzle of that date. */
  daily: DATE.optional(),
};

const sudokuSolveSchema = z
  .object({
    ...played,
    /** The board as dealt: 81 characters, "0" for an empty cell. */
    puzzle: z.string().regex(/^[0-9]{81}$/),
    /** The finished board: 81 digits. */
    solution: z.string().regex(/^[1-9]{81}$/),
    /** [cell, digit (0 erases), ms of active play, 1 if from a hint]. The duration is taken from it. */
    moves: z.array(z.array(z.number().int().min(0)).min(3).max(4)).min(1).max(MOVE_RULES.maxMoves).optional(),
    /** Older app versions send only this. */
    durationSeconds: z.number().int().min(0).max(24 * 3600).optional(),
  })
  .refine((b) => b.moves !== undefined || b.durationSeconds !== undefined, { message: 'Send the moves.', path: ['moves'] });

const mathSolveSchema = z.object({
  ...played,
  seed: z.number().int().min(0).max(2 ** 32 - 1),
  /** [value, ms since the start], in question order. */
  answers: z.array(z.tuple([z.number().int(), z.number().int().min(0)])).min(1).max(MATH_QUESTIONS),
});

const boardQuery = z.object({ date: DATE.optional() });

/** A board may carry a few more clues than its level asks for (generation stops when no more can go), never many more. */
const CLUE_SLACK = 6;
/** A device clock may run a little ahead of the server's. */
const CLOCK_SKEW_MS = 5 * 60_000;

const REJECTED: Record<string, string> = {
  malformed: 'This result could not be read.',
  changed_clue: 'A number from the original puzzle was changed.',
  invalid: 'This grid breaks a row, column or box rule.',
  not_unique: 'This puzzle has more than one solution, so it cannot be credited.',
  given_cell: 'The moves change a number from the original puzzle.',
  mismatch: 'The moves do not build this grid.',
  too_many_hints: `A puzzle can use at most ${GAMES_CONFIG.maxHints} hints.`,
  too_fast: 'Solved too quickly to be credited.',
  too_long: 'Answers arrived after the sprint ended.',
};

const reject = (message: string): never => {
  throw new UnprocessableEntityException({ message, code: 'game_rejected' });
};

/** What a checked result is credited as. */
interface Checked {
  game: GameDef;
  levelKey: string;
  puzzle: string;
  durationSeconds: number;
  points: number;
  xp: number;
  score: number | null;
  wrong: number | null;
  hints: number;
  verified: boolean;
  moves: Prisma.InputJsonValue | undefined;
  playedAt: Date;
  daily: string | undefined;
}

@Feature('games')
@Controller('games')
export class GamesController {
  /** Daily Sudoku boards by date: generation takes a few milliseconds, but every daily solve checks one. */
  private readonly dailyBoards = new Map<string, string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly clock: Clock,
    private readonly entitlements: EntitlementsService,
  ) {}

  private dailySudoku(date: string): string {
    let board = this.dailyBoards.get(date);
    if (!board) {
      board = generateSudokuForLevel(SUDOKU.dailyLevel, dailySeed('sudoku', date)).puzzle;
      if (this.dailyBoards.size > 16) this.dailyBoards.delete(this.dailyBoards.keys().next().value!);
      this.dailyBoards.set(date, board);
    }
    return board;
  }

  /** The catalogue with the athlete's traits, bests, today's daily puzzles, streak and today's game XP. */
  @Get()
  async overview(@CurrentUser() user: AuthUser) {
    const userId = user.id;
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId }, select: { utcOffsetMinutes: true } });
    const today = todayFor(profile.utcOffsetMinutes, this.clock.now());
    const since = addDays(today, -(GAMES_CONFIG.windowDays - 1));
    const [byLevel, recent, xpToday, traits, fastest, topScores, dailies] = await Promise.all([
      this.prisma.gameResult.groupBy({ by: ['gameKey', 'level'], where: { userId }, _count: { _all: true }, _sum: { points: true } }),
      this.prisma.gameResult.groupBy({ by: ['gameKey'], where: { userId, localDate: { gte: since } }, _sum: { points: true } }),
      this.prisma.xpEntry.aggregate({ where: { userId, sourceType: 'game', localDate: today }, _sum: { amount: true } }),
      this.prisma.attributeState.findMany({ where: { userId, layer: 'mind' }, select: { attributeKey: true, current: true, peak: true } }),
      // Best times and scores count only checked results played without hints.
      this.prisma.gameResult.groupBy({ by: ['level'], where: { userId, gameKey: 'sudoku', verified: true, hints: 0 }, _min: { durationSeconds: true } }),
      this.prisma.gameResult.groupBy({ by: ['level'], where: { userId, gameKey: 'math', verified: true }, _max: { score: true } }),
      this.prisma.gameResult.findMany({ where: { userId, dailyDate: { not: null } }, select: { gameKey: true, dailyDate: true, durationSeconds: true, score: true, wrong: true, hints: true } }),
    ]);
    const daysPlayed = await this.prisma.gameResult.findMany({ where: { userId, localDate: { gte: since } }, distinct: ['localDate'], select: { localDate: true } });
    // Free accounts: practice games (not the daily) played today against the free limit. Null limit: no limit.
    const practiceLimit = (await this.entitlements.limited(user)) ? FREE_LIMITS.practiceGamesPerDay : null;
    const practiceToday = practiceLimit === null ? 0 : await this.prisma.gameResult.count({ where: { userId, dailyDate: null, localDate: today } });
    const trait = (key: string) => traits.find((t) => t.attributeKey === key);
    const streak = dailyStreak(dailies.map((d) => d.dailyDate!), today);

    return {
      games: GAMES.map((g) => {
        const done = dailies.find((d) => d.gameKey === g.key && d.dailyDate === today);
        return {
          key: g.key,
          kind: g.kind,
          name: g.name,
          description: g.description,
          trait: g.trait,
          seconds: g.kind === 'sprint' ? g.seconds : null,
          levels: (g.levels as readonly { key: string; name: string; points: number; xp: number }[]).map((l) => {
            const row = byLevel.find((r) => r.gameKey === g.key && r.level === l.key);
            return {
              key: l.key,
              name: l.name,
              points: l.points,
              xp: l.xp,
              clues: g.kind === 'puzzle' ? getSudokuLevel(l.key)!.clues : null,
              pass: g.kind === 'sprint' ? getMathLevel(l.key)!.pass : null,
              solved: row?._count._all ?? 0,
              bestSeconds: g.key === 'sudoku' ? (fastest.find((f) => f.level === l.key)?._min.durationSeconds ?? null) : null,
              bestScore: g.key === 'math' ? (topScores.find((f) => f.level === l.key)?._max.score ?? null) : null,
            };
          }),
          totalPoints: byLevel.filter((r) => r.gameKey === g.key).reduce((s, r) => s + (r._sum.points ?? 0), 0),
          windowPoints: recent.find((r) => r.gameKey === g.key)?._sum.points ?? 0,
          daily: {
            date: today,
            level: g.dailyLevel,
            seed: dailySeed(g.key, today),
            done: done ? { durationSeconds: done.durationSeconds, score: done.score, wrong: done.wrong, hints: done.hints } : null,
          },
        };
      }),
      traits: MIND_ATTRIBUTES.map((a) => ({ key: a.key, name: a.name, description: a.description, current: trait(a.key)?.current ?? null, peak: trait(a.key)?.peak ?? null })),
      window: { days: GAMES_CONFIG.windowDays, pointsForFull: GAMES_CONFIG.pointsForFull, daysForFull: GAMES_CONFIG.daysForFull, daysPlayed: daysPlayed.length },
      streak,
      practice: { today: practiceToday, limit: practiceLimit },
      xp: { today: xpToday._sum.amount ?? 0, dailyCap: GAMES_CONFIG.dailyXpCap },
      // Kept for app versions from before the Mind traits.
      focus: { current: trait('focus')?.current ?? null, peak: trait('focus')?.peak ?? null, windowPoints: recent.reduce((s, r) => s + (r._sum.points ?? 0), 0), windowDays: GAMES_CONFIG.windowDays, pointsForFull: GAMES_CONFIG.pointsForFull },
    };
  }

  /**
   * Record a solved Sudoku. The server checks the grid, its grade and the
   * move log; the time comes from the log. Points and XP are never taken
   * from the client.
   */
  @Post('sudoku/solves')
  async solveSudoku(@CurrentUser() user: AuthUser, @Body(new ZodPipe(sudokuSolveSchema)) body: z.infer<typeof sudokuSolveSchema>) {
    const level = getSudokuLevel(body.level) ?? reject('Unknown level.');
    const playedAt = this.playedAt(body.playedAt);
    if (body.daily !== undefined) {
      if (body.level !== SUDOKU.dailyLevel || body.puzzle !== this.dailySudoku(body.daily)) reject('This is not the daily puzzle for that day.');
    } else {
      if ((sudokuClues(body.puzzle) ?? 0) > level.clues + CLUE_SLACK) reject(`This board is too easy for ${level.name}.`);
    }
    const check = checkSudokuSolution(body.puzzle, body.solution);
    if (!check.ok) reject(REJECTED[check.reason]!);
    // The board must need the level's techniques, not just have few enough numbers. App versions from
    // before move logs dealt boards by clue count only, so their (move-less) results keep the old rule.
    if (body.daily === undefined && body.moves !== undefined && !gradeAtLeast(gradeSudoku(body.puzzle), level.grade)) reject(`This board is too easy for ${level.name}.`);

    let durationSeconds: number;
    let hints = 0;
    if (body.moves) {
      const moves = body.moves as unknown as SudokuMove[];
      const m = checkSudokuMoves(body.puzzle, body.solution, moves);
      if (!m.ok) reject(REJECTED[m.reason]!);
      ({ durationSeconds, hints } = m as Extract<typeof m, { ok: true }>);
    } else {
      durationSeconds = body.durationSeconds!;
      if (durationSeconds < GAMES_CONFIG.minSolveSeconds) reject(REJECTED.too_fast!);
    }

    return this.credit(user, {
      game: SUDOKU,
      levelKey: level.key,
      puzzle: body.puzzle,
      durationSeconds,
      points: level.points,
      xp: level.xp,
      score: null,
      wrong: null,
      hints,
      verified: body.moves !== undefined,
      moves: body.moves,
      playedAt,
      daily: body.daily,
    });
  }

  /** Record a math sprint. The server regenerates the questions from the seed and marks the answers itself. */
  @Post('math/solves')
  async solveMath(@CurrentUser() user: AuthUser, @Body(new ZodPipe(mathSolveSchema)) body: z.infer<typeof mathSolveSchema>) {
    const level = getMathLevel(body.level) ?? reject('Unknown level.');
    const playedAt = this.playedAt(body.playedAt);
    if (body.daily !== undefined && (body.level !== MATH_SPRINT.dailyLevel || body.seed !== dailySeed('math', body.daily))) reject('This is not the daily sprint for that day.');
    const r = scoreMathSprint(level.key, body.seed, body.answers);
    if (!r.ok) reject(REJECTED[r.reason]!);
    const scored = r as Extract<typeof r, { ok: true }>;

    return this.credit(user, {
      game: MATH_SPRINT,
      levelKey: level.key,
      puzzle: `${level.key}:${body.seed}`,
      durationSeconds: scored.durationSeconds,
      // A sprint below the pass mark is recorded (it is play, and a daily score), but earns nothing.
      points: scored.passed ? level.points : 0,
      xp: scored.passed ? level.xp : 0,
      score: scored.correct,
      wrong: scored.wrong,
      hints: 0,
      verified: true,
      moves: body.answers,
      playedAt,
      daily: body.daily,
    });
  }

  /** The daily puzzle's results among the athlete's friends (and the athlete), best first. */
  @Get(':gameKey/daily')
  async dailyBoard(@CurrentUser() user: AuthUser, @Param('gameKey') gameKey: string, @Query(new ZodPipe(boardQuery)) q: z.infer<typeof boardQuery>) {
    const game = getGame(gameKey);
    if (!game) throw new NotFoundException('Unknown game.');
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { utcOffsetMinutes: true } });
    const date = q.date ?? todayFor(profile.utcOffsetMinutes, this.clock.now());
    const ids = [...(await friendIds(this.prisma, user.id)), user.id];
    const all = await this.prisma.gameResult.findMany({
      where: { userId: { in: ids }, gameKey, dailyDate: date },
      select: { userId: true, durationSeconds: true, score: true, wrong: true, hints: true, verified: true, playedAt: true, createdAt: true },
    });
    // Only checked results without hints compete. The rest are listed as finished, unranked,
    // so a friend who used a hint (or an older app) never just vanishes from the board.
    const rows = all.filter((r) => r.verified && r.hints === 0);
    const others = all.filter((r) => !(r.verified && r.hints === 0));
    const sorted = rows.sort((a, b) =>
      game.kind === 'sprint'
        ? (b.score ?? 0) - (a.score ?? 0) || (a.wrong ?? 0) - (b.wrong ?? 0) || (a.playedAt ?? a.createdAt).getTime() - (b.playedAt ?? b.createdAt).getTime()
        : a.durationSeconds - b.durationSeconds || (a.playedAt ?? a.createdAt).getTime() - (b.playedAt ?? b.createdAt).getTime(),
    );
    const cards = await cardsFor(this.prisma, all.map((r) => r.userId));
    let rank = 0;
    let prev: string | null = null;
    const entries = sorted.flatMap((r, i) => {
      const player = cards.get(r.userId);
      if (!player) return [];
      // Equal results share a rank.
      const key = game.kind === 'sprint' ? `${r.score}:${r.wrong}` : `${r.durationSeconds}`;
      if (key !== prev) rank = i + 1;
      prev = key;
      return [{ rank, player, durationSeconds: r.durationSeconds, score: r.score, wrong: r.wrong, me: r.userId === user.id }];
    });
    const unranked = others.flatMap((r) => {
      const player = cards.get(r.userId);
      return player ? [{ player, durationSeconds: r.durationSeconds, score: r.score, wrong: r.wrong, hints: r.hints, reason: r.hints > 0 ? ('hints' as const) : ('unchecked' as const), me: r.userId === user.id }] : [];
    });
    return { gameKey, date, level: game.dailyLevel, friends: ids.length - 1, entries, unranked };
  }

  /** When the result was played: never in the future, and no older than the upload window. */
  private playedAt(iso: string | undefined): Date {
    const now = this.clock.now();
    if (iso === undefined) return now;
    const at = new Date(iso);
    if (at.getTime() > now.getTime() + CLOCK_SKEW_MS) reject('This result is dated in the future.');
    if (at.getTime() < now.getTime() - GAMES_CONFIG.uploadWindowDays * 86_400_000) reject(`Results can be uploaded up to ${GAMES_CONFIG.uploadWindowDays} days after they were played.`);
    return at > now ? now : at;
  }

  private async credit(user: AuthUser, c: Checked) {
    const userId = user.id;
    // Practice games (not the daily) are limited per day for free accounts.
    const limited = c.daily === undefined && (await this.entitlements.limited(user));
    const levelName = getGameLevel(c.game.key, c.levelKey)!.name;
    try {
      const { value, outcome } = await this.progression.mutate(userId, async (tx) => {
        const profile = await tx.profile.findUniqueOrThrow({ where: { userId }, select: { utcOffsetMinutes: true } });
        // The day it was played, not the day it reached the server: offline days keep their streak and their own XP cap.
        const localDate = localDateFor(c.playedAt, profile.utcOffsetMinutes);
        if (c.daily !== undefined && c.daily !== localDate) reject('The daily puzzle counts only on its own day.');
        // The daily is played once: the first result stands, so its time can never be played over.
        if (limited && (await tx.gameResult.count({ where: { userId, dailyDate: null, localDate } })) >= FREE_LIMITS.practiceGamesPerDay) throw proLimitReached('practiceGamesPerDay');
        if (c.daily !== undefined && (await tx.gameResult.findFirst({ where: { userId, gameKey: c.game.key, dailyDate: c.daily }, select: { id: true } }))) {
          throw new ConflictException({ message: 'You have already played today’s daily. A new one is dealt tomorrow.', code: 'daily_done' });
        }
        const result = await tx.gameResult.create({
          data: {
            userId,
            gameKey: c.game.key,
            level: c.levelKey,
            puzzle: c.puzzle,
            durationSeconds: c.durationSeconds,
            points: c.points,
            score: c.score,
            wrong: c.wrong,
            dailyDate: c.daily ?? null,
            hints: c.hints,
            verified: c.verified,
            moves: c.moves,
            playedAt: c.playedAt,
            localDate,
          },
        });
        // Game XP is capped per day so games never stand in for training.
        const paid = await tx.xpEntry.aggregate({ where: { userId, sourceType: 'game', localDate }, _sum: { amount: true } });
        const xp = Math.max(0, Math.min(c.xp, GAMES_CONFIG.dailyXpCap - (paid._sum.amount ?? 0)));
        if (xp > 0) {
          await tx.xpEntry.create({
            data: { userId, amount: xp, sourceType: 'game', sourceId: result.id, localDate, reason: `${c.game.name}: ${levelName}${c.daily ? ' (daily)' : ''}`, detail: { gameKey: c.game.key, level: c.levelKey, daily: c.daily ?? null }, rulesVersion: XP_RULES_VERSION },
          });
        }
        return { value: { result, xp }, trigger: { type: 'game_solved', ref: result.id } };
      });
      const r = value.result;
      return {
        result: { id: r.id, gameKey: r.gameKey, level: r.level, durationSeconds: r.durationSeconds, points: r.points, score: r.score, wrong: r.wrong, hints: r.hints, dailyDate: r.dailyDate, localDate: r.localDate },
        pointsAwarded: r.points,
        xpAwarded: value.xp,
        progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank },
      };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException({ message: 'This game has already been credited.', code: 'game_duplicate' });
      throw e;
    }
  }
}
