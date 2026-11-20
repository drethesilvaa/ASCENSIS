import { checkSudokuSolution, GAMES, GAMES_CONFIG, getGameLevel, localDateFor, addDays, sudokuClues, XP_RULES_VERSION } from '@ascensis/engine';
import { Body, ConflictException, Controller, Get, NotFoundException, Post, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { Clock, todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { Prisma } from '../../generated/prisma/client.js';
import { ProgressionService } from '../progression/progression.service.js';

const sudokuSolveSchema = z.object({
  level: z.enum(['easy', 'medium', 'hard']),
  /** The board as dealt: 81 characters, "0" for an empty cell. */
  puzzle: z.string().regex(/^[0-9]{81}$/),
  /** The finished board: 81 digits. */
  solution: z.string().regex(/^[1-9]{81}$/),
  durationSeconds: z.number().int().min(0).max(24 * 3600),
});

/** A board may carry a few more clues than its level asks for (generation stops when no more can go), never many more. */
const CLUE_SLACK = 6;

const REJECTED: Record<string, string> = {
  malformed: 'This board could not be read.',
  changed_clue: 'A number from the original puzzle was changed.',
  invalid: 'This grid breaks a row, column or box rule.',
  not_unique: 'This puzzle has more than one solution, so it cannot be credited.',
};

@Controller('games')
export class GamesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly clock: Clock,
  ) {}

  /** The games catalogue with the athlete's points, solves and today's game XP. */
  @Get()
  async overview(@CurrentUser() user: AuthUser) {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { utcOffsetMinutes: true } });
    const today = todayFor(profile.utcOffsetMinutes, this.clock.now());
    const since = addDays(today, -(GAMES_CONFIG.windowDays - 1));
    const [byLevel, recent, xpToday, focus] = await Promise.all([
      this.prisma.gameResult.groupBy({ by: ['gameKey', 'level'], where: { userId: user.id }, _count: { _all: true }, _sum: { points: true } }),
      this.prisma.gameResult.aggregate({ where: { userId: user.id, localDate: { gte: since } }, _sum: { points: true } }),
      this.prisma.xpEntry.aggregate({ where: { userId: user.id, sourceType: 'game', localDate: today }, _sum: { amount: true } }),
      this.prisma.attributeState.findUnique({ where: { userId_attributeKey: { userId: user.id, attributeKey: 'focus' } }, select: { current: true, peak: true } }),
    ]);
    return {
      games: GAMES.map((g) => ({
        key: g.key,
        name: g.name,
        description: g.description,
        levels: g.levels.map((l) => {
          const row = byLevel.find((r) => r.gameKey === g.key && r.level === l.key);
          return { key: l.key, name: l.name, points: l.points, xp: l.xp, clues: l.clues, solved: row?._count._all ?? 0 };
        }),
        totalPoints: byLevel.filter((r) => r.gameKey === g.key).reduce((s, r) => s + (r._sum.points ?? 0), 0),
      })),
      focus: { current: focus?.current ?? null, peak: focus?.peak ?? null, windowPoints: recent._sum.points ?? 0, windowDays: GAMES_CONFIG.windowDays, pointsForFull: GAMES_CONFIG.pointsForFull },
      xp: { today: xpToday._sum.amount ?? 0, dailyCap: GAMES_CONFIG.dailyXpCap },
    };
  }

  /** Record a solved Sudoku. The server checks the grid; points and XP are never taken from the client. */
  @Post('sudoku/solves')
  async solveSudoku(@CurrentUser() user: AuthUser, @Body(new ZodPipe(sudokuSolveSchema)) body: z.infer<typeof sudokuSolveSchema>) {
    const level = getGameLevel('sudoku', body.level);
    if (!level) throw new NotFoundException('Unknown level.');
    const clues = sudokuClues(body.puzzle) ?? 0;
    if (clues > level.clues + CLUE_SLACK) throw new UnprocessableEntityException({ message: `This board is too easy for ${level.name}.`, code: 'game_rejected' });
    if (body.durationSeconds < GAMES_CONFIG.minSolveSeconds) throw new UnprocessableEntityException({ message: 'Solved too quickly to be credited.', code: 'game_rejected' });
    const check = checkSudokuSolution(body.puzzle, body.solution);
    if (!check.ok) throw new UnprocessableEntityException({ message: REJECTED[check.reason], code: 'game_rejected' });

    try {
      const { value, outcome } = await this.progression.mutate(user.id, async (tx) => {
        const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { utcOffsetMinutes: true } });
        const now = this.clock.now();
        const localDate = localDateFor(now, profile.utcOffsetMinutes);
        const result = await tx.gameResult.create({
          data: { userId: user.id, gameKey: 'sudoku', level: level.key, puzzle: body.puzzle, durationSeconds: body.durationSeconds, points: level.points, localDate },
        });
        // Game XP is capped per day so puzzles never stand in for training.
        const paid = await tx.xpEntry.aggregate({ where: { userId: user.id, sourceType: 'game', localDate }, _sum: { amount: true } });
        const xp = Math.max(0, Math.min(level.xp, GAMES_CONFIG.dailyXpCap - (paid._sum.amount ?? 0)));
        if (xp > 0) {
          await tx.xpEntry.create({
            data: { userId: user.id, amount: xp, sourceType: 'game', sourceId: result.id, localDate, reason: `Sudoku: ${level.name}`, detail: { gameKey: 'sudoku', level: level.key }, rulesVersion: XP_RULES_VERSION },
          });
        }
        return { value: { result, xp }, trigger: { type: 'game_solved', ref: result.id } };
      });
      return {
        result: { id: value.result.id, gameKey: 'sudoku', level: level.key, durationSeconds: value.result.durationSeconds, points: value.result.points },
        pointsAwarded: level.points,
        xpAwarded: value.xp,
        progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank },
      };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('This puzzle has already been credited.');
      throw e;
    }
  }
}
