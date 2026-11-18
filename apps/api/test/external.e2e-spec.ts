import { createAthlete, createTestApp, type TestApp } from './helpers.js';

describe('external OAuth imports', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('keeps Strava and Garmin disabled until credentials and the feature flag exist', async () => {
    const a = await createAthlete(t, 'OAuth');
    await t.api().get('/api/v1/integrations/external/strava').set(a.auth).expect(200).expect((res) => expect(res.body).toMatchObject({ provider: 'strava', enabled: false, connection: null }));
    await t.api().get('/api/v1/integrations/external/strava/connect').set(a.auth).expect(503);
    await t.api().get('/api/v1/integrations/external/garmin/connect').set(a.auth).expect(503);
  });
});
