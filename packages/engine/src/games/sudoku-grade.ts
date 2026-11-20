/**
 * Sudoku grading by solving technique.
 *
 * A puzzle's difficulty is the hardest technique a person needs to solve it
 * without guessing, not how many numbers it starts with:
 *  - easy:   naked and hidden singles only;
 *  - medium: also locked candidates (pointing, claiming) and naked/hidden pairs;
 *  - hard:   also naked and hidden triples, X-wings and XY-wings;
 *  - expert: none of the above is enough (needs chains or guessing).
 *
 * The grader applies the easiest technique that makes progress, again and
 * again, and reports the hardest one it had to use.
 */
import type { SudokuGrade } from '../config/games.js';

const ALL = 0x3fe; // bits 1–9
const bit = (d: number) => 1 << d;
const popcount = (m: number) => {
  let n = 0;
  for (let x = m; x; x &= x - 1) n++;
  return n;
};
const digitsOf = (m: number): number[] => {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) if (m & bit(d)) out.push(d);
  return out;
};

const ROW = (i: number) => Math.floor(i / 9);
const COL = (i: number) => i % 9;
const BOX = (i: number) => Math.floor(ROW(i) / 3) * 3 + Math.floor(COL(i) / 3);

/** 27 units: rows 0–8, columns 9–17, boxes 18–26. */
const UNITS: number[][] = [];
for (let r = 0; r < 9; r++) UNITS.push([...Array(9).keys()].map((c) => r * 9 + c));
for (let c = 0; c < 9; c++) UNITS.push([...Array(9).keys()].map((r) => r * 9 + c));
for (let b = 0; b < 9; b++) UNITS.push([...Array(9).keys()].map((k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3)));

const PEERS: number[][] = [...Array(81).keys()].map((i) => {
  const set = new Set<number>();
  for (const u of [UNITS[ROW(i)]!, UNITS[9 + COL(i)]!, UNITS[18 + BOX(i)]!]) for (const j of u) if (j !== i) set.add(j);
  return [...set];
});

const GRADES: readonly SudokuGrade[] = ['easy', 'medium', 'hard', 'expert'];
export const gradeIndex = (g: SudokuGrade): number => GRADES.indexOf(g);
/** True when `grade` is at least as hard as `min`. */
export const gradeAtLeast = (grade: SudokuGrade, min: SudokuGrade): boolean => gradeIndex(grade) >= gradeIndex(min);

class Grid {
  values: number[];
  cand: number[];
  constructor(puzzle: string) {
    this.values = [...puzzle].map(Number);
    this.cand = this.values.map((v) => (v ? 0 : ALL));
    for (let i = 0; i < 81; i++) if (this.values[i]) for (const p of PEERS[i]!) this.cand[p]! &= ~bit(this.values[i]!);
  }
  place(i: number, d: number) {
    this.values[i] = d;
    this.cand[i] = 0;
    for (const p of PEERS[i]!) this.cand[p]! &= ~bit(d);
  }
  /** Remove `mask` from cell `i`; true if anything changed. */
  strip(i: number, mask: number): boolean {
    if (this.values[i] || !(this.cand[i]! & mask)) return false;
    this.cand[i]! &= ~mask;
    return true;
  }
  get solved() {
    return !this.values.includes(0);
  }
  get stuck() {
    for (let i = 0; i < 81; i++) if (!this.values[i] && this.cand[i] === 0) return true;
    return false;
  }
}

// ── tier 1 ──

function nakedSingle(g: Grid): boolean {
  for (let i = 0; i < 81; i++) {
    if (!g.values[i] && popcount(g.cand[i]!) === 1) {
      g.place(i, digitsOf(g.cand[i]!)[0]!);
      return true;
    }
  }
  return false;
}

function hiddenSingle(g: Grid): boolean {
  for (const u of UNITS) {
    for (let d = 1; d <= 9; d++) {
      let only = -1;
      let n = 0;
      for (const i of u) if (g.cand[i]! & bit(d)) { only = i; n++; }
      if (n === 1) {
        g.place(only, d);
        return true;
      }
    }
  }
  return false;
}

// ── tier 2 ──

function lockedCandidates(g: Grid): boolean {
  let changed = false;
  for (let d = 1; d <= 9; d++) {
    // Pointing: within a box, the digit is confined to one row or column.
    for (let b = 0; b < 9; b++) {
      const cells = UNITS[18 + b]!.filter((i) => g.cand[i]! & bit(d));
      if (cells.length < 2) continue;
      const rows = new Set(cells.map(ROW));
      const cols = new Set(cells.map(COL));
      if (rows.size === 1) for (const j of UNITS[ROW(cells[0]!)]!) if (BOX(j) !== b) changed = g.strip(j, bit(d)) || changed;
      if (cols.size === 1) for (const j of UNITS[9 + COL(cells[0]!)]!) if (BOX(j) !== b) changed = g.strip(j, bit(d)) || changed;
    }
    // Claiming: within a row or column, the digit is confined to one box.
    for (let u = 0; u < 18; u++) {
      const cells = UNITS[u]!.filter((i) => g.cand[i]! & bit(d));
      if (cells.length < 2) continue;
      const boxes = new Set(cells.map(BOX));
      if (boxes.size !== 1) continue;
      for (const j of UNITS[18 + BOX(cells[0]!)]!) if (!UNITS[u]!.includes(j)) changed = g.strip(j, bit(d)) || changed;
    }
    if (changed) return true;
  }
  return changed;
}

function nakedSubset(g: Grid, size: 2 | 3): boolean {
  for (const u of UNITS) {
    const open = u.filter((i) => !g.values[i] && popcount(g.cand[i]!) <= size);
    const pick = (start: number, chosen: number[], mask: number): boolean => {
      if (chosen.length === size) {
        if (popcount(mask) !== size) return false;
        let changed = false;
        for (const j of u) if (!chosen.includes(j)) changed = g.strip(j, mask) || changed;
        return changed;
      }
      for (let k = start; k < open.length; k++) {
        const m = mask | g.cand[open[k]!]!;
        if (popcount(m) > size) continue;
        if (pick(k + 1, [...chosen, open[k]!], m)) return true;
      }
      return false;
    };
    if (pick(0, [], 0)) return true;
  }
  return false;
}

function hiddenSubset(g: Grid, size: 2 | 3): boolean {
  for (const u of UNITS) {
    const where = new Map<number, number[]>();
    for (let d = 1; d <= 9; d++) {
      const cells = u.filter((i) => g.cand[i]! & bit(d));
      if (cells.length >= 2 && cells.length <= size) where.set(d, cells);
    }
    const digits = [...where.keys()];
    const pick = (start: number, chosen: number[], cells: Set<number>): boolean => {
      if (chosen.length === size) {
        if (cells.size !== size) return false;
        const keep = chosen.reduce((m, d) => m | bit(d), 0);
        let changed = false;
        for (const i of cells) changed = g.strip(i, ALL & ~keep) || changed;
        return changed;
      }
      for (let k = start; k < digits.length; k++) {
        const next = new Set([...cells, ...where.get(digits[k]!)!]);
        if (next.size > size) continue;
        if (pick(k + 1, [...chosen, digits[k]!], next)) return true;
      }
      return false;
    };
    if (pick(0, [], new Set())) return true;
  }
  return false;
}

// ── tier 3 ──

function xWing(g: Grid): boolean {
  for (let d = 1; d <= 9; d++) {
    for (const [lines, cross] of [[0, 9], [9, 0]] as const) {
      // Positions of the digit along each line (row or column), as indexes across it.
      const spots = [...Array(9).keys()].map((l) => UNITS[lines + l]!.map((i, k) => (g.cand[i]! & bit(d) ? k : -1)).filter((k) => k >= 0));
      for (let a = 0; a < 9; a++) {
        if (spots[a]!.length !== 2) continue;
        for (let b = a + 1; b < 9; b++) {
          if (spots[b]!.length !== 2 || spots[b]![0] !== spots[a]![0] || spots[b]![1] !== spots[a]![1]) continue;
          let changed = false;
          for (const k of spots[a]!) for (const [l, j] of UNITS[cross + k]!.entries()) if (l !== a && l !== b) changed = g.strip(j, bit(d)) || changed;
          if (changed) return true;
        }
      }
    }
  }
  return false;
}

/** XY-wing: a two-candidate pivot {a,b} sees pincers {a,c} and {b,c}; c goes from every cell seeing both pincers. */
function xyWing(g: Grid): boolean {
  for (let p = 0; p < 81; p++) {
    if (g.values[p] || popcount(g.cand[p]!) !== 2) continue;
    const [a, b] = digitsOf(g.cand[p]!) as [number, number];
    const wings = PEERS[p]!.filter((i) => !g.values[i] && popcount(g.cand[i]!) === 2 && popcount(g.cand[i]! & g.cand[p]!) === 1);
    for (const x of wings) {
      if (!(g.cand[x]! & bit(a))) continue;
      const c = digitsOf(g.cand[x]! & ~bit(a))[0]!;
      for (const y of wings) {
        if (y === x || g.cand[y] !== (bit(b) | bit(c))) continue;
        let changed = false;
        for (const j of PEERS[x]!) if (j !== y && j !== p && PEERS[y]!.includes(j)) changed = g.strip(j, bit(c)) || changed;
        if (changed) return true;
      }
    }
  }
  return false;
}

const TIERS: readonly (readonly ((g: Grid) => boolean)[])[] = [
  [nakedSingle, hiddenSingle],
  [lockedCandidates, (g) => nakedSubset(g, 2), (g) => hiddenSubset(g, 2)],
  [(g) => nakedSubset(g, 3), (g) => hiddenSubset(g, 3), xWing, xyWing],
];

/** The grade of a puzzle (81 characters, "0" for empty). Assumes the puzzle has one solution. */
export function gradeSudoku(puzzle: string): SudokuGrade {
  const g = new Grid(puzzle);
  let hardest = 0;
  while (!g.solved) {
    if (g.stuck) return 'expert';
    let progressed = false;
    for (let t = 0; t < TIERS.length && !progressed; t++) {
      for (const technique of TIERS[t]!) {
        if (technique(g)) {
          hardest = Math.max(hardest, t);
          progressed = true;
          break;
        }
      }
    }
    if (!progressed) return 'expert';
  }
  return GRADES[hardest]!;
}
