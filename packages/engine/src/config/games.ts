/**
 * Mind games.
 *
 * Games played inside the app feed the Mind layer (see MIND_ATTRIBUTES).
 * Each solved puzzle earns points by level; Focus is the points earned over
 * a recent window, scaled to 0–100. Mind never feeds power or rank: a puzzle
 * must never make anyone look stronger as an athlete.
 *
 * Adding a game is a configuration change: give it a key and levels here,
 * and its points count toward Focus.
 */

export type GameLevelKey = 'easy' | 'medium' | 'hard';

export interface GameLevelDef {
  key: GameLevelKey;
  name: string;
  /** Points a solve earns toward Focus. */
  points: number;
  /** XP a solve earns, before the daily cap. */
  xp: number;
  /** Sudoku: numbers left on the board. Fewer clues, harder puzzle. */
  clues: number;
}

export interface GameDef {
  key: string;
  name: string;
  description: string;
  levels: readonly GameLevelDef[];
}

export const GAMES: readonly GameDef[] = [
  {
    key: 'sudoku',
    name: 'Sudoku',
    description: 'Fill the grid so every row, column and box holds 1 to 9 once.',
    levels: [
      { key: 'easy', name: 'Easy', points: 1, xp: 5, clues: 40 },
      { key: 'medium', name: 'Medium', points: 3, xp: 10, clues: 32 },
      { key: 'hard', name: 'Hard', points: 5, xp: 15, clues: 26 },
    ],
  },
];

export const GAMES_CONFIG = {
  /** Window, in days, Focus is computed over. */
  windowDays: 28,
  /** Points in the window at which Focus reaches 100 (about three hard puzzles a week). */
  pointsForFull: 60,
  /** Solves in the window for full confidence. */
  solvesForConfidence: 8,
  /** Game XP that can be earned in one calendar day: puzzles must never replace training. */
  dailyXpCap: 30,
  /** A solve faster than this is not credited (seconds). */
  minSolveSeconds: 20,
} as const;

export function getGame(key: string): GameDef | undefined {
  return GAMES.find((g) => g.key === key);
}

export function getGameLevel(gameKey: string, levelKey: string): GameLevelDef | undefined {
  return getGame(gameKey)?.levels.find((l) => l.key === levelKey);
}
