import { createAthlete, createTestApp, type TestApp } from './helpers.js';

describe('edition transfer', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('exports a compressed bundle without credentials and rejects same-edition imports', async () => {
    const a = await createAthlete(t, 'Transfer');
    const exported = await t.api().get('/api/v1/edition-transfer/export').set(a.auth).expect(200);
    expect(exported.body.bundle).toEqual(expect.any(String));
    expect(exported.body).not.toHaveProperty('passwordHash');
    await t.api().post('/api/v1/edition-transfer/import').set(a.auth).send({ bundle: exported.body.bundle }).expect(400);
  });
});
