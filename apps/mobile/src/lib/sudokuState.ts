/**
 * Sudoku play state, kept free of React Native so it can be unit-tested.
 *
 * The board is what the API checks; pencil marks (notes) are a per-cell
 * bitmask of digits 1–9 and never reach the server. Every change to the
 * board is appended to the move log with the active play time, which is how
 * the server times the solve. Undo restores earlier board and notes, and
 * logs the restored digit as a move, so the log always builds the board.
 */
import { GAMES_CONFIG, type SudokuMove } from '@ascensis/engine';

export interface SudokuState {
  puzzle: string;
  solution: string;
  board: string;
  /** Bit d set = digit d pencilled in. */
  notes: number[];
  moves: SudokuMove[];
  undo: UndoStep[];
  hints: number;
}

/** Cells as they were before one action. */
export interface UndoStep {
  cells: { i: number; digit: string; notes: number }[];
}

const bit = (d: number) => 1 << d;
const box = (i: number) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3);
const sees = (a: number, b: number) => a !== b && (Math.floor(a / 9) === Math.floor(b / 9) || a % 9 === b % 9 || box(a) === box(b));
const UNDO_LIMIT = 200;

export function newSudokuState(puzzle: string, solution: string): SudokuState {
  return { puzzle, solution, board: puzzle, notes: Array.from({ length: 81 }, () => 0), moves: [], undo: [], hints: 0 };
}

export const isGiven = (s: SudokuState, i: number) => s.puzzle[i] !== '0';
export const notesOf = (mask: number): number[] => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => mask & bit(d));

function withUndo(s: SudokuState, cells: number[]): SudokuState['undo'] {
  return [...s.undo, { cells: cells.map((i) => ({ i, digit: s.board[i]!, notes: s.notes[i]! })) }].slice(-UNDO_LIMIT);
}

const setDigit = (board: string, i: number, d: string) => board.slice(0, i) + d + board.slice(i + 1);

/**
 * Put a digit in a cell (or erase it with 0). Placing a digit clears that
 * cell's notes and removes the digit from the notes of every cell it sees.
 */
export function enter(s: SudokuState, i: number, digit: number, t: number, hint = false): SudokuState {
  if (isGiven(s, i) || s.board[i] === String(digit)) return s;
  const touched = digit === 0 ? [i] : [i, ...s.notes.flatMap((m, j) => (m & bit(digit) && sees(i, j) ? [j] : []))];
  const notes = [...s.notes];
  if (digit !== 0) {
    notes[i] = 0;
    for (const j of touched) if (j !== i) notes[j]! &= ~bit(digit);
  }
  return {
    ...s,
    board: setDigit(s.board, i, String(digit)),
    notes,
    undo: withUndo(s, touched),
    moves: [...s.moves, hint ? [i, digit, t, 1] : [i, digit, t]],
    hints: s.hints + (hint ? 1 : 0),
  };
}

/** Pencil a digit in or out. Only on an empty cell. */
export function toggleNote(s: SudokuState, i: number, digit: number): SudokuState {
  if (isGiven(s, i) || s.board[i] !== '0') return s;
  const notes = [...s.notes];
  notes[i]! ^= bit(digit);
  return { ...s, notes, undo: withUndo(s, [i]) };
}

export function undo(s: SudokuState, t: number): SudokuState {
  const step = s.undo.at(-1);
  if (!step) return s;
  let board = s.board;
  const notes = [...s.notes];
  const moves = [...s.moves];
  for (const c of step.cells) {
    if (board[c.i] !== c.digit) {
      board = setDigit(board, c.i, c.digit);
      moves.push([c.i, Number(c.digit), t]);
    }
    notes[c.i] = c.notes;
  }
  return { ...s, board, notes, moves, undo: s.undo.slice(0, -1) };
}

export const hintsLeft = (s: SudokuState) => GAMES_CONFIG.maxHints - s.hints;

/**
 * The cell a hint fills: the selected cell when it is empty or wrong,
 * otherwise the first wrong cell, otherwise the empty cell with the fewest
 * possibilities. Null when there is nothing to hint or none are left.
 */
export function hintCell(s: SudokuState, selected: number | null): number | null {
  if (hintsLeft(s) <= 0) return null;
  const needs = (i: number) => !isGiven(s, i) && s.board[i] !== s.solution[i];
  if (selected !== null && needs(selected)) return selected;
  const wrong = [...s.board].findIndex((c, i) => c !== '0' && needs(i));
  if (wrong !== -1) return wrong;
  let best: number | null = null;
  let fewest = 10;
  for (let i = 0; i < 81; i++) {
    if (s.board[i] !== '0') continue;
    const used = new Set<string>();
    for (let j = 0; j < 81; j++) if (sees(i, j) && s.board[j] !== '0') used.add(s.board[j]!);
    if (9 - used.size < fewest) {
      fewest = 9 - used.size;
      best = i;
    }
  }
  return best;
}

export function applyHint(s: SudokuState, selected: number | null, t: number): { state: SudokuState; cell: number | null } {
  const cell = hintCell(s, selected);
  if (cell === null) return { state: s, cell };
  return { state: enter(s, cell, Number(s.solution[cell]), t, true), cell };
}
