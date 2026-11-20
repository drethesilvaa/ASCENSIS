import { describe, expect, it } from 'vitest';
import {
  addDays,
  checkSudokuMoves,
  checkSudokuSolution,
  computeMind,
  conditionMet,
  DEFAULT_ACHIEVEMENTS,
  computeProgression,
  dailySeed,
  dailyStreak,
  generateMathSprint,
  generateSudoku,
  generateSudokuForLevel,
  gradeAtLeast,
  gradeSudoku,
  MATH_SPRINT,
  scoreMathSprint,
  SUDOKU,
  sudokuClues,
  sudokuConflicts,
  type MathAnswer,
  type ProgressionInput,
  type SudokuMove,
} from '../src/index.js';
import { activity, daysAgo, MALE_80, NOW, TODAY } from './helpers.js';

/** A plausible move log filling every empty cell in order, `msPerCell` apart. */
const movesFor = (puzzle: string, solution: string, msPerCell = 4000, hints = 0): SudokuMove[] =>
  [...puzzle].flatMap((c, i) => (c === '0' ? [i] : [])).map((cell, k) => [cell, Number(solution[cell]), (k + 1) * msPerCell, k < hints ? 1 : 0] as const);

describe('sudoku', () => {
  it('is reproducible from its seed', () => {
    expect(generateSudoku(32, 99)).toEqual(generateSudoku(32, 99));
    expect(generateSudokuForLevel('hard', 99)).toEqual(generateSudokuForLevel('hard', 99));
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

describe('sudoku grading', () => {
  it('grades a singles-only puzzle easy and an empty-ish one expert', () => {
    expect(gradeSudoku(generateSudoku(40, 1).puzzle)).toBe('easy');
    // A known puzzle that needs more than singles ("Arto Inkala"-style, guess-heavy).
    expect(gradeSudoku('800000000003600000070090200050007000000045700000100030001000068008500010090000400')).toBe('expert');
  });

  for (const level of SUDOKU.levels) {
    it(`generates ${level.name} puzzles inside their grade, with one solution`, () => {
      for (const seed of [1, 2, 3, 4, 5]) {
        const p = generateSudokuForLevel(level.key, seed);
        expect(gradeAtLeast(p.grade, level.grade)).toBe(true);
        expect(gradeAtLeast(level.maxGrade, p.grade)).toBe(true);
        expect(gradeSudoku(p.puzzle)).toBe(p.grade);
        expect(sudokuClues(p.puzzle)).toBe(p.clues);
        expect(p.clues).toBeLessThanOrEqual(level.clues + 6);
        expect(checkSudokuSolution(p.puzzle, p.solution)).toEqual({ ok: true });
      }
    });
  }
});

describe('sudoku move logs', () => {
  const p = generateSudokuForLevel('medium', 42);

  it('accepts a plausible log and takes the duration from it', () => {
    const moves = movesFor(p.puzzle, p.solution);
    const r = checkSudokuMoves(p.puzzle, p.solution, moves);
    expect(r).toEqual({ ok: true, durationSeconds: Math.round(moves.at(-1)![2] / 1000), hints: 0 });
  });

  it('accepts corrections and counts hints', () => {
    const moves = movesFor(p.puzzle, p.solution, 4000, 2);
    const first = moves[0]!;
    const wrong = ((Number(p.solution[first[0]]) % 9) + 1) as number;
    // A wrong entry, erased and replaced later, still builds the same board.
    const withFix: SudokuMove[] = [[first[0], wrong, 500], [first[0], 0, 1500], ...moves];
    expect(checkSudokuMoves(p.puzzle, p.solution, withFix)).toMatchObject({ ok: true, hints: 2 });
    expect(checkSudokuMoves(p.puzzle, p.solution, movesFor(p.puzzle, p.solution, 4000, 4))).toEqual({ ok: false, reason: 'too_many_hints' });
  });

  it('rejects logs that do not build the board, touch a clue, run backwards or are inhumanly fast', () => {
    const moves = movesFor(p.puzzle, p.solution);
    expect(checkSudokuMoves(p.puzzle, p.solution, moves.slice(1))).toEqual({ ok: false, reason: 'mismatch' });
    const given = [...p.puzzle].findIndex((c) => c !== '0');
    expect(checkSudokuMoves(p.puzzle, p.solution, [[given, 1, 10], ...moves])).toEqual({ ok: false, reason: 'given_cell' });
    expect(checkSudokuMoves(p.puzzle, p.solution, [...moves.slice(0, -1), [moves.at(-1)![0], moves.at(-1)![1], 1]])).toEqual({ ok: false, reason: 'malformed' });
    expect(checkSudokuMoves(p.puzzle, p.solution, movesFor(p.puzzle, p.solution, 100))).toEqual({ ok: false, reason: 'too_fast' });
  });
});

describe('math sprint', () => {
  it('is reproducible, never negative and always exact', () => {
    expect(generateMathSprint('hard', 5)).toEqual(generateMathSprint('hard', 5));
    for (const level of MATH_SPRINT.levels) {
      for (const q of generateMathSprint(level.key, 77)) {
        expect(q.answer).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(q.answer)).toBe(true);
        expect(level.ops).toContain(q.op);
      }
    }
  });

  const answersFor = (level: string, seed: number, right: number, wrongCount: number, msEach = 2000): MathAnswer[] =>
    generateMathSprint(level, seed).slice(0, right + wrongCount).map((q, i) => [i < right ? q.answer : q.answer + 1, (i + 1) * msEach]);

  it('marks answers in order and passes at the level mark with enough accuracy', () => {
    expect(scoreMathSprint('medium', 9, answersFor('medium', 9, 20, 2))).toEqual({ ok: true, correct: 20, wrong: 2, passed: true, durationSeconds: 60 });
    expect(scoreMathSprint('medium', 9, answersFor('medium', 9, 10, 2))).toMatchObject({ ok: true, passed: false });
    // Enough right, but guessing: accuracy below 80%.
    expect(scoreMathSprint('medium', 9, answersFor('medium', 9, 16, 10, 1500))).toMatchObject({ ok: true, correct: 16, passed: false });
  });

  it('rejects answers past the time or faster than a person types', () => {
    expect(scoreMathSprint('easy', 1, answersFor('easy', 1, 30, 0, 2100))).toEqual({ ok: false, reason: 'too_long' });
    expect(scoreMathSprint('easy', 1, answersFor('easy', 1, 40, 0, 100))).toEqual({ ok: false, reason: 'too_fast' });
  });
});

describe('daily puzzle', () => {
  it('has one seed per game and day', () => {
    expect(dailySeed('sudoku', '2026-11-20')).toBe(dailySeed('sudoku', '2026-11-20'));
    expect(dailySeed('sudoku', '2026-11-20')).not.toBe(dailySeed('sudoku', '2026-11-21'));
    expect(dailySeed('sudoku', '2026-11-20')).not.toBe(dailySeed('math', '2026-11-20'));
  });

  it('counts the current and best streak', () => {
    const today = '2026-11-20';
    expect(dailyStreak([], today)).toEqual({ current: 0, best: 0, doneToday: false });
    // Yesterday and the day before: the streak is alive until today ends.
    expect(dailyStreak(['2026-11-19', '2026-11-18'], today)).toEqual({ current: 2, best: 2, doneToday: false });
    expect(dailyStreak(['2026-11-20', '2026-11-19', '2026-11-10', '2026-11-11', '2026-11-12'], today)).toEqual({ current: 2, best: 3, doneToday: true });
    expect(dailyStreak(['2026-11-17'], today).current).toBe(0);
  });
});

describe('mind traits', () => {
  const now = '2026-11-19T12:00:00Z';
  const today = '2026-11-19';
  const play = (gameKey: string, level: string, localDate: string, points?: number) => ({ gameKey, level, localDate, solvedAt: `${localDate}T10:00:00Z`, points });
  const value = (results: ReturnType<typeof play>[], key: string) => computeMind(results, today, now).find((a) => a.key === key)!.current;

  it('is unassessed before any game', () => {
    expect(computeMind([], today, now).map((a) => [a.key, a.current])).toEqual([['logic', null], ['quickness', null], ['focus', null]]);
  });

  it('gives each game its own trait, scaled by points', () => {
    const results = [play('sudoku', 'hard', today), play('sudoku', 'medium', today), play('sudoku', 'easy', today)];
    expect(value(results, 'logic')).toBe(15);
    expect(value(results, 'quickness')).toBeNull();
    expect(value(Array.from({ length: 20 }, () => play('sudoku', 'hard', today)), 'logic')).toBe(100);
    // A sprint below the pass mark is played, but earns no Speed.
    expect(value([play('math', 'hard', today, 0)], 'quickness')).toBe(0);
    expect(value([play('math', 'hard', today, 5)], 'quickness')).toBeCloseTo((5 / 60) * 100, 1);
  });

  it('scores Focus on days played across games, not volume', () => {
    const sameDay = Array.from({ length: 10 }, () => play('sudoku', 'hard', today));
    expect(value(sameDay, 'focus')).toBeCloseTo((1 / 12) * 100, 1);
    const spread = Array.from({ length: 12 }, (_, i) => play(i % 2 ? 'math' : 'sudoku', 'easy', addDays(today, -i * 2)));
    expect(value(spread, 'focus')).toBe(100);
  });

  it('drops to zero once the window passes', () => {
    expect(value([play('sudoku', 'hard', '2026-09-01')], 'logic')).toBe(0);
    expect(value([play('sudoku', 'hard', '2026-09-01')], 'focus')).toBe(0);
  });
});

describe('mind class', () => {
  const base = (over: Partial<ProgressionInput> = {}): ProgressionInput => ({
    now: NOW, today: TODAY, profile: MALE_80, disciplines: [], activities: [], evidence: [], milestones: [], totalXp: 0, ...over,
  });
  // Three training days a week for eight weeks: a full Discipline score.
  const training = Array.from({ length: 8 * 7 }, (_, d) => d).filter((d) => d % 7 < 3).map((d) => activity('running', { daysAgo: d, metrics: { distanceKm: 5 } }));
  // Both games on most days of the last four weeks.
  const games = Array.from({ length: 14 }, (_, i) => [
    { gameKey: 'sudoku', level: 'hard', localDate: addDays(TODAY, -i * 2), solvedAt: daysAgo(i * 2) },
    { gameKey: 'math', level: 'hard', localDate: addDays(TODAY, -i * 2), solvedAt: daysAgo(i * 2), points: 5 },
  ]).flat();
  const seer = (r: ReturnType<typeof computeProgression>) => r.classes.find((c) => c.classKey === 'seer')!;

  it('unlocks from the Mind traits and Discipline together', () => {
    expect(seer(computeProgression(base({ gameResults: games }))).unlocked).toBe(false);
    expect(seer(computeProgression(base({ activities: training }))).unlocked).toBe(false);
    const both = seer(computeProgression(base({ activities: training, gameResults: games })));
    expect(both.unlocked).toBe(true);
    expect(both.drivers.map((d) => d.attributeKey)).toEqual(['focus', 'logic', 'quickness', 'discipline']);
  });

  it('never changes power or rank', () => {
    const without = computeProgression(base({ activities: training }));
    const withGames = computeProgression(base({ activities: training, gameResults: games }));
    expect(withGames.power).toEqual(without.power);
    expect(withGames.rank).toEqual(without.rank);
    expect(withGames.evolutions).toEqual(without.evolutions);
  });
});

describe('mind achievements', () => {
  const base = { activitiesLogged: 0, activeWeeks: 0, level: 1, rankTier: 1, evolutionStage: 0, standardizedAssessments: 0, personalRecords: 0, questsCompleted: 0, disciplinesPractised: 0, maxDisciplineMasteryHours: 0, establishedAttributes: 0, rediscoveryStarted: false, guildMember: false, rivalriesCompleted: 0, rivalriesWon: 0, challengesCompleted: 0 };
  const met = (key: string, facts: Partial<typeof base> & Record<string, number>) => conditionMet(DEFAULT_ACHIEVEMENTS.find((a) => a.key === key)!.condition, { ...base, ...facts });

  it('unlock from games, hard Sudoku, sprints and the best streak', () => {
    expect(met('first_solve', {})).toBe(false);
    expect(met('first_solve', { gamesCompleted: 1 })).toBe(true);
    expect(met('games_25', { gamesCompleted: 24 })).toBe(false);
    expect(met('hard_logic', { hardSudokuSolved: 10 })).toBe(true);
    expect(met('quick_reckoner', { sprintsPassed: 25 })).toBe(true);
    expect(met('streak_7', { bestDailyStreak: 6 })).toBe(false);
    expect(met('streak_7', { bestDailyStreak: 7 })).toBe(true);
  });

  it('are all in the Mind category', () => {
    expect(DEFAULT_ACHIEVEMENTS.filter((a) => a.category === 'mind').map((a) => a.key)).toEqual(['streak_3', 'streak_7', 'streak_30', 'streak_100', 'first_solve', 'games_25', 'games_100', 'games_500', 'hard_logic', 'quick_reckoner']);
  });
});
