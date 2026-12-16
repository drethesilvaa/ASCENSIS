import { ago, createAthlete, createTestApp, localDay, resetData, type Athlete, type TestApp } from './helpers.js';

/** Test duel (R9, plan Phase 5.2): two friends, one standardized test, a week, the higher score wins. */
describe('test duels', () => {
  let t: TestApp;
  let ana: Athlete;
  let bruno: Athlete;
  let carla: Athlete;
  let stranger: Athlete;

  const befriend = async (x: Athlete, y: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(x.auth).send({ userId: y.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(y.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(y.auth).expect(200);
  };
  const record = (a: Athlete, rawValue: number, daysAgo: number, source = 'standardized_test', typeKey = 'max_pushups') =>
    t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey, rawValue, source, measuredAt: ago(daysAgo) }).expect(201);
  /**
   * Sends and accepts a duel whose week began eight days ago and is still open, so
   * results recorded now land inside it (days 8 to 2 ago once it is closed).
   */
  const duel = async (x: Athlete, y: Athlete, typeKey = 'max_pushups') => {
    const sent = (await t.api().post('/api/v1/rivalries').set(x.auth).send({ opponentId: y.id, metric: 'test', testKey: typeKey, durationDays: 28 }).expect(201)).body;
    await t.api().post(`/api/v1/rivalries/${sent.id}/accept`).set(y.auth).expect(200);
    await t.prisma.rivalry.update({ where: { id: sent.id }, data: { startsOn: localDay(8), endsOn: localDay(-1) } });
    return sent.id as string;
  };
  const view = async (a: Athlete, id: string) => (await t.api().get(`/api/v1/rivalries/${id}`).set(a.auth).expect(200)).body;
  /** Closes the week two days ago (past the settling grace everywhere), then opens the list, which settles it. */
  const settle = async (id: string, a: Athlete) => {
    await t.prisma.rivalry.update({ where: { id }, data: { endsOn: localDay(2) } });
    await t.api().get('/api/v1/rivalries').set(a.auth).expect(200);
  };
  const clearTests = () => t.prisma.assessment.deleteMany({ where: { typeKey: { in: ['max_pushups', 'plank_hold'] } } });

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana');
    bruno = await createAthlete(t, 'Bruno');
    carla = await createAthlete(t, 'Carla');
    stranger = await createAthlete(t, 'Stranger');
    await befriend(ana, bruno);
    await befriend(ana, carla);
  });
  afterAll(() => t.close());

  it('refuses a non-friend, a test that is not standardized and an unknown test', async () => {
    const res = await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: stranger.id, metric: 'test', testKey: 'max_pushups' }).expect(403);
    expect(res.body.message).toMatch(/friends/);
    await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: bruno.id, metric: 'test' }).expect(400);
    await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: bruno.id, metric: 'test', testKey: 'no_such_test' }).expect(400);
    expect(await t.prisma.rivalry.count()).toBe(0);
  });

  it('runs a week, names the test, and shows only scores while live', async () => {
    const sent = (await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: bruno.id, metric: 'test', testKey: 'max_pushups' }).expect(201)).body;
    expect(sent).toMatchObject({ status: 'pending', metric: 'test', metricName: 'Test duel', testKey: 'max_pushups', testName: 'Max push-ups', durationDays: 7, unit: 'pts' });
    // One open duel per pair, but a duel does not block an ordinary rivalry.
    await t.api().post('/api/v1/rivalries').set(bruno.auth).send({ opponentId: ana.id, metric: 'test', testKey: 'plank_hold' }).expect(409);
    const note = (await t.api().get('/api/v1/notifications').set(bruno.auth).expect(200)).body.items.find((n: { category: string }) => n.category === 'rivalry');
    expect(note.body).toMatch(/Max push-ups/);

    await t.api().post(`/api/v1/rivalries/${sent.id}/accept`).set(bruno.auth).expect(200);
    await t.prisma.rivalry.update({ where: { id: sent.id }, data: { startsOn: localDay(3), endsOn: localDay(-3) } });
    await record(ana, 35, 1);
    await record(bruno, 15, 2, 'self_reported'); // typed in: never counts
    const live = await view(ana, sent.id);
    expect(live.status).toBe('active');
    expect(live.myScore).toBeGreaterThan(0);
    expect(live.rivalScore).toBe(0);
    expect(Number.isInteger(live.myScore)).toBe(true);
    expect(live.daily.at(-1)).toMatchObject({ me: live.myScore, rival: 0 });
    expect(JSON.stringify(live)).not.toMatch(/rawValue|"35"/);
    await t.prisma.rivalry.update({ where: { id: sent.id }, data: { status: 'cancelled' } });
    await clearTests();
  });

  it('settles a win on the best standardized score inside the week', async () => {
    const id = await duel(ana, bruno);
    await record(ana, 20, 6);
    await record(ana, 42, 4); // best attempt counts
    await record(bruno, 30, 5);
    await record(bruno, 60, 12); // before the week: does not count
    await settle(id, bruno);

    const mine = await view(ana, id);
    const theirs = await view(bruno, id);
    expect(mine).toMatchObject({ status: 'completed', outcome: 'won', xpEarned: 150 });
    expect(theirs).toMatchObject({ status: 'completed', outcome: 'lost', xpEarned: 50 });
    expect(mine.myScore).toBeGreaterThan(mine.rivalScore);
    expect(theirs.myScore).toBe(mine.rivalScore);
    const anaBest = await t.prisma.assessment.findFirst({ where: { userId: ana.id, typeKey: 'max_pushups', rawValue: 42 } });
    expect(mine.myScore).toBe(Math.round(anaBest!.score));
    await clearTests();
  });

  it('draws when the scores match', async () => {
    const id = await duel(ana, bruno);
    await record(ana, 30, 4);
    await record(bruno, 30, 3);
    await settle(id, ana);
    const mine = await view(ana, id);
    expect(mine).toMatchObject({ status: 'completed', outcome: 'draw', xpEarned: 90 });
    expect(mine.myScore).toBe(mine.rivalScore);
    expect(mine.myScore).toBeGreaterThan(0);
    await clearTests();
  });

  it('with no result: the one who tested wins, and two no-shows draw with nothing paid', async () => {
    const oneSided = await duel(ana, carla);
    await record(carla, 10, 4);
    await record(ana, 40, 4, 'self_reported');
    await settle(oneSided, ana);
    expect(await view(ana, oneSided)).toMatchObject({ status: 'completed', outcome: 'lost', myScore: 0, xpEarned: 0 });
    expect(await view(carla, oneSided)).toMatchObject({ outcome: 'won', rivalScore: 0, xpEarned: 150 });
    await clearTests();

    const noShow = await duel(ana, carla);
    await settle(noShow, carla);
    expect(await view(ana, noShow)).toMatchObject({ status: 'completed', outcome: 'draw', myScore: 0, rivalScore: 0, xpEarned: 0 });
  });

  it('shows both sides every attempt only when both agreed, and hides it all across a block', async () => {
    const dora = await createAthlete(t, 'Dora');
    await befriend(ana, dora);
    const start = async (accept: object) => {
      const sent = (await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: dora.id, metric: 'test', testKey: 'max_pushups', shareValues: true }).expect(201)).body;
      await t.api().post(`/api/v1/rivalries/${sent.id}/accept`).set(dora.auth).send(accept).expect(200);
      await t.prisma.rivalry.update({ where: { id: sent.id }, data: { startsOn: localDay(3), endsOn: localDay(-3) } });
      return sent.id as string;
    };
    await t.prisma.rivalry.updateMany({ where: { status: { in: ['pending', 'active'] } }, data: { status: 'cancelled' } });

    // An older app accepts without the flag: points only.
    const old = await start({});
    await record(ana, 41, 1);
    await record(dora, 38, 1);
    await record(dora, 45, 1, 'self_reported');
    let mine = await view(dora, old);
    expect(mine).toMatchObject({ shareValues: false, rivalAttemptsVisible: false });
    expect(mine.attempts.map((a: { value: number }) => a.value).sort()).toEqual([38, 45]);
    // The target really is enough.
    expect(mine.target.draw).toBeLessThanOrEqual(41);
    expect(mine.target.lead).toBeGreaterThan(38);
    await t.prisma.rivalry.update({ where: { id: old }, data: { status: 'cancelled' } });

    const id = await start({ shareValues: true });
    mine = await view(dora, id);
    expect(mine).toMatchObject({ shareValues: true, rivalAttemptsVisible: true });
    expect(mine.attempts).toHaveLength(3);
    expect(mine.attempts.find((a: { value: number }) => a.value === 45)).toMatchObject({ mine: true, points: null, reason: 'estimate' });
    expect(mine.attempts.find((a: { value: number }) => a.value === 41)).toMatchObject({ mine: false, reason: null });
    expect(JSON.stringify(mine)).not.toMatch(/bodyweight|protocolDetails/);
    // A value from the rival's health data or training is never theirs to hand over.
    await t.prisma.assessment.updateMany({ where: { userId: ana.id, typeKey: 'max_pushups' }, data: { source: 'wearable_import' } });
    expect((await view(dora, id)).attempts.filter((a: { mine: boolean }) => !a.mine)).toHaveLength(0);
    await t.prisma.assessment.updateMany({ where: { userId: ana.id, typeKey: 'max_pushups' }, data: { source: 'standardized_test' } });
    // Once my last day is over there is nothing left to chase.
    await t.prisma.rivalry.update({ where: { id }, data: { endsOn: localDay(1) } });
    expect((await view(dora, id)).target).toBeNull();
    // Approved after settlement: it was not in the result, and says so.
    await t.prisma.rivalry.update({ where: { id }, data: { status: 'completed', completedAt: new Date(), challengerScore: 10, opponentScore: 61 } });
    expect((await view(dora, id)).attempts.find((a: { value: number }) => a.value === 41)).toMatchObject({ points: null, reason: 'after_settlement' });
    await t.prisma.rivalry.update({ where: { id }, data: { status: 'active', completedAt: null, endsOn: localDay(-3) } });

    await t.api().post('/api/v1/safety/block').set(ana.auth).send({ userId: dora.id }).expect(204);
    for (const who of [ana, dora]) {
      const after = await view(who, id);
      expect(after).toMatchObject({ rivalAttemptsVisible: false, daily: [], message: null });
      expect(after.attempts.every((a: { mine: boolean }) => a.mine)).toBe(true);
    }
    await clearTests();
  });

  it('cannot start once the friendship has ended', async () => {
    const sent = (await t.api().post('/api/v1/rivalries').set(bruno.auth).send({ opponentId: ana.id, metric: 'test', testKey: 'plank_hold' }).expect(201)).body;
    await t.prisma.friendship.deleteMany({ where: { OR: [{ requesterId: ana.id, addresseeId: bruno.id }, { requesterId: bruno.id, addresseeId: ana.id }] } });
    await t.api().post(`/api/v1/rivalries/${sent.id}/accept`).set(ana.auth).expect(403);
    expect((await view(ana, sent.id)).status).toBe('pending');
  });
});
