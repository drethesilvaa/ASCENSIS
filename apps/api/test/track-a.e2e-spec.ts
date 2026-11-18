import { createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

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
});
