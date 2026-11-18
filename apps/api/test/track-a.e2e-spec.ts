import { createAthlete, createTestApp, log, overview, resetData, run, type Athlete, type TestApp } from './helpers.js';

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
});
