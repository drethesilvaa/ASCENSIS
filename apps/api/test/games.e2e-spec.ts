import { dailySeed, generateMathSprint, generateSudoku, generateSudokuForLevel, gradeSudoku, type SudokuMove } from '@ascensis/engine';
import { ago, createAthlete, createTestApp, localDay, resetData, type Athlete, type TestApp } from './helpers.js';

/** A plausible move log filling every empty cell in order. */
const movesFor = (puzzle: string, solution: string, msPerCell = 4000, hints = 0): SudokuMove[] =>
  [...puzzle].flatMap((c, i) => (c === '0' ? [i] : [])).map((cell, k) => [cell, Number(solution[cell]), (k + 1) * msPerCell, k < hints ? 1 : 0] as const);

const sprint = (level: string, seed: number, right: number, wrong = 0, msEach = 2000) =>
  generateMathSprint(level, seed).slice(0, right + wrong).map((q, i) => [i < right ? q.answer : q.answer + 1, (i + 1) * msEach]);

describe('mind games', () => {
  let t: TestApp;
  let ana: Athlete;
  let ben: Athlete;
  let cy: Athlete;
  const sudoku = (who: Athlete, body: Record<string, unknown>, expected: number) => t.api().post('/api/v1/games/sudoku/solves').set(who.auth).send(body).expect(expected);
  const math = (who: Athlete, body: Record<string, unknown>, expected: number) => t.api().post('/api/v1/games/math/solves').set(who.auth).send(body).expect(expected);
  const overview = async (who: Athlete) => (await t.api().get('/api/v1/games').set(who.auth).expect(200)).body;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana');
    ben = await createAthlete(t, 'Ben');
    cy = await createAthlete(t, 'Cy');
    await t.prisma.friendship.create({ data: { requesterId: ana.id, addresseeId: ben.id, status: 'accepted' } });
  });
  afterAll(() => t.close());

  it('credits a Sudoku with points, Logic, Focus and capped XP, timed from its moves', async () => {
    const before = await overview(ana);
    expect(before.games.map((g: { key: string }) => g.key)).toEqual(['sudoku', 'math']);
    expect(before.traits.map((a: { key: string; current: null }) => [a.key, a.current])).toEqual([['logic', null], ['quickness', null], ['focus', null]]);

    const hard = generateSudokuForLevel('hard', 11);
    const moves = movesFor(hard.puzzle, hard.solution, 5000);
    const res = (await sudoku(ana, { level: 'hard', puzzle: hard.puzzle, solution: hard.solution, moves, durationSeconds: 1 }, 201)).body;
    // The client's own duration is ignored when moves are sent.
    expect(res).toMatchObject({ pointsAwarded: 5, xpAwarded: 15, result: { durationSeconds: Math.round(moves.at(-1)![2] / 1000), hints: 0 } });

    const after = await overview(ana);
    const sudokuGame = after.games.find((g: { key: string }) => g.key === 'sudoku');
    expect(sudokuGame.totalPoints).toBe(5);
    expect(sudokuGame.levels.find((l: { key: string }) => l.key === 'hard')).toMatchObject({ solved: 1, bestSeconds: res.result.durationSeconds });
    expect(after.traits.find((a: { key: string }) => a.key === 'logic').current).toBeCloseTo((5 / 60) * 100, 1);
    expect(after.traits.find((a: { key: string }) => a.key === 'focus').current).toBeCloseTo((1 / 12) * 100, 1);
    expect(after.xp.today).toBe(15);

    // The traits are on the attributes list, but never part of power.
    const progression = (await t.api().get('/api/v1/progression').set(ana.auth).expect(200)).body;
    expect(progression.attributes.find((a: { key: string }) => a.key === 'logic')).toMatchObject({ layer: 'mind' });
    await t.api().get('/api/v1/progression/attributes/logic').set(ana.auth).expect(200);
  });

  it('still accepts the older body without moves, but sets no best time', async () => {
    const p = generateSudokuForLevel('easy', 12);
    await sudoku(ana, { level: 'easy', puzzle: p.puzzle, solution: p.solution, durationSeconds: 300 }, 201);
    const easy = (await overview(ana)).games[0].levels.find((l: { key: string }) => l.key === 'easy');
    expect(easy).toMatchObject({ solved: 1, bestSeconds: null });
  });

  it('rejects replays, wrong grids, boards too easy for their level, forged move logs and too many hints', async () => {
    const p = generateSudokuForLevel('hard', 11);
    await sudoku(ana, { level: 'hard', puzzle: p.puzzle, solution: p.solution, moves: movesFor(p.puzzle, p.solution) }, 409);

    const fresh = generateSudokuForLevel('medium', 21);
    const i = [...fresh.puzzle].indexOf('0');
    const wrong = fresh.solution.slice(0, i) + (fresh.solution[i] === '1' ? '2' : '1') + fresh.solution.slice(i + 1);
    await sudoku(ana, { level: 'medium', puzzle: fresh.puzzle, solution: wrong, moves: movesFor(fresh.puzzle, wrong) }, 422);

    // Few enough numbers, but only singles needed: not Hard.
    let easyLooking = generateSudoku(26, 1);
    for (let s = 2; gradeSudoku(easyLooking.puzzle) !== 'easy'; s++) easyLooking = generateSudoku(26, s);
    const tooEasy = await sudoku(ana, { level: 'hard', puzzle: easyLooking.puzzle, solution: easyLooking.solution, moves: movesFor(easyLooking.puzzle, easyLooking.solution) }, 422);
    expect(tooEasy.body.message).toMatch(/too easy/);

    // Moves faster than a person can enter them, or that do not build the grid.
    await sudoku(ana, { level: 'medium', puzzle: fresh.puzzle, solution: fresh.solution, moves: movesFor(fresh.puzzle, fresh.solution, 100) }, 422);
    await sudoku(ana, { level: 'medium', puzzle: fresh.puzzle, solution: fresh.solution, moves: movesFor(fresh.puzzle, fresh.solution).slice(2) }, 422);
    await sudoku(ana, { level: 'medium', puzzle: fresh.puzzle, solution: fresh.solution, moves: movesFor(fresh.puzzle, fresh.solution, 4000, 4) }, 422);
    // Neither moves nor a duration.
    await sudoku(ana, { level: 'medium', puzzle: fresh.puzzle, solution: fresh.solution }, 400);
  });

  it('marks a math sprint on the server: a pass earns Speed and XP, a miss is recorded with nothing', async () => {
    const pass = (await math(ben, { level: 'medium', seed: 501, answers: sprint('medium', 501, 20, 1) }, 201)).body;
    expect(pass).toMatchObject({ pointsAwarded: 3, xpAwarded: 10, result: { score: 20, wrong: 1, durationSeconds: 60 } });
    const miss = (await math(ben, { level: 'medium', seed: 502, answers: sprint('medium', 502, 5) }, 201)).body;
    expect(miss).toMatchObject({ pointsAwarded: 0, xpAwarded: 0, result: { score: 5 } });

    const o = await overview(ben);
    expect(o.traits.find((a: { key: string }) => a.key === 'quickness').current).toBeCloseTo((3 / 60) * 100, 1);
    expect(o.games.find((g: { key: string }) => g.key === 'math').levels.find((l: { key: string }) => l.key === 'medium').bestScore).toBe(20);

    await math(ben, { level: 'medium', seed: 501, answers: sprint('medium', 501, 20) }, 409);
    await math(ben, { level: 'medium', seed: 503, answers: sprint('medium', 503, 40, 0, 100) }, 422);
    await math(ben, { level: 'medium', seed: 504, answers: sprint('medium', 504, 40, 0, 2000) }, 422); // past 60 s
  });

  it('accepts a result played offline on its own day, and refuses one too old to upload', async () => {
    const p = generateSudokuForLevel('easy', 31);
    const yesterday = (await sudoku(cy, { level: 'easy', puzzle: p.puzzle, solution: p.solution, moves: movesFor(p.puzzle, p.solution), playedAt: ago(1) }, 201)).body;
    expect(yesterday.result.localDate).toBe(localDay(1));
    const xp = await t.prisma.xpEntry.findFirst({ where: { userId: cy.id, sourceType: 'game' } });
    expect(xp?.localDate).toBe(localDay(1));
    // Yesterday's XP does not use up today's cap.
    expect((await overview(cy)).xp.today).toBe(0);

    const old = generateSudokuForLevel('easy', 32);
    await sudoku(cy, { level: 'easy', puzzle: old.puzzle, solution: old.solution, moves: movesFor(old.puzzle, old.solution), playedAt: ago(5) }, 422);
    await sudoku(cy, { level: 'easy', puzzle: old.puzzle, solution: old.solution, moves: movesFor(old.puzzle, old.solution), playedAt: new Date(Date.now() + 3_600_000).toISOString() }, 422);
  });

  it('runs the daily puzzles with a streak and a friends leaderboard', async () => {
    const today = localDay(0);
    const daily = generateSudokuForLevel('medium', dailySeed('sudoku', today));
    const o = await overview(ana);
    const d = o.games.find((g: { key: string }) => g.key === 'sudoku').daily;
    expect(d).toMatchObject({ date: today, level: 'medium', seed: dailySeed('sudoku', today), done: null });
    expect(o.streak).toEqual({ current: 0, best: 0, doneToday: false });

    // Not today's board, or dated to another day.
    const other = generateSudokuForLevel('medium', 77);
    await sudoku(ana, { level: 'medium', daily: today, puzzle: other.puzzle, solution: other.solution, moves: movesFor(other.puzzle, other.solution) }, 422);
    await sudoku(ana, { level: 'medium', daily: localDay(1), puzzle: daily.puzzle, solution: daily.solution, moves: movesFor(daily.puzzle, daily.solution) }, 422);

    // Ana (slower), Ben (faster, a friend) and Cy (fastest, but not Ana's friend).
    await sudoku(ana, { level: 'medium', daily: today, puzzle: daily.puzzle, solution: daily.solution, moves: movesFor(daily.puzzle, daily.solution, 6000) }, 201);
    await sudoku(ben, { level: 'medium', daily: today, puzzle: daily.puzzle, solution: daily.solution, moves: movesFor(daily.puzzle, daily.solution, 3000) }, 201);
    await sudoku(cy, { level: 'medium', daily: today, puzzle: daily.puzzle, solution: daily.solution, moves: movesFor(daily.puzzle, daily.solution, 2000) }, 201);
    await sudoku(ana, { level: 'medium', daily: today, puzzle: daily.puzzle, solution: daily.solution, moves: movesFor(daily.puzzle, daily.solution, 6000) }, 409);
    // A replay of the daily, faster this time, is refused with its own code and the first time stands.
    const replay = await t.api().post('/api/v1/games/sudoku/solves').set(ana.auth).send({ level: 'medium', daily: today, puzzle: daily.puzzle, solution: daily.solution, moves: movesFor(daily.puzzle, daily.solution, 1000) }).expect(409);
    expect(replay.body.code).toBe('daily_done');

    const after = await overview(ana);
    expect(after.streak).toEqual({ current: 1, best: 1, doneToday: true });

    // Mind medals: Ana has completed games, but no three-day streak yet.
    const medals = (await t.api().get('/api/v1/achievements').set(ana.auth).expect(200)).body.items as { key: string; category: string; unlockedAt: string | null }[];
    expect(medals.find((m) => m.key === 'first_solve')).toMatchObject({ category: 'mind', unlockedAt: expect.any(String) });
    expect(medals.find((m) => m.key === 'streak_3')!.unlockedAt).toBeNull();
    expect(after.games[0].daily.done).toMatchObject({ hints: 0 });

    const board = (await t.api().get('/api/v1/games/sudoku/daily').set(ana.auth).expect(200)).body;
    expect(board).toMatchObject({ gameKey: 'sudoku', date: today, friends: 1 });
    expect(board.entries.map((e: { player: { userId: string }; rank: number; me: boolean }) => [e.player.userId, e.rank, e.me])).toEqual([[ben.id, 1, false], [ana.id, 2, true]]);
    expect(board.unranked).toEqual([]);

    // A friend who used a hint is not ranked, but is still shown as finished.
    const di = await createAthlete(t, 'Di');
    await t.prisma.friendship.create({ data: { requesterId: ana.id, addresseeId: di.id, status: 'accepted' } });
    await sudoku(di, { level: 'medium', daily: today, puzzle: daily.puzzle, solution: daily.solution, moves: movesFor(daily.puzzle, daily.solution, 2500, 1) }, 201);
    const withHints = (await t.api().get('/api/v1/games/sudoku/daily').set(ana.auth).expect(200)).body;
    expect(withHints.entries.map((e: { player: { userId: string } }) => e.player.userId)).toEqual([ben.id, ana.id]);
    expect(withHints.unranked).toEqual([expect.objectContaining({ player: expect.objectContaining({ userId: di.id }), hints: 1, reason: 'hints', me: false })]);

    // The daily sprint, ranked by score.
    const seed = dailySeed('math', today);
    await math(ana, { level: 'medium', daily: today, seed: seed + 1, answers: sprint('medium', seed + 1, 20) }, 422);
    await math(ana, { level: 'medium', daily: today, seed, answers: sprint('medium', seed, 22) }, 201);
    await math(ben, { level: 'medium', daily: today, seed, answers: sprint('medium', seed, 18, 2) }, 201);
    const sprintBoard = (await t.api().get('/api/v1/games/math/daily').set(ben.auth).expect(200)).body;
    expect(sprintBoard.entries.map((e: { player: { userId: string }; score: number }) => [e.player.userId, e.score])).toEqual([[ana.id, 22], [ben.id, 18]]);

    await t.api().get('/api/v1/games/chess/daily').set(ana.auth).expect(404);
  });

  it('unlocks the streak medal from the best run of daily puzzles, played offline included', async () => {
    // Ben did today's daily above; add yesterday's and the day before's, each on its own day.
    for (const days of [1, 2]) {
      const date = localDay(days);
      const p = generateSudokuForLevel('medium', dailySeed('sudoku', date));
      await sudoku(ben, { level: 'medium', daily: date, puzzle: p.puzzle, solution: p.solution, moves: movesFor(p.puzzle, p.solution), playedAt: ago(days) }, 201);
    }
    expect((await overview(ben)).streak).toMatchObject({ current: 3, best: 3 });
    const medals = (await t.api().get('/api/v1/achievements').set(ben.auth).expect(200)).body.items as { key: string; unlockedAt: string | null }[];
    expect(medals.find((m) => m.key === 'streak_3')!.unlockedAt).not.toBeNull();
    expect(medals.find((m) => m.key === 'streak_7')!.unlockedAt).toBeNull();
  });
});
