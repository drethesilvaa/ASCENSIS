import { decodePolyline, encodePolyline, routeLengthM } from '@ascensis/engine';
import { ago, createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

/** A ~3 km run north from Lisbon, one point every ~20 m. */
const points = Array.from({ length: 150 }, (_, i) => ({ latitude: 38.7 + i * 0.00018, longitude: -9.14 + (i % 3) * 0.00002 }));
const route = encodePolyline(points);

describe('Saved routes', () => {
  let t: TestApp;
  let runner: Athlete;
  let friend: Athlete;
  let stranger: Athlete;
  let sourceId: string;
  let routeId: string;

  const run = (who: Athlete, extra: Record<string, unknown>) =>
    t.api().post('/api/v1/activities').set(who.auth).send({ typeKey: 'running', durationSec: 16 * 60, metrics: { distanceKm: 3, elevationGainM: 42 }, force: true, ...extra });

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    runner = await createAthlete(t, 'Runner');
    friend = await createAthlete(t, 'Friend');
    stranger = await createAthlete(t, 'Stranger');
    await t.api().post('/api/v1/friends/requests').set(runner.auth).send({ userId: friend.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(friend.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(friend.auth).expect(200);
    sourceId = (await run(runner, { startedAt: ago(3, 7), route }).expect(201)).body.activity.id;
  });
  afterAll(() => t.close());

  it('saves the whole route of an own session, which becomes its first attempt', async () => {
    const saved = (await t.api().post('/api/v1/routes').set(runner.auth).send({ activityId: sourceId, name: 'River loop' }).expect(201)).body;
    routeId = saved.id;
    expect(saved).toMatchObject({ name: 'River loop', typeKey: 'running', polyline: route, elevationGainM: 42, fromFriend: false, attempts: 1, bestSec: 16 * 60 });
    expect(saved.distanceM).toBe(Math.round(routeLengthM(points)));
    const detail = (await t.api().get(`/api/v1/activities/${sourceId}`).set(runner.auth).expect(200)).body;
    expect(detail).toMatchObject({ savedAs: routeId, savedRouteId: routeId });
    // Saving the same session again gives back the same route.
    expect((await t.api().post('/api/v1/routes').set(runner.auth).send({ activityId: sourceId }).expect(201)).body.id).toBe(routeId);
  });

  it('counts sessions that followed it and keeps the fastest full one as best', async () => {
    await run(runner, { startedAt: ago(2, 7), durationSec: 15 * 60, savedRouteId: routeId }).expect(201);
    // Turned back halfway: an attempt, but not a record.
    await run(runner, { startedAt: ago(1, 7), durationSec: 6 * 60, metrics: { distanceKm: 1.4 }, savedRouteId: routeId }).expect(201);
    // Recorded on the watch with the route loaded, imported through Health.
    await t.api().post('/api/v1/integrations/health/sync').set(runner.auth).send({
      provider: 'apple_health',
      workouts: [{ externalId: 'watch-1', typeKey: 'running', startedAt: ago(0, 7), durationSec: 14 * 60 + 30, metrics: { distanceKm: 2.95 }, sourceApp: 'Ascensis', savedRouteId: routeId }],
      samples: [],
    }).expect(201);
    const list = (await t.api().get('/api/v1/routes').set(runner.auth).expect(200)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: routeId, attempts: 4, bestSec: 14 * 60 + 30 });
    const detail = (await t.api().get(`/api/v1/routes/${routeId}`).set(runner.auth).expect(200)).body;
    expect(detail.recent).toHaveLength(4);
    expect(detail.recent[0].durationSec).toBe(14 * 60 + 30);
  });

  it('ignores a route id that is not the athlete’s', async () => {
    const res = (await run(friend, { startedAt: ago(0, 9), savedRouteId: routeId }).expect(201)).body;
    expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: res.activity.id } })).savedRouteId).toBeNull();
  });

  it('saves a friend’s route only once they share routes, with the ends trimmed', async () => {
    await t.api().post('/api/v1/routes').set(friend.auth).send({ activityId: sourceId }).expect(404);
    await t.api().patch('/api/v1/me/profile').set(runner.auth).send({ publicActivityRoutes: true }).expect(200);
    await t.api().post('/api/v1/routes').set(stranger.auth).send({ activityId: sourceId }).expect(404);
    await t.api().patch('/api/v1/me/profile').set(runner.auth).send({ publicSessionDetails: false }).expect(200);
    await t.api().post('/api/v1/routes').set(friend.auth).send({ activityId: sourceId }).expect(404);
    await t.api().patch('/api/v1/me/profile').set(runner.auth).send({ publicSessionDetails: true }).expect(200);
    const saved = (await t.api().post('/api/v1/routes').set(friend.auth).send({ activityId: sourceId, name: 'Runner’s loop' }).expect(201)).body;
    expect(saved).toMatchObject({ fromFriend: true, attempts: 0, bestSec: null });
    expect(saved.polyline).not.toBe(route);
    expect(routeLengthM(points) - routeLengthM(decodePolyline(saved.polyline)!)).toBeGreaterThan(380);
  });

  it('renames and deletes; sessions that followed it stay', async () => {
    await t.api().patch(`/api/v1/routes/${routeId}`).set(friend.auth).send({ name: 'Mine now' }).expect(404);
    expect((await t.api().patch(`/api/v1/routes/${routeId}`).set(runner.auth).send({ name: 'Tagus loop' }).expect(200)).body.name).toBe('Tagus loop');
    await t.api().delete(`/api/v1/routes/${routeId}`).set(friend.auth).expect(404);
    await t.api().delete(`/api/v1/routes/${routeId}`).set(runner.auth).expect(200);
    expect(await t.prisma.activity.count({ where: { userId: runner.id, deletedAt: null } })).toBe(4);
    expect(await t.prisma.activity.count({ where: { savedRouteId: routeId } })).toBe(0);
  });
});
