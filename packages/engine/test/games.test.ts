import { describe, expect, it } from 'vitest';
import { addDays, checkSudokuSolution, computeMind, computeProgression, GAMES, generateSudoku, sudokuClues, sudokuConflicts, type ProgressionInput } from '../src/index.js';
import { activity, daysAgo, MALE_80, NOW, TODAY } from './helpers.js';

describe('sudoku', () => {
  for (const level of GAMES[0]!.levels) {
    it(`generates a unique ${level.name.toLowerCase()} puzzle near ${level.clues} clues`, () => {
      const p = generateSudoku(level.clues, 1234);
      expect(sudokuClues(p.puzzle)).toBe(p.clues);
      expect(p.clues).toBeGreaterThanOrEqual(level.clues);
      expect(p.clues).toBeLessThanOrEqual(level.clues + 6);
      expect(checkSudokuSolution(p.puzzle, p.solution)).toEqual({ ok: true });
    });
  }

  it('is reproducible from its seed', () => {
    expect(generateSudoku(32, 99)).toEqual(generateSudoku(32, 99));
  });

  it('rejects a solution that changes a clue or breaks a rule', () => {
    const p = generateSudoku(32, 7);
    const clue = [...p.puzzle].findIndex((c) => c !== '0');
    const changed = p.solution.slice(0, clue) + (p.solution[clue] === '1' ? '2' : '1') + p.solution.slice(clue + 1);
    expect(checkSudokuSolution(p.puzzle, changed)).toEqual({ ok: false, reason: 'changed_clue' });

    const empty = [...p.puzzle].findIndex((c) => c === '0');
    const broken = p.solution.slice(0, empty) + (p.solution[empty] === '1' ? '2' : '1') + p.solution.slice(empty + 1);
    expect(checkSudokuSolution(p.puzzle, broken)).toEqual({ ok: false, reason: 'invalid' });
    expect(sudokuConflicts(broken).has(empty)).toBe(true);
  });

  it('rejects a board with more than one solution', () => {
    const p = generateSudoku(32, 3);
    expect(checkSudokuSolution('0'.repeat(81), p.solution)).toEqual({ ok: false, reason: 'not_unique' });
  });
});

describe('focus', () => {
  const now = '2026-11-19T12:00:00Z';
  const today = '2026-11-19';
  const solve = (level: string, localDate: string) => ({ gameKey: 'sudoku', level, localDate, solvedAt: `${localDate}T10:00:00Z` });

  it('is unassessed before any game', () => {
    expect(computeMind([], today, now)[0]).toMatchObject({ key: 'focus', layer: 'mind', current: null });
  });

  it('scales points in the window and saturates at 100', () => {
    expect(computeMind([solve('hard', today), solve('medium', today), solve('easy', today)], today, now)[0]!.current).toBe(15);
    expect(computeMind(Array.from({ length: 20 }, () => solve('hard', today)), today, now)[0]!.current).toBe(100);
  });

  it('drops to zero once the window passes', () => {
    expect(computeMind([solve('hard', '2026-09-01')], today, now)[0]!.current).toBe(0);
  });
});

describe('mind class', () => {
  const base = (over: Partial<ProgressionInput> = {}): ProgressionInput => ({
    now: NOW, today: TODAY, profile: MALE_80, disciplines: [], activities: [], evidence: [], milestones: [], totalXp: 0, ...over,
  });
  // Three training days a week for eight weeks: a full Discipline score.
  const training = Array.from({ length: 8 * 7 }, (_, d) => d).filter((d) => d % 7 < 3).map((d) => activity('running', { daysAgo: d, metrics: { distanceKm: 5 } }));
  const puzzles = Array.from({ length: 12 }, (_, i) => ({ gameKey: 'sudoku', level: 'hard', localDate: addDays(TODAY, -i), solvedAt: daysAgo(i) }));
  const seer = (r: ReturnType<typeof computeProgression>) => r.classes.find((c) => c.classKey === 'seer')!;

  it('unlocks from Focus and Discipline together', () => {
    expect(seer(computeProgression(base({ gameResults: puzzles }))).unlocked).toBe(false);
    expect(seer(computeProgression(base({ activities: training }))).unlocked).toBe(false);
    const both = seer(computeProgression(base({ activities: training, gameResults: puzzles })));
    expect(both.unlocked).toBe(true);
    expect(both.drivers.map((d) => d.attributeKey)).toEqual(['focus', 'discipline']);
  });

  it('never changes power or rank', () => {
    const without = computeProgression(base({ activities: training }));
    const withGames = computeProgression(base({ activities: training, gameResults: puzzles }));
    expect(withGames.power).toEqual(without.power);
    expect(withGames.rank).toEqual(without.rank);
    expect(withGames.evolutions).toEqual(without.evolutions);
  });
});
