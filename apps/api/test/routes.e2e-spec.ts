import { decodePolyline, encodePolyline, routeLengthM } from '@ascensis/engine';
import { ago, createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

/** A ~3 km loop-free run north from Lisbon, one point every ~20 m. */
const points = Array.from({ length: 150 }, (_, i) => ({ latitude: 38.7 + i * 0.00018, longitude: -9.14 + (i % 3) * 0.00002 }));
const route = encodePolyline(points);

describe('GPS routes of imported sessions', () => {
  let t: TestApp;
  let runner: Athlete;
  let friend: Athlete;

  const sync = (workouts: Record<string, unknown>[]) =>
    t.api().post('/api/v1/integrations/health/sync').set(runner.auth).send({ provider: 'health_connect', workouts, samples: [] });
  const imported = (extra: Record<string, unknown> = {}) => ({ externalId: 'hc-run-1', typeKey: 'running', startedAt: ago(1, 4), durationSec: 16 * 60, metrics: { distanceKm: 3 }, sourceApp: 'com.garmin.android.apps.connectmobile', ...extra });
  const activityId = async () => (await t.prisma.activity.findFirstOrThrow({ where: { userId: runner.id, externalId: 'hc-run-1' } })).id;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    runner = await createAthlete(t, 'Runner');
    friend = await createAthlete(t, 'Friend');
    await t.api().post('/api/v1/friends/requests').set(runner.auth).send({ userId: friend.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(friend.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(friend.auth).expect(200);
  });
  afterAll(() => t.close());

  it('fills in the route of a session imported before routes were read', async () => {
    await sync([imported()]).expect(201);
    expect(await t.prisma.activityRoute.count()).toBe(0);
    const res = (await sync([imported({ route })]).expect(201)).body;
    expect(res.summary.alreadyImported).toBe(1);
    expect(await t.prisma.activityRoute.findUniqueOrThrow({ where: { activityId: await activityId() } })).toMatchObject({ userId: runner.id, polyline: route, points: 150 });
  });

  it('stores a route recorded directly by the mobile app', async () => {
    const res = await t.api().post('/api/v1/activities').set(runner.auth).send({
      typeKey: 'running',
      startedAt: ago(0, 5),
      durationSec: 16 * 60,
      metrics: { distanceKm: 3 },
      route,
      force: true,
    }).expect(201);
    const stored = await t.prisma.activityRoute.findUniqueOrThrow({ where: { activityId: res.body.activity.id } });
    expect(stored).toMatchObject({ userId: runner.id, polyline: route, points: 150 });
  });

  it('refuses a route that does not match the logged distance', async () => {
    const res = await t.api().post('/api/v1/activities').set(runner.auth).send({
      typeKey: 'running', startedAt: ago(0, 7), durationSec: 50 * 60, metrics: { distanceKm: 10 }, route, force: true,
    }).expect(400);
    expect(res.body.code).toBe('route_invalid');
  });

  it('shows the athlete the whole route on the session', async () => {
    const detail = (await t.api().get(`/api/v1/activities/${await activityId()}`).set(runner.auth).expect(200)).body;
    expect(detail.route).toBe(route);
    const list = (await t.api().get('/api/v1/activities').set(runner.auth).expect(200)).body.items;
    expect(JSON.stringify(list)).not.toContain(route);
  });

  it('keeps routes from friends until shared, then trims the ends', async () => {
    const feedRoute = async () => (await t.api().get('/api/v1/feed').set(friend.auth).expect(200)).body.items[0].route;
    expect(await feedRoute()).toBeNull();
    await t.api().patch('/api/v1/me/profile').set(runner.auth).send({ publicActivityRoutes: true }).expect(200);
    const shared = await feedRoute();
    const trimmed = decodePolyline(shared)!;
    expect(routeLengthM(points) - routeLengthM(trimmed)).toBeGreaterThan(380);
    expect(trimmed[0]).not.toEqual(points[0]);
  });

  it('rejects routes that are not encoded polylines', async () => {
    await sync([imported({ externalId: 'hc-run-2', route: 'not a polyline' })]).expect(400);
  });

  it('deletes the route with the session', async () => {
    const id = await activityId();
    await t.api().delete(`/api/v1/activities/${id}`).set(runner.auth).expect(200);
    expect(await t.prisma.activityRoute.count({ where: { activityId: id } })).toBe(0);
  });
});
