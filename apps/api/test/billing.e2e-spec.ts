import { EntitlementsService } from '../src/modules/billing/entitlements.service.js';
import { createAthlete, createTestApp, makeAdmin, type TestApp } from './helpers.js';

describe('paid features', () => {
  let t: TestApp;
  let enforce: (on: boolean) => void;
  beforeAll(async () => {
    t = await createTestApp();
    const service = t.app.get(EntitlementsService);
    let on = false;
    vi.spyOn(service, 'enforced', 'get').mockImplementation(() => on);
    enforce = (value) => { on = value; };
  });
  afterEach(() => enforce(false));
  afterAll(() => t.close());

  it('is open to everyone while billing is not enforced', async () => {
    const ana = await createAthlete(t, 'Beta');
    const me = (await t.api().get('/api/v1/me/entitlements').set(ana.auth).expect(200)).body;
    expect(me).toMatchObject({ enforced: false, features: { challenges: { active: true, source: 'beta' }, coach: { active: true, source: 'beta' } } });
    // Reaches validation, so the gate let it through.
    await t.api().post('/api/v1/challenges').set(ana.auth).send({}).expect(400);
  });

  it('needs an entitlement once enforced, and staff can grant and revoke free access', async () => {
    enforce(true);
    const ana = await createAthlete(t, 'Payer');
    const athlete = await createAthlete(t, 'Client');
    const admin = await makeAdmin(t, 'Billing');

    const blocked = (await t.api().post('/api/v1/challenges').set(ana.auth).send({}).expect(402)).body;
    expect(blocked).toMatchObject({ code: 'subscription_required', feature: 'challenges' });
    await t.api().post('/api/v1/coach/attestations/invite').set(ana.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(402);
    // Free side stays free: the athlete can still list challenges and coaching.
    await t.api().get('/api/v1/challenges').set(athlete.auth).expect(200);
    await t.api().get('/api/v1/coach/attestations').set(athlete.auth).expect(200);

    await t.api().post('/api/v1/admin/entitlements/comp').set(ana.auth).send({ userId: ana.id, features: ['coach'] }).expect(403);
    const granted = (await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: ana.id, features: ['coach'], note: 'tester' }).expect(201)).body;
    expect(granted.features.coach).toMatchObject({ active: true, source: 'comp' });
    expect(granted.features.challenges.active).toBe(false);
    await t.api().post('/api/v1/coach/attestations/invite').set(ana.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(201);
    await t.api().post('/api/v1/challenges').set(ana.auth).send({}).expect(402);

    // Expired grants do not count.
    await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: ana.id, features: ['challenges'], expiresAt: new Date(Date.now() - 60_000).toISOString() }).expect(201);
    await t.api().post('/api/v1/challenges').set(ana.auth).send({}).expect(402);

    await t.api().delete(`/api/v1/admin/entitlements/comp/${ana.id}/coach`).set(admin.auth).expect(200);
    await t.api().get('/api/v1/coach/clients').set(ana.auth).expect(402);
    // Admins are never gated.
    await t.api().get('/api/v1/coach/clients').set(admin.auth).expect(200);
  });
});
