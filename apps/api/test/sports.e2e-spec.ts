import { ago, createAthlete, createTestApp, log, resetData, type Athlete, type TestApp } from './helpers.js';

describe('sport hubs', () => {
  let t: TestApp;
  let ana: Athlete;
  let rui: Athlete;
  let stranger: Athlete;

  const befriend = async (a: Athlete, b: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(a.auth).send({ userId: b.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(b.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(b.auth).expect(200);
  };
  const lifting = (days: number, sets: [string, number, number][]) => ({ typeKey: 'strength_training', startedAt: ago(days), durationSec: 3600, metrics: { sets: sets.map(([exerciseKey, weightKg, reps]) => ({ exerciseKey, weightKg, reps })) } });

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana', { bodyweightKg: 70, disciplines: [{ key: 'strength', isPrimary: true }, { key: 'running' }] });
    rui = await createAthlete(t, 'Rui');
    stranger = await createAthlete(t, 'Mallory');
    await befriend(ana, rui);
    // Same day as the run: a hybrid combo needs both halves in one calendar month.
    await log(t, ana, lifting(2, [['back_squat', 100, 5], ['bench_press', 70, 5], ['deadlift', 130, 5]]));
    await log(t, ana, lifting(3, [['deadlift', 140, 5]]));
    await log(t, ana, { typeKey: 'running', startedAt: ago(2), durationSec: 1620, metrics: { distanceKm: 5 } });
  });
  afterAll(() => t.close());

  it('gives the athlete their lifts, with bodyweight-based strength', async () => {
    const s = (await t.api().get('/api/v1/sports/strength/summary').set(ana.auth).expect(200)).body;
    expect(s.sessions).toBe(2);
    expect(s.total.sum).toBeGreaterThan(300);
    expect(s.relative).toBeCloseTo(s.total.sum / 70, 1);
    expect(s.milestones.some((m: { key: string; reached: boolean }) => m.key === 'deadlift_2bw' && m.reached)).toBe(true);
  });

  it('shows a friend the lifts but never bodyweight', async () => {
    const seen = (await t.api().get(`/api/v1/sports/strength/players/${ana.id}`).set(rui.auth).expect(200)).body;
    expect(seen.shared).toBe(true);
    expect(seen.game.total.sum).toBeGreaterThan(300);
    expect(JSON.stringify(seen)).not.toMatch(/bodyweight|relative|_bw|2bw/i);
    await t.api().get(`/api/v1/sports/strength/players/${ana.id}`).set(stranger.auth).expect(404);
  });

  it('builds running and hybrid views', async () => {
    const run = (await t.api().get('/api/v1/sports/running/summary').set(ana.auth).expect(200)).body;
    expect(run).toMatchObject({ runs: 1, km: 5 });
    expect(run.milestones.find((m: { key: string }) => m.key === 'sub30_5k').reached).toBe(true);
    const hybrid = (await t.api().get('/api/v1/sports/hybrid/summary').set(ana.auth).expect(200)).body;
    expect(hybrid.weeks).toHaveLength(8);
    expect(hybrid.milestones.find((m: { key: string }) => m.key === 'combo_30_300').reached).toBe(true);
  });

  it('respects the training-summary switch and unknown sports', async () => {
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicActivitySummary: false }).expect(200);
    expect((await t.api().get(`/api/v1/sports/running/players/${ana.id}`).set(rui.auth).expect(200)).body).toEqual({ shared: false, game: null });
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicActivitySummary: true }).expect(200);
    await t.api().get('/api/v1/sports/football/summary').set(ana.auth).expect(404);
  });
});
