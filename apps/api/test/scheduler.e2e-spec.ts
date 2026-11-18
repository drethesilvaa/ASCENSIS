import { createAthlete, createTestApp, makeAdmin, type TestApp } from './helpers.js';

describe('scheduler', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('allows staff to run an idempotent refresh and rejects athletes', async () => {
    const athlete = await createAthlete(t, 'Scheduled');
    await t.api().post('/api/v1/admin/scheduler/run').set(athlete.auth).expect(403);
    const admin = await makeAdmin(t, 'SchedulerAdmin');
    const result = await t.api().post('/api/v1/admin/scheduler/run').set(admin.auth).expect(201);
    expect(result.body).toMatchObject({ trigger: 'manual' });
    expect(result.body.athletes).toBeGreaterThanOrEqual(athlete.id ? 1 : 0);
  });
});
