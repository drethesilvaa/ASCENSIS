import { createAthlete, createTestApp, log, resetData, run, type Athlete, type TestApp } from './helpers.js';

describe('friends feed', () => {
  let t: TestApp;
  let me: Athlete;
  let ana: Athlete;
  let bruno: Athlete;
  let stranger: Athlete;

  const befriend = async (a: Athlete, b: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(a.auth).send({ userId: b.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(b.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(b.auth).expect(200);
  };
  const feed = async (query = '') => (await t.api().get(`/api/v1/feed${query}`).set(me.auth).expect(200)).body;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    me = await createAthlete(t, 'Me');
    ana = await createAthlete(t, 'Ana');
    bruno = await createAthlete(t, 'Bruno');
    stranger = await createAthlete(t, 'Mallory');
    await befriend(me, ana);
    await befriend(me, bruno);
    await log(t, ana, { ...run(1, 5, 28, { avgHeartRate: 150 }), notes: 'Secret' });
    await log(t, ana, run(3, 8, 45));
    await log(t, bruno, run(2, 10, 55));
    await log(t, stranger, run(1, 3, 20));
    await log(t, me, run(1, 4, 22));
  });
  afterAll(() => t.close());

  it("shows friends' sessions newest first, without notes or heart rate, and pages through them", async () => {
    const all = await feed();
    expect(all.items.map((i: { player: { userId: string } }) => i.player.userId)).toEqual([ana.id, bruno.id, ana.id]);
    expect(JSON.stringify(all)).not.toContain('Secret');
    expect(all.items[0].activity.stats.avgHeartRate).toBeNull();
    expect(all.items[0].reactions).toEqual({ total: 0, counts: [], mine: null });

    const first = await feed('?limit=2');
    expect(first.items).toHaveLength(2);
    const second = await feed(`?limit=2&cursor=${encodeURIComponent(first.nextCursor)}`);
    expect(second.items.map((i: { id: string }) => i.id)).toEqual([all.items[2].id]);
    expect(second.nextCursor).toBeNull();
  });

  it('leaves out friends who keep activities private and friends you muted', async () => {
    await t.api().patch('/api/v1/me/profile').set(bruno.auth).send({ publicRecentActivities: false }).expect(200);
    await t.api().post('/api/v1/safety/mute').set(me.auth).send({ userId: ana.id }).expect(204);
    expect((await feed()).items).toHaveLength(0);
    await t.api().delete(`/api/v1/safety/mute/${ana.id}`).set(me.auth).expect(204);
    expect((await feed()).items).toHaveLength(2);
    await t.api().get('/api/v1/feed?cursor=nonsense').set(me.auth).expect(400);
  });
});
