/**
 * Sudoku generation and checking.
 *
 * A board is an 81-character string, row by row: digits 1–9, and "0" for an
 * empty cell. Puzzles are generated on the device, so there is no library to
 * maintain; the API checks a submitted solution against its puzzle with
 * `checkSudokuSolution`.
 */

import { getSudokuLevel, GAMES_CONFIG, MOVE_RULES, type SudokuGrade } from '../config/games.js';
import { gradeIndex, gradeSudoku } from './sudoku-grade.js';
import { seededRandom as rng } from '../util/random.js';

export const SUDOKU_CELLS = 81;

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

const box = (i: number): number => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3);

function canPlace(grid: number[], i: number, d: number): boolean {
  const r = Math.floor(i / 9);
  const c = i % 9;
  const b = box(i);
  for (let k = 0; k < 9; k++) {
    if (grid[r * 9 + k] === d || grid[k * 9 + c] === d) return false;
    const bi = (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3);
    if (grid[bi] === d) return false;
  }
  return true;
}

function fill(grid: number[], random: () => number): boolean {
  const i = grid.indexOf(0);
  if (i === -1) return true;
  for (const d of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], random)) {
    if (!canPlace(grid, i, d)) continue;
    grid[i] = d;
    if (fill(grid, random)) return true;
  }
  grid[i] = 0;
  return false;
}

/** Number of solutions, counting no further than `limit`. */
function countSolutions(grid: number[], limit: number): number {
  // Pick the empty cell with the fewest candidates: keeps the search small.
  let best = -1;
  let bestCandidates: number[] = [];
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    if (grid[i] !== 0) continue;
    const candidates: number[] = [];
    for (let d = 1; d <= 9; d++) if (canPlace(grid, i, d)) candidates.push(d);
    if (candidates.length === 0) return 0;
    if (best === -1 || candidates.length < bestCandidates.length) {
      best = i;
      bestCandidates = candidates;
      if (candidates.length === 1) break;
    }
  }
  if (best === -1) return 1;
  let count = 0;
  for (const d of bestCandidates) {
    grid[best] = d;
    count += countSolutions(grid, limit - count);
    if (count >= limit) break;
  }
  grid[best] = 0;
  return count;
}

export interface SudokuPuzzle {
  /** 81 characters, "0" for an empty cell. */
  puzzle: string;
  /** 81 digits. */
  solution: string;
  /** Numbers left on the board. */
  clues: number;
}

/**
 * Generate a puzzle with exactly one solution and about `clues` numbers on
 * the board. Removal stops early if no more numbers can go without allowing
 * a second solution, so the result can have a few more clues than asked.
 */
export function generateSudoku(clues: number, seed: number = Math.floor(Math.random() * 2 ** 32)): SudokuPuzzle {
  const random = rng(seed);
  const solved = Array.from({ length: SUDOKU_CELLS }, () => 0);
  fill(solved, random);
  const grid = [...solved];
  let remaining = SUDOKU_CELLS;
  for (const i of shuffle([...Array(SUDOKU_CELLS).keys()], random)) {
    if (remaining <= clues) break;
    const kept = grid[i]!;
    grid[i] = 0;
    if (countSolutions([...grid], 2) !== 1) grid[i] = kept;
    else remaining--;
  }
  return { puzzle: grid.join(''), solution: solved.join(''), clues: remaining };
}

const BOARD = /^[0-9]{81}$/;

/** Numbers on a puzzle board, or null if the board is malformed. */
export function sudokuClues(puzzle: string): number | null {
  if (!BOARD.test(puzzle)) return null;
  let n = 0;
  for (const ch of puzzle) if (ch !== '0') n++;
  return n;
}

export type SudokuCheck = { ok: true } | { ok: false; reason: 'malformed' | 'changed_clue' | 'invalid' | 'not_unique' };

/**
 * A solution is accepted when it keeps every clue of the puzzle, follows the
 * rules, and the puzzle has only that one solution (so a nearly empty board
 * cannot be passed off as a puzzle).
 */
export function checkSudokuSolution(puzzle: string, solution: string): SudokuCheck {
  if (!BOARD.test(puzzle) || !/^[1-9]{81}$/.test(solution)) return { ok: false, reason: 'malformed' };
  for (let i = 0; i < SUDOKU_CELLS; i++) if (puzzle[i] !== '0' && puzzle[i] !== solution[i]) return { ok: false, reason: 'changed_clue' };
  const grid = [...solution].map(Number);
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    const d = grid[i]!;
    grid[i] = 0;
    const fits = canPlace(grid, i, d);
    grid[i] = d;
    if (!fits) return { ok: false, reason: 'invalid' };
  }
  if (countSolutions([...puzzle].map(Number), 2) !== 1) return { ok: false, reason: 'not_unique' };
  return { ok: true };
}

/** Cells of a board (filled or not) that break a row, column or box rule. */
export function sudokuConflicts(board: string): Set<number> {
  const grid = [...board].map(Number);
  const bad = new Set<number>();
  for (let i = 0; i < SUDOKU_CELLS; i++) {
    const d = grid[i]!;
    if (!d) continue;
    grid[i] = 0;
    if (!canPlace(grid, i, d)) bad.add(i);
    grid[i] = d;
  }
  return bad;
}

// ───────────────────────── levels ─────────────────────────


export interface GradedSudoku extends SudokuPuzzle {
  grade: SudokuGrade;
  /** The seed of the attempt that was kept. */
  seed: number;
}

/**
 * A puzzle for a level: generated, graded by technique, and regenerated from
 * a derived seed until its grade is inside the level's range. Deterministic
 * for a seed, so the daily puzzle is the same on every device and the server.
 */
export function generateSudokuForLevel(levelKey: string, seed: number): GradedSudoku {
  const level = getSudokuLevel(levelKey);
  if (!level) throw new Error(`Unknown Sudoku level: ${levelKey}`);
  const lo = gradeIndex(level.grade);
  const hi = gradeIndex(level.maxGrade);
  let best: GradedSudoku | null = null;
  for (let attempt = 0; attempt < 500; attempt++) {
    const s = (seed + Math.imul(attempt, 0x9e3779b9)) >>> 0;
    const p = generateSudoku(level.clues, s);
    const grade = gradeSudoku(p.puzzle);
    const g = gradeIndex(grade);
    const candidate = { ...p, grade, seed: s };
    if (g >= lo && g <= hi) return candidate;
    // Closest miss, preferring harder: never reached in practice, but generation must always end.
    if (!best || (g >= lo && gradeIndex(best.grade) < lo)) best = candidate;
  }
  return best!;
}

// ───────────────────────── move logs ─────────────────────────

/**
 * One entry on the board: [cell 0–80, digit 0–9 (0 erases), milliseconds of
 * active play since the start, 1 if it came from a hint]. Pencil marks are
 * not logged: they never change the board.
 */
export type SudokuMove = readonly [cell: number, digit: number, t: number, hint?: 0 | 1];

export type SudokuMovesCheck =
  | { ok: true; durationSeconds: number; hints: number }
  | { ok: false; reason: 'malformed' | 'given_cell' | 'mismatch' | 'too_many_hints' | 'too_fast' };

/**
 * Check a move log against its puzzle and finished board: the moves must
 * build exactly that board from the puzzle, in time order, at a pace a
 * person can keep. The duration is taken from the log, not from the client.
 */
export function checkSudokuMoves(puzzle: string, solution: string, moves: readonly SudokuMove[]): SudokuMovesCheck {
  if (moves.length === 0 || moves.length > MOVE_RULES.maxMoves) return { ok: false, reason: 'malformed' };
  const board = [...puzzle];
  let last = 0;
  let hints = 0;
  let instant = 0;
  for (const m of moves) {
    const [cell, digit, t, hint] = m;
    if (!Number.isInteger(cell) || cell < 0 || cell > 80 || !Number.isInteger(digit) || digit < 0 || digit > 9 || !Number.isInteger(t) || t < last) return { ok: false, reason: 'malformed' };
    if (puzzle[cell] !== '0') return { ok: false, reason: 'given_cell' };
    if (t - last < MOVE_RULES.instantMs) instant++;
    last = t;
    board[cell] = String(digit);
    if (hint === 1) hints++;
  }
  if (board.join('') !== solution) return { ok: false, reason: 'mismatch' };
  if (hints > GAMES_CONFIG.maxHints) return { ok: false, reason: 'too_many_hints' };
  const empties = [...puzzle].filter((c) => c === '0').length;
  const durationSeconds = Math.round(last / 1000);
  if (durationSeconds < GAMES_CONFIG.minSolveSeconds || last < empties * MOVE_RULES.minMsPerCell || instant > moves.length * MOVE_RULES.maxInstantShare) return { ok: false, reason: 'too_fast' };
  return { ok: true, durationSeconds, hints };
}
