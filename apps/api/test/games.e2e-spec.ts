import { generateSudoku } from '@ascensis/engine';
import { createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

describe('mind games', () => {
  let t: TestApp;
  let ana: Athlete;
  const solve = (body: Record<string, unknown>, expected: number) => t.api().post('/api/v1/games/sudoku/solves').set(ana.auth).send(body).expect(expected);

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana');
  });
  afterAll(() => t.close());

  it('credits a solved puzzle with points, Focus and capped XP', async () => {
    const before = (await t.api().get('/api/v1/games').set(ana.auth).expect(200)).body;
    expect(before.games[0]).toMatchObject({ key: 'sudoku', totalPoints: 0 });
    expect(before.focus.current).toBeNull();

    const hard = generateSudoku(26, 11);
    const res = (await solve({ level: 'hard', puzzle: hard.puzzle, solution: hard.solution, durationSeconds: 600 }, 201)).body;
    expect(res).toMatchObject({ pointsAwarded: 5, xpAwarded: 15 });

    const after = (await t.api().get('/api/v1/games').set(ana.auth).expect(200)).body;
    expect(after.games[0].totalPoints).toBe(5);
    expect(after.games[0].levels.find((l: { key: string }) => l.key === 'hard').solved).toBe(1);
    expect(after.focus.current).toBeCloseTo((5 / 60) * 100, 1);
    expect(after.xp.today).toBe(15);

    // Focus is on the attributes list, but never part of power.
    const overview = (await t.api().get('/api/v1/progression').set(ana.auth).expect(200)).body;
    expect(overview.attributes.find((a: { key: string }) => a.key === 'focus')).toMatchObject({ layer: 'mind' });
    await t.api().get('/api/v1/progression/attributes/focus').set(ana.auth).expect(200);

    // Daily XP cap: 15 already paid, 30 a day.
    const second = generateSudoku(26, 12);
    expect((await solve({ level: 'hard', puzzle: second.puzzle, solution: second.solution, durationSeconds: 600 }, 201)).body.xpAwarded).toBe(15);
    const third = generateSudoku(32, 13);
    expect((await solve({ level: 'medium', puzzle: third.puzzle, solution: third.solution, durationSeconds: 300 }, 201)).body).toMatchObject({ pointsAwarded: 3, xpAwarded: 0 });
  });

  it('rejects replays, wrong grids, easy boards claimed as hard and instant solves', async () => {
    const p = generateSudoku(26, 11);
    await solve({ level: 'hard', puzzle: p.puzzle, solution: p.solution, durationSeconds: 600 }, 409);

    const fresh = generateSudoku(32, 21);
    const i = [...fresh.puzzle].indexOf('0');
    const wrong = fresh.solution.slice(0, i) + (fresh.solution[i] === '1' ? '2' : '1') + fresh.solution.slice(i + 1);
    await solve({ level: 'medium', puzzle: fresh.puzzle, solution: wrong, durationSeconds: 300 }, 422);

    const easy = generateSudoku(40, 22);
    await solve({ level: 'hard', puzzle: easy.puzzle, solution: easy.solution, durationSeconds: 300 }, 422);
    await solve({ level: 'easy', puzzle: easy.puzzle, solution: easy.solution, durationSeconds: 5 }, 422);
  });
});
