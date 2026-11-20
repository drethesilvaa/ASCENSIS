import { createAthlete, createTestApp, log, resetData, run, type Athlete, type TestApp } from './helpers.js';

describe('recent activities on a profile', () => {
  let t: TestApp;
  let ana: Athlete;
  let bruno: Athlete;
  let stranger: Athlete;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana');
    bruno = await createAthlete(t, 'Bruno');
    stranger = await createAthlete(t, 'Mallory');
    await t.api().post('/api/v1/friends/requests').set(ana.auth).send({ userId: bruno.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(bruno.auth).expect(200);
    await log(t, ana, { ...run(2, 5, 28, { avgHeartRate: 151 }), notes: 'Knee felt sore' });
    await log(t, ana, run(1, 8, 44));
  });
  afterAll(() => t.close());

  it('friends see the latest events with headline numbers, never notes or heart rate', async () => {
    const summary = (await t.api().get(`/api/v1/players/${ana.id}`).set(bruno.auth).expect(200)).body.publicSummary;
    expect(summary.recentActivities).toHaveLength(2);
    expect(summary.recentActivities[0].activity.stats.distanceKm).toBe(8);
    expect(summary.recentActivities[1].activity.durationSec).toBe(28 * 60);
    const text = JSON.stringify(summary.recentActivities);
    expect(text).not.toContain('Knee felt sore');
    expect(summary.recentActivities[1].activity.stats.avgHeartRate).toBeNull();

    const own = (await t.api().get(`/api/v1/players/${ana.id}`).set(ana.auth).expect(200)).body.publicSummary;
    expect(own.recentActivities[1].activity.stats.avgHeartRate).toBe(151);
  });

  it('strangers see nothing, and the athlete can switch the list off', async () => {
    expect((await t.api().get(`/api/v1/players/${ana.id}`).set(stranger.auth).expect(200)).body.publicSummary).toBeNull();
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicRecentActivities: false }).expect(200);
    const summary = (await t.api().get(`/api/v1/players/${ana.id}`).set(bruno.auth).expect(200)).body.publicSummary;
    expect(summary.recentActivities).toBeNull();
  });
});
