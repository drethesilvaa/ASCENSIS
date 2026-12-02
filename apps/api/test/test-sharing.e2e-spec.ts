import { createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

type TestItem = { kind: string; player: { userId: string }; test?: Record<string, unknown> };

describe('sharing test results with friends (R9)', () => {
  let t: TestApp;
  let me: Athlete;
  let friend: Athlete;
  let stranger: Athlete;

  const befriend = async (x: Athlete, y: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(x.auth).send({ userId: y.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(y.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(y.auth).expect(200);
  };
  const share = (a: Athlete, on: boolean) => t.api().patch('/api/v1/me/profile').set(a.auth).send({ publicTestResults: on }).expect(200);
  const record = (a: Athlete, typeKey: string, rawValue: number, source = 'standardized_test') =>
    t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey, rawValue, source }).expect(201);
  const friendsWhoTested = async (typeKey: string) => (await t.api().get(`/api/v1/assessments/${typeKey}/friends`).set(me.auth).expect(200)).body;
  const feedTests = async (include = 'daily,tests') =>
    ((await t.api().get(`/api/v1/feed?include=${include}`).set(me.auth).expect(200)).body.items as TestItem[]).filter((i) => i.kind === 'test');

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    me = await createAthlete(t, 'Viewer');
    friend = await createAthlete(t, 'Friend');
    stranger = await createAthlete(t, 'Stranger');
    await befriend(me, friend);
    await record(friend, 'max_pushups', 32);
    await record(friend, 'plank_hold', 60, 'self_reported');
    await record(stranger, 'max_pushups', 40);
    await share(stranger, true);
  });
  afterAll(() => t.close());

  it('shows nothing while the friend has not turned sharing on (the default)', async () => {
    expect(await friendsWhoTested('max_pushups')).toEqual({ count: 0, friends: [] });
    expect(await feedTests()).toHaveLength(0);
  });

  it('shows a sharing friend\'s score, never the raw value, and never a stranger', async () => {
    await share(friend, true);
    const list = await friendsWhoTested('max_pushups');
    expect(list.count).toBe(1);
    expect(list.friends[0].player.userId).toBe(friend.id);
    expect(typeof list.friends[0].score).toBe('number');
    expect(JSON.stringify(list)).not.toContain('rawValue');

    const items = await feedTests();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ player: { userId: friend.id }, test: { typeKey: 'max_pushups', name: 'Max push-ups' } });
    expect(items[0]!.test).not.toHaveProperty('rawValue');
  });

  it('leaves out self-reported, flagged and other tests, and older app builds', async () => {
    expect((await friendsWhoTested('plank_hold')).count).toBe(0);
    expect(await feedTests('daily')).toHaveLength(0);
    await t.prisma.assessment.updateMany({ where: { userId: friend.id, typeKey: 'max_pushups' }, data: { status: 'flagged' } });
    expect((await friendsWhoTested('max_pushups')).count).toBe(0);
    expect(await feedTests()).toHaveLength(0);
    await t.prisma.assessment.updateMany({ where: { userId: friend.id, typeKey: 'max_pushups' }, data: { status: 'accepted' } });
  });

  it('hides muted friends, and 404s for an unknown test', async () => {
    await t.prisma.mute.create({ data: { muterId: me.id, mutedId: friend.id } });
    expect((await friendsWhoTested('max_pushups')).count).toBe(0);
    await t.prisma.mute.deleteMany({ where: { muterId: me.id } });
    expect((await friendsWhoTested('max_pushups')).count).toBe(1);
    await t.api().get('/api/v1/assessments/no_such_test/friends').set(me.auth).expect(404);
  });
});
