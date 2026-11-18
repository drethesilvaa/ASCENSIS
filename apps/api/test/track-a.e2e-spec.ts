import { ago, createAthlete, createTestApp, lift, log, overview, resetData, run, type Athlete, type TestApp } from './helpers.js';

/** Track A (core loop): training preferences, wellbeing, pause mode, bodyweight history… */
describe('track A — core loop', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(() => t.close());

  describe('training preferences (A1 units)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Units');
    });

    it('defaults to metric', async () => {
      const res = await t.api().get('/api/v1/progression/preferences').set(a.auth).expect(200);
      expect(res.body).toMatchObject({ units: 'metric', weightUnit: null, distanceUnit: null, resolved: { weight: 'kg', distance: 'km', swim: 'm' } });
    });

    it('stores a system and per-quantity overrides, visible on /me', async () => {
      const res = await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ units: 'imperial', swimUnit: 'm' }).expect(200);
      expect(res.body.resolved).toEqual({ weight: 'lb', distance: 'mi', swim: 'm' });
      const back = await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ units: 'metric', distanceUnit: 'mi', swimUnit: null }).expect(200);
      expect(back.body.resolved).toEqual({ weight: 'kg', distance: 'mi', swim: 'm' });
      const me = await t.api().get('/api/v1/me').set(a.auth).expect(200);
      expect(me.body.profile).toMatchObject({ units: 'metric', distanceUnit: 'mi', swimUnit: null });
    });

    it('rejects unknown units and unknown fields', async () => {
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ weightUnit: 'stone' }).expect(400);
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ role: 'ADMIN' }).expect(400);
    });

    it('requires sign-in', async () => {
      await t.api().get('/api/v1/progression/preferences').expect(401);
    });
  });

  describe('wellbeing guardrails (A3)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Wellbeing');
    });

    it('is quiet for a normal day', async () => {
      await log(t, a, run(0, 5, 30, {}, 6));
      const res = await t.api().get('/api/v1/progression/wellbeing').set(a.auth).expect(200);
      expect(res.body.signals).toEqual([]);
      expect(res.body.resource.url).toMatch(/^https:\/\//);
    });

    it('checks in after four sessions in a day, without touching XP or power', async () => {
      for (const h of [4, 2, 0.5]) await log(t, a, run(0, 5, 30, {}, h));
      const before = await overview(t, a);
      const res = await t.api().get('/api/v1/progression/wellbeing').set(a.auth).expect(200);
      expect(res.body.signals.map((s: { key: string }) => s.key)).toEqual(['many_sessions_today']);
      expect(res.body.signals[0].showResource).toBe(true);
      const after = await overview(t, a);
      expect(after.character.totalXp).toBe(before.character.totalXp);
    });

    it('can be dismissed for a few days', async () => {
      const res = await t.api().post('/api/v1/progression/wellbeing/dismiss').set(a.auth).expect(200);
      expect(res.body.signals).toEqual([]);
      expect(Date.parse(res.body.dismissedUntil)).toBeGreaterThan(Date.now() + 2 * 86_400_000);
    });

    it('stores the hide-bodyweight preference', async () => {
      const res = await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ hideBodyweightViews: true }).expect(200);
      expect(res.body.hideBodyweightViews).toBe(true);
      const w = await t.api().get('/api/v1/progression/wellbeing').set(a.auth).expect(200);
      expect(w.body.hideBodyweightViews).toBe(true);
    });
  });

  describe('XP reasons and the daily meter (A5)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Ledger');
    });

    it('explains every result, including the unpaid third session', async () => {
      const first = await log(t, a, run(0, 5, 30, {}, 6));
      expect(first.xpExplanation.amount).toBeGreaterThan(0);
      expect(first.xpExplanation.reason).toMatch(/Running: 30 min/);
      expect(first.xpDay).toMatchObject({ trainingSessions: 1, nextSessionMultiplier: 0.5, activity: { cap: 300 } });
      await log(t, a, run(0, 5, 30, {}, 4));
      const third = await log(t, a, run(0, 5, 30, {}, 2));
      expect(third.xpExplanation).toEqual({ amount: 0, reason: expect.stringMatching(/beyond two sessions/) });
      expect(third.xpDay.nextSessionMultiplier).toBe(0);
    });

    it('explains a second meal log', async () => {
      const meal = { typeKey: 'nutrition', durationSec: 0, metrics: { meals: [{ name: 'Lunch', items: [{ name: 'Rice' }] }] } };
      await log(t, a, { ...meal, startedAt: new Date(Date.now() - 3 * 3600_000).toISOString() });
      const second = await log(t, a, { ...meal, startedAt: new Date(Date.now() - 3600_000).toISOString() });
      expect(second.xpExplanation.reason).toMatch(/first meal/);
    });

    it('puts the meter on the dashboard overview', async () => {
      const o = await overview(t, a);
      expect(o.xpDay.activity.earned).toBeGreaterThan(0);
      expect(o.xpDay.trainingSessions).toBe(3);
      expect(o.xpDay.lifestyle.earned).toBe(10);
    });
  });

  describe('batch logging, brick sessions and flags (A6)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Batcher');
    });

    it('logs the week in one request', async () => {
      const items = [1, 2, 3, 4].map((d) => run(d, 5, 30));
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ items }).expect(201);
      expect(res.body.activities).toHaveLength(4);
      expect(res.body.sessionGroupId).toBeNull();
      expect(res.body.progress.xp.gained).toBeGreaterThan(0);
    });

    it('rejects the whole batch and names the bad entry', async () => {
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ items: [run(5, 5, 30), run(6, 500, 30)] }).expect(422);
      expect(res.body.itemIndex).toBe(1);
      const list = await t.api().get('/api/v1/activities').query({ from: ago(6).slice(0, 10) }).set(a.auth).expect(200);
      expect(list.body.items.filter((x: { localDate: string }) => x.localDate <= ago(5).slice(0, 10))).toHaveLength(0);
    });

    it('pays a swim-bike-run brick as one session', async () => {
      const start = Date.now() - 5 * 3600_000;
      const leg = (typeKey: string, offsetMin: number, minutes: number, distanceKm: number) => ({ typeKey, startedAt: new Date(start + offsetMin * 60_000).toISOString(), durationSec: minutes * 60, metrics: { distanceKm } });
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ brick: true, items: [leg('swimming', 0, 30, 1.5), leg('cycling', 35, 60, 30), leg('running', 100, 30, 6)] }).expect(201);
      expect(res.body.sessionGroupId).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.body.xpDay.trainingSessions).toBe(3);
      const ledger = await t.prisma.xpEntry.findMany({ where: { userId: a.id, sourceId: { in: res.body.activities.map((x: { id: string }) => x.id) } } });
      expect(ledger).toHaveLength(3);
      expect(ledger.every((e) => e.amount > 0)).toBe(true);
    });

    it('refuses a brick with a non-training leg', async () => {
      const meal = { typeKey: 'nutrition', startedAt: ago(0, 1), durationSec: 0, metrics: { meals: [{ name: 'Lunch' }] } };
      await t.api().post('/api/v1/activities/batch').set(a.auth).send({ brick: true, items: [run(0, 5, 30, {}, 3), meal] }).expect(422);
    });

    it('records an assisted ride without evidence or records', async () => {
      const b = await createAthlete(t, 'Ebike');
      const res = await log(t, b, { typeKey: 'cycling', startedAt: ago(0, 3), durationSec: 3600, metrics: { distanceKm: 38 }, assisted: true });
      expect(res.activity).toMatchObject({ assisted: true, status: 'accepted' });
      expect(await t.prisma.assessment.count({ where: { activityId: res.activity.id } })).toBe(0);
      expect(await t.prisma.recordEntry.count({ where: { activityId: res.activity.id } })).toBe(0);
      expect(res.xpExplanation.amount).toBeGreaterThan(0);
    });

    it('returns the last session of a type with its sets', async () => {
      await log(t, a, lift(1, 'back_squat', 100, 5));
      const res = await t.api().get('/api/v1/activities/last').query({ typeKey: 'strength_training' }).set(a.auth).expect(200);
      expect(res.body.activity.sets[0]).toMatchObject({ exerciseKey: 'back_squat', weightKg: 100, reps: 5 });
      const none = await t.api().get('/api/v1/activities/last').query({ typeKey: 'rowing' }).set(a.auth).expect(200);
      expect(none.body.activity).toBeNull();
    });
  });
});
