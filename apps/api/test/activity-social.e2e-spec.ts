import { createAthlete, createTestApp, lift, log, resetData, run, type Athlete, type TestApp } from './helpers.js';

describe('tagging friends and kudos', () => {
  let t: TestApp;
  let ana: Athlete;
  let bruno: Athlete;
  let stranger: Athlete;

  const befriend = async (a: Athlete, b: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(a.auth).send({ userId: b.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(b.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(b.auth).expect(200);
  };

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana');
    bruno = await createAthlete(t, 'Bruno');
    stranger = await createAthlete(t, 'Mallory');
    await befriend(ana, bruno);
  });
  afterAll(() => t.close());

  it('only friends can be tagged, and a bad tag logs nothing', async () => {
    const before = await t.prisma.activity.count({ where: { userId: ana.id } });
    await t.api().post('/api/v1/activities').set(ana.auth).send({ ...run(1, 5, 30), tagUserIds: [stranger.id] }).expect(400);
    await t.api().post('/api/v1/activities').set(ana.auth).send({ typeKey: 'hydration', startedAt: new Date().toISOString(), metrics: { waterMl: 500 }, tagUserIds: [bruno.id] }).expect(400);
    expect(await t.prisma.activity.count({ where: { userId: ana.id } })).toBe(before);
  });

  it('a tagged friend can add the session to their own log, without notes or heart rate, and edit it', async () => {
    const logged = await log(t, ana, { ...run(1, 10, 55, { avgHeartRate: 160 }), notes: 'Private note', tagUserIds: [bruno.id] });
    const incoming = (await t.api().get('/api/v1/activity-tags').set(bruno.auth).expect(200)).body.items;
    expect(incoming).toHaveLength(1);
    expect(incoming[0]).toMatchObject({ from: { userId: ana.id }, activity: { typeKey: 'running', distanceKm: 10 } });
    await t.api().get('/api/v1/activity-tags').set(stranger.auth).expect(200).expect((r) => expect(r.body.items).toHaveLength(0));
    await t.api().post(`/api/v1/activity-tags/${incoming[0].id}/accept`).set(stranger.auth).expect(404);

    const accepted = (await t.api().post(`/api/v1/activity-tags/${incoming[0].id}/accept`).set(bruno.auth).expect(200)).body;
    const copyId = accepted.activity.id as string;
    expect(accepted.activity.userId).toBe(bruno.id);
    await t.api().post(`/api/v1/activity-tags/${incoming[0].id}/accept`).set(bruno.auth).expect(404);

    const copy = (await t.api().get(`/api/v1/activities/${copyId}`).set(bruno.auth).expect(200)).body;
    expect(copy.notes).toBeNull();
    expect(copy.metrics.distanceKm).toBe(10);
    expect(copy.metrics.avgHeartRate ?? null).toBeNull();
    expect(copy.taggedBy.userId).toBe(ana.id);

    await t.api().patch(`/api/v1/activities/${copyId}`).set(bruno.auth).send({ durationSec: 60 * 60 }).expect(200);
    const original = (await t.api().get(`/api/v1/activities/${logged.activity.id}`).set(ana.auth).expect(200)).body;
    expect(original.durationSec).toBe(55 * 60);
    expect(original.taggedFriends).toEqual([expect.objectContaining({ status: 'accepted', player: expect.objectContaining({ userId: bruno.id }) })]);
  });

  it('a tag can be declined', async () => {
    await log(t, ana, { ...lift(2, 'back_squat', 80, 5), tagUserIds: [bruno.id] });
    const [tag] = (await t.api().get('/api/v1/activity-tags').set(bruno.auth).expect(200)).body.items;
    await t.api().post(`/api/v1/activity-tags/${tag.id}/decline`).set(bruno.auth).expect(200);
    expect((await t.api().get('/api/v1/activity-tags').set(bruno.auth).expect(200)).body.items).toHaveLength(0);
  });

  it('friends give kudos with one emoji each; strangers and the athlete cannot', async () => {
    const { activity } = await log(t, ana, run(3, 6, 33));
    await t.api().put(`/api/v1/activities/${activity.id}/reaction`).set(stranger.auth).send({ emoji: '👏' }).expect(404);
    await t.api().put(`/api/v1/activities/${activity.id}/reaction`).set(ana.auth).send({ emoji: '👏' }).expect(404);
    await t.api().put(`/api/v1/activities/${activity.id}/reaction`).set(bruno.auth).send({ emoji: '💩' }).expect(400);

    await t.api().put(`/api/v1/activities/${activity.id}/reaction`).set(bruno.auth).send({ emoji: '👏' }).expect(200);
    const changed = (await t.api().put(`/api/v1/activities/${activity.id}/reaction`).set(bruno.auth).send({ emoji: '🔥' }).expect(200)).body.reactions;
    expect(changed).toEqual({ total: 1, counts: [{ emoji: '🔥', count: 1 }], mine: '🔥' });
    expect(await t.prisma.notification.count({ where: { userId: ana.id, title: 'Kudos' } })).toBe(1);

    const summary = (await t.api().get(`/api/v1/players/${ana.id}`).set(bruno.auth).expect(200)).body.publicSummary;
    expect(summary.recentActivities.find((a: { id: string }) => a.id === activity.id).reactions.mine).toBe('🔥');
    const who = (await t.api().get(`/api/v1/activities/${activity.id}/reactions`).set(ana.auth).expect(200)).body.items;
    expect(who).toEqual([expect.objectContaining({ emoji: '🔥', player: expect.objectContaining({ userId: bruno.id }) })]);

    await t.api().delete(`/api/v1/activities/${activity.id}/reaction`).set(bruno.auth).expect(200);
    expect((await t.api().get(`/api/v1/activities/${activity.id}`).set(ana.auth).expect(200)).body.reactions.total).toBe(0);
  });
});
