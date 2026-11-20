/**
 * Mind games.
 *
 * Games played inside the app feed the Mind layer (see MIND_ATTRIBUTES):
 *  - each game trains one trait (Logic for Sudoku, Quickness for the math sprint),
 *    scored from the points earned in the window;
 *  - Focus is the consistency of play across all games: days played.
 * Mind never feeds power or rank: a puzzle must never make anyone look
 * stronger as an athlete.
 *
 * Adding a game is a configuration change here plus a checker for its
 * results (games/*.ts) and a branch in the API's solve endpoint.
 */

export type GameLevelKey = 'easy' | 'medium' | 'hard';
export type MindTraitKey = 'logic' | 'quickness';

/** Sudoku difficulty, from the hardest solving technique a puzzle needs (games/sudoku-grade.ts). */
export type SudokuGrade = 'easy' | 'medium' | 'hard' | 'expert';

interface GameLevelBase {
  key: GameLevelKey;
  name: string;
  /** Points a credited result earns toward its trait. */
  points: number;
  /** XP a credited result earns, before the daily cap. */
  xp: number;
}

export interface SudokuLevelDef extends GameLevelBase {
  /** Numbers aimed for on the board. Fewer clues, usually a harder puzzle. */
  clues: number;
  /** The puzzle must need at least this technique tier; generation retries until it does. */
  grade: SudokuGrade;
  /** Generation keeps the puzzle at or below this grade, so a Medium never needs Hard techniques. */
  maxGrade: SudokuGrade;
}

export interface MathLevelDef extends GameLevelBase {
  /** Operations in play. */
  ops: readonly ('+' | '-' | '×' | '÷')[];
  /** Largest operand for + and −. */
  addMax: number;
  /** Largest factor for × and ÷ (the other factor goes to `mulMax2`). */
  mulMax: number;
  mulMax2: number;
  /** Correct answers needed for the sprint to earn points and XP. */
  pass: number;
}

interface GameBase<K extends string, L> {
  key: K;
  name: string;
  description: string;
  trait: MindTraitKey;
  levels: readonly L[];
  /** The level of the daily puzzle everyone plays. */
  dailyLevel: GameLevelKey;
}

export type SudokuGameDef = GameBase<'sudoku', SudokuLevelDef> & { kind: 'puzzle' };
export type MathGameDef = GameBase<'math', MathLevelDef> & { kind: 'sprint'; /** Length of a sprint (seconds). */ seconds: number; /** Minimum accuracy (0–1) for a sprint to be credited. */ minAccuracy: number };
export type GameDef = SudokuGameDef | MathGameDef;
export type GameKey = GameDef['key'];
export type GameLevelDef = SudokuLevelDef | MathLevelDef;

export const SUDOKU: SudokuGameDef = {
  key: 'sudoku',
  kind: 'puzzle',
  name: 'Sudoku',
  description: 'Fill the grid so every row, column and box holds 1 to 9 once.',
  trait: 'logic',
  dailyLevel: 'medium',
  levels: [
    { key: 'easy', name: 'Easy', points: 1, xp: 5, clues: 40, grade: 'easy', maxGrade: 'easy' },
    { key: 'medium', name: 'Medium', points: 3, xp: 10, clues: 30, grade: 'medium', maxGrade: 'medium' },
    { key: 'hard', name: 'Hard', points: 5, xp: 15, clues: 26, grade: 'hard', maxGrade: 'expert' },
  ],
};

export const MATH_SPRINT: MathGameDef = {
  key: 'math',
  kind: 'sprint',
  name: 'Math Sprint',
  description: 'Answer as many sums as you can in 60 seconds.',
  trait: 'quickness',
  dailyLevel: 'medium',
  seconds: 60,
  minAccuracy: 0.8,
  levels: [
    { key: 'easy', name: 'Easy', points: 1, xp: 5, ops: ['+', '-'], addMax: 20, mulMax: 0, mulMax2: 0, pass: 15 },
    { key: 'medium', name: 'Medium', points: 3, xp: 10, ops: ['+', '-', '×'], addMax: 99, mulMax: 12, mulMax2: 12, pass: 15 },
    { key: 'hard', name: 'Hard', points: 5, xp: 15, ops: ['+', '-', '×', '÷'], addMax: 199, mulMax: 12, mulMax2: 25, pass: 12 },
  ],
};

export const GAMES: readonly GameDef[] = [SUDOKU, MATH_SPRINT];

export const GAMES_CONFIG = {
  /** Window, in days, the Mind traits are computed over. */
  windowDays: 28,
  /** Points from one trait's games in the window at which that trait reaches 100 (about three hard games a week). */
  pointsForFull: 60,
  /** Days with any credited game in the window at which Focus reaches 100 (three a week). */
  daysForFull: 12,
  /** Credited results in the window for full confidence. */
  solvesForConfidence: 8,
  /** Game XP that can be earned in one calendar day: puzzles must never replace training. */
  dailyXpCap: 30,
  /** A Sudoku solved faster than this is not credited (seconds). */
  minSolveSeconds: 20,
  /** A result played offline can be uploaded for this many days after it was played. */
  uploadWindowDays: 3,
  /** Hints a Sudoku can use. A hinted solve still earns points and XP but sets no best time. */
  maxHints: 3,
} as const;

/** Plausibility rules for a move log: a person cannot enter numbers faster than this for long. */
export const MOVE_RULES = {
  /** A gap shorter than this counts as "instant". */
  instantMs: 150,
  /** Share of gaps that may be instant (double taps, fast corrections). */
  maxInstantShare: 0.2,
  /** Sudoku: average time per empty cell must be at least this. */
  minMsPerCell: 1000,
  /** Math: average time per answer must be at least this. */
  minMsPerAnswer: 500,
  /** Longest accepted move log. */
  maxMoves: 3000,
  /** Grace past the end of a timed sprint for the last answer (ms). */
  sprintGraceMs: 2000,
} as const;

export const MIND_TRAIT_FOR: Record<GameKey, MindTraitKey> = { sudoku: 'logic', math: 'quickness' };

export function getGame(key: string): GameDef | undefined {
  return GAMES.find((g) => g.key === key);
}

export function getGameLevel(gameKey: string, levelKey: string): GameLevelDef | undefined {
  return (getGame(gameKey)?.levels as readonly GameLevelDef[] | undefined)?.find((l) => l.key === levelKey);
}

export const getSudokuLevel = (levelKey: string): SudokuLevelDef | undefined => SUDOKU.levels.find((l) => l.key === levelKey);
export const getMathLevel = (levelKey: string): MathLevelDef | undefined => MATH_SPRINT.levels.find((l) => l.key === levelKey);

/** Seed of the daily puzzle for a game on a calendar day (FNV-1a of "game:date"): the same for everyone, and computable offline. */
export function dailySeed(gameKey: string, date: string): number {
  let h = 0x811c9dc5;
  for (const ch of `${gameKey}:${date}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
