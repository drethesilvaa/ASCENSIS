import { createAthlete, createTestApp, log, run, type TestApp } from './helpers.js';

describe('achievements follow the records behind them', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('takes back The First Step when the only activity is deleted, and gives it back on the next one', async () => {
    const a = await createAthlete(t, 'Undo');
    const has = () => t.prisma.userAchievement.count({ where: { userId: a.id, key: 'first_step' } });
    const res = await log(t, a, run(1, 5, 30));
    expect(await has()).toBe(1);

    await t.api().delete(`/api/v1/activities/${res.activity.id}`).set(a.auth).expect(200);
    expect(await has()).toBe(0);

    await log(t, a, run(0, 3, 20));
    expect(await has()).toBe(1);
  });
});
