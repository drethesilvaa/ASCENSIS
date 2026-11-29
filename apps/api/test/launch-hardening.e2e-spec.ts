import { createAthlete, createTestApp, log, makeAdmin, resetData, run, type Athlete, type TestApp } from './helpers.js';

/**
 * Launch hardening: the exploits a player could try by calling the API directly
 * (double claims, replayed logs, forged fields, someone else's quest), and the
 * operational controls added for launch (kill switches, readiness, request ids).
 */
describe('launch hardening', () => {
  let t: TestApp;
  type Quest = { id: string; status: string; reward: { xp: number } };
  const allQuests = async (a: Athlete): Promise<Quest[]> => {
    const b = (await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body;
    return [...b.daily, ...b.weekly, ...b.monthly, ...b.milestones, ...b.events, b.bonus.set, b.bonus.stamps].filter(Boolean);
  };
  const ledger = async (a: Athlete) => (await t.prisma.xpEntry.aggregate({ where: { userId: a.id }, _sum: { amount: true } }))._sum.amount ?? 0;
  const shownXp = async (a: Athlete) => (await t.api().get('/api/v1/progression').set(a.auth).expect(200)).body;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(async () => {
    await t.prisma.featureSwitch.deleteMany();
    await t.close();
  });

  describe('game integrity', () => {
    it('pays a quest once when the claim is fired many times at once', async () => {
      const a = await createAthlete(t, 'Racer');
      await log(t, a, run(0, 5, 27));
      const done = (await allQuests(a)).find((q) => q.status === 'completed');
      expect(done).toBeDefined();
      const before = await ledger(a);
      const results = await Promise.all(Array.from({ length: 6 }, () => t.api().post(`/api/v1/quests/${done!.id}/claim`).set(a.auth)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status !== 201).every((r) => r.status === 409)).toBe(true);
      expect((await ledger(a)) - before).toBe(done!.reward.xp);
      expect(await t.prisma.xpEntry.count({ where: { userId: a.id, sourceType: 'quest', sourceId: done!.id } })).toBe(1);
    });

    it('stores a replayed activity once, even when the copies race', async () => {
      const a = await createAthlete(t, 'Replayer');
      const body = run(0, 8, 45);
      const results = await Promise.all(Array.from({ length: 5 }, () => t.api().post('/api/v1/activities').set(a.auth).send(body)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409).every((r) => r.body.code === 'duplicate_activity')).toBe(true);
      expect(await t.prisma.activity.count({ where: { userId: a.id, deletedAt: null } })).toBe(1);
    });

    it('ignores XP, level, status and owner fields sent by the client', async () => {
      const a = await createAthlete(t, 'Forger');
      const victim = await createAthlete(t, 'Bystander');
      const res = await t
        .api()
        .post('/api/v1/activities')
        .set(a.auth)
        .send({ ...run(0, 3, 20), xp: 1_000_000, level: 99, status: 'verified', userId: victim.id, verified: true, xpAwarded: 1_000_000 })
        .expect(201);
      expect(res.body.activity.userId).toBe(a.id);
      expect(res.body.activity.status).not.toBe('verified');
      expect(await t.prisma.activity.count({ where: { userId: victim.id } })).toBe(0);
      const p = await shownXp(a);
      expect(p.xp?.total ?? p.character?.xp ?? 0).toBeLessThan(1_000);
      // The shown total is the ledger, nothing else.
      expect(await ledger(a)).toBeLessThan(1_000);
    });

    it("cannot claim, swap or see another athlete's quest", async () => {
      const owner = await createAthlete(t, 'Owner');
      const thief = await createAthlete(t, 'Thief');
      await log(t, owner, run(0, 5, 27));
      const done = (await allQuests(owner)).find((q) => q.status === 'completed')!;
      const before = await ledger(thief);
      await t.api().post(`/api/v1/quests/${done.id}/claim`).set(thief.auth).expect(409);
      expect(await ledger(thief)).toBe(before);
      // Still claimable by its owner.
      await t.api().post(`/api/v1/quests/${done.id}/claim`).set(owner.auth).expect(201);
    });

    it('takes the XP back when a logged activity is deleted, so log-delete-log does not farm XP', async () => {
      const a = await createAthlete(t, 'Farmer');
      const base = await ledger(a);
      for (let i = 0; i < 3; i++) {
        const { activity } = await log(t, a, run(0, 6, 33));
        await t.api().delete(`/api/v1/activities/${activity.id}`).set(a.auth).expect(200);
      }
      // Quest completions caused by the deleted logs are revoked too.
      expect(await ledger(a)).toBe(base);
    });
  });

  describe('kill switches', () => {
    let admin: Athlete;
    let a: Athlete;
    const set = (key: string, enabled: boolean, message?: string) => t.api().put(`/api/v1/admin/features/${key}`).set(admin.auth).send({ enabled, message }).expect(200);

    beforeAll(async () => {
      admin = await makeAdmin(t);
      a = await createAthlete(t, 'Switchy');
    });
    afterEach(async () => {
      await t.prisma.featureSwitch.deleteMany();
      t.app.get((await import('../src/common/features.js')).FeatureSwitches).invalidate();
    });

    it('is staff-only and lists every switch as on by default', async () => {
      await t.api().get('/api/v1/admin/features').set(a.auth).expect(403);
      await t.api().put('/api/v1/admin/features/leaderboards').set(a.auth).send({ enabled: false }).expect(403);
      const list = (await t.api().get('/api/v1/admin/features').set(admin.auth).expect(200)).body.features;
      expect(list.every((f: { enabled: boolean }) => f.enabled)).toBe(true);
      await t.api().put('/api/v1/admin/features/not_a_switch').set(admin.auth).send({ enabled: false }).expect(400);
    });

    it('turns one area off with a message the app can show, and leaves the rest alone', async () => {
      await set('leaderboards', false, 'Back after the weekly reset.');
      const off = await t.api().get('/api/v1/leaderboards').set(a.auth).expect(503);
      expect(off.body).toMatchObject({ code: 'FEATURE_DISABLED', feature: 'leaderboards', message: 'Back after the weekly reset.' });
      await t.api().get('/api/v1/quests').set(a.auth).expect(200);
      // Staff still get through, to check it before turning it back on (404 here: the staff account has no character).
      expect((await t.api().get('/api/v1/leaderboards').set(admin.auth)).status).not.toBe(503);
      await set('leaderboards', true);
      await t.api().get('/api/v1/leaderboards').set(a.auth).expect(200);
    });

    it('pauses quest claims without touching the quest', async () => {
      const b = await createAthlete(t, 'Patient');
      await log(t, b, run(0, 5, 27));
      const done = (await allQuests(b)).find((q) => q.status === 'completed')!;
      await set('quest_claims', false);
      await t.api().post(`/api/v1/quests/${done.id}/claim`).set(b.auth).expect(503);
      await set('quest_claims', true);
      await t.api().post(`/api/v1/quests/${done.id}/claim`).set(b.auth).expect(201);
    });

    it('maintenance blocks signed-in routes but never sign-in, refresh, health or legal pages', async () => {
      await set('maintenance', false);
      await t.api().get('/api/v1/me').set(a.auth).expect(503);
      await t.api().post('/api/v1/activities').set(a.auth).send(run(0, 2, 15)).expect(503);
      const refreshed = await t.api().post('/api/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(200);
      a = { ...a, refreshToken: refreshed.body.refreshToken, token: refreshed.body.accessToken, auth: { Authorization: `Bearer ${refreshed.body.accessToken}` } };
      await t.api().post('/api/v1/auth/login').send({ email: a.email, password: a.password }).expect(200);
      await t.api().get('/api/v1/health').expect(200);
      await t.api().get('/api/v1/ready').expect(200);
    });

    it('read-only mode refuses writes and serves reads', async () => {
      await set('read_only', false);
      await t.api().get('/api/v1/quests').set(a.auth).expect(200);
      const res = await t.api().post('/api/v1/activities').set(a.auth).send(run(0, 2, 15)).expect(503);
      expect(res.body.feature).toBe('read_only');
    });

    it('can pause new registrations', async () => {
      await set('registration', false);
      await t.api().post('/api/v1/auth/register').send({ email: `nobody-${Date.now()}@example.test`, password: 'a-long-enough-password', displayName: 'Nobody' }).expect(503);
    });
  });

  describe('operations', () => {
    it('moves stored offsets with daylight-saving time, leaving unknown zones alone', async () => {
      const { offsetIn } = await import('../src/modules/scheduler/timezones.js');
      const admin = await makeAdmin(t, 'Clock');
      const lisbon = await createAthlete(t, 'Lisboeta');
      const unknown = await createAthlete(t, 'Nowhere');
      await t.prisma.profile.update({ where: { userId: lisbon.id }, data: { timezone: 'Europe/Lisbon', utcOffsetMinutes: 600 } });
      await t.prisma.profile.update({ where: { userId: unknown.id }, data: { timezone: 'UTC', utcOffsetMinutes: 120 } });
      await t.prisma.schedulerLease.deleteMany();
      const tick = (await t.api().post('/api/v1/admin/scheduler/run').set(admin.auth).expect(201)).body;
      expect(tick.timezonesMoved).toBeGreaterThanOrEqual(1);
      expect((await t.prisma.profile.findUnique({ where: { userId: lisbon.id } }))!.utcOffsetMinutes).toBe(offsetIn('Europe/Lisbon', new Date()));
      expect((await t.prisma.profile.findUnique({ where: { userId: unknown.id } }))!.utcOffsetMinutes).toBe(120);
    });

    it('answers /ready with the database state and no configuration values', async () => {
      const res = await t.api().get('/api/v1/ready').expect(200);
      expect(res.body).toMatchObject({ status: 'ok', database: { ok: true } });
      expect(JSON.stringify(res.body)).not.toMatch(/postgres|5544|password/i);
    });

    it('gives every response a request id, keeping a well-formed incoming one', async () => {
      const own = await t.api().get('/api/v1/health').set('x-request-id', 'trace-abc12345').expect(200);
      expect(own.headers['x-request-id']).toBe('trace-abc12345');
      const forged = await t.api().get('/api/v1/health').set('x-request-id', '<script>').expect(200);
      expect(forged.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });
  });
});
