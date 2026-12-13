import { ago, createAthlete, createTestApp, log, overview, resetData, run, type Athlete, type TestApp } from './helpers.js';

describe('health platform sync', () => {
  let t: TestApp;
  let a: Athlete;
  let manualId: string;

  const payload = () => ({
    provider: 'apple_health',
    grantedScopes: ['workouts', 'sleep', 'heartRate'],
    workouts: [
      // The same run Alice already logged by hand, as recorded by her watch.
      { externalId: 'hk-run-1', typeKey: 'running', startedAt: ago(1, 5), durationSec: 29 * 60, metrics: { distanceKm: 5.02, avgHeartRate: 158 }, sourceApp: 'Workout', sourceDevice: 'Watch' },
      // A new ride.
      { externalId: 'hk-ride-1', typeKey: 'cycling', startedAt: ago(2, 4), durationSec: 60 * 60, metrics: { distanceKm: 25 }, sourceApp: 'Workout' },
      // Corrupt data: 40 km run in 30 minutes.
      { externalId: 'hk-bad-1', typeKey: 'running', startedAt: ago(3, 4), durationSec: 30 * 60, metrics: { distanceKm: 40 } },
      { externalId: 'hk-sleep-1', typeKey: 'sleep', startedAt: ago(1, 12), durationSec: 7.5 * 3600, metrics: {} },
    ],
    samples: [
      { externalId: 'hk-rhr-1', kind: 'resting_hr', value: 52, measuredAt: ago(1, 6) },
      { externalId: 'hk-rhr-2', kind: 'resting_hr', value: 54, measuredAt: ago(1, 5) }, // same day → one kept
      { externalId: 'hk-hrv-1', kind: 'hrv_rmssd', value: 68, measuredAt: ago(1, 6) },
    ],
  });

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    a = await createAthlete(t, 'Synced');
    manualId = (await log(t, a, { ...run(1, 5, 28), startedAt: ago(1, 5) })).activity.id;
  });
  afterAll(() => t.close());

  it('imports new records, validates them like manual ones and never double-counts', async () => {
    const res = (await t.api().post('/api/v1/integrations/health/sync').set(a.auth).send(payload()).expect(201)).body;
    expect(res.summary).toMatchObject({ received: 7, imported: 2, duplicates: 2, rejected: 1, alreadyImported: 0, samplesImported: 2 });
    expect(res.rejectedDetails[0]).toMatchObject({ externalId: 'hk-bad-1' });
    expect(res.rejectedDetails[0].issues.map((i: { code: string }) => i.code)).toContain('speed_impossible');

    // The watch's copy of the manual run is kept for attribution but not counted.
    const dup = await t.prisma.activity.findFirstOrThrow({ where: { userId: a.id, externalId: 'hk-run-1' } });
    expect(dup).toMatchObject({ status: 'duplicate', duplicateOfId: manualId, source: 'apple_health', sourceApp: 'Workout', sourceDevice: 'Watch' });
    expect(await t.prisma.assessment.count({ where: { activityId: dup.id } })).toBe(0);
    expect(await t.prisma.xpEntry.count({ where: { userId: a.id, sourceId: dup.id } })).toBe(0);

    const list = (await t.api().get('/api/v1/activities').set(a.auth).expect(200)).body.items;
    expect(list.map((x: { typeKey: string }) => x.typeKey).sort()).toEqual(['cycling', 'running', 'sleep']);
    expect(list.find((x: { typeKey: string }) => x.typeKey === 'cycling')).toMatchObject({ source: 'apple_health', status: 'accepted' });
  });

  it('treats imported data as device evidence, never as a verified result', async () => {
    const evidence = await t.prisma.assessment.findMany({ where: { userId: a.id, source: 'wearable_import' } });
    expect(evidence.length).toBeGreaterThanOrEqual(3);
    expect(evidence.every((e) => e.status !== 'verified')).toBe(true);
    const o = await overview(t, a);
    const recovery = o.attributes.find((x: { key: string }) => x.key === 'recovery');
    expect(recovery.current).not.toBeNull();
    expect(recovery.confidenceLevel).not.toBe('established');
  });

  it('is idempotent: syncing the same records again changes nothing', async () => {
    const xpBefore = (await overview(t, a)).character.totalXp;
    const res = (await t.api().post('/api/v1/integrations/health/sync').set(a.auth).send(payload()).expect(201)).body;
    // Five records are recognised by their external id; the second same-day
    // resting-HR sample is again folded into the first; the corrupt run is again rejected.
    expect(res.summary).toMatchObject({ imported: 0, samplesImported: 0, rejected: 1, alreadyImported: 5, duplicates: 1 });
    expect((await overview(t, a)).character.totalXp).toBe(xpBefore);
    expect(await t.prisma.activity.count({ where: { userId: a.id, deletedAt: null, status: { in: ['accepted', 'flagged'] } } })).toBe(3);
  });

  it('reports connection status with source attribution', async () => {
    const status = (await t.api().get('/api/v1/integrations/health').set(a.auth).expect(200)).body;
    expect(status.connections[0]).toMatchObject({ provider: 'apple_health', status: 'connected' });
    expect(status.connections[0].lastSyncAt).not.toBeNull();
    expect(status.recentSyncs).toHaveLength(2);
  });

  it('imported activities cannot be edited, only annotated or deleted', async () => {
    const ride = await t.prisma.activity.findFirstOrThrow({ where: { userId: a.id, externalId: 'hk-ride-1' } });
    await t.api().patch(`/api/v1/activities/${ride.id}`).set(a.auth).send({ durationSec: 7200 }).expect(409);
    const noted = (await t.api().patch(`/api/v1/activities/${ride.id}`).set(a.auth).send({ notes: 'Windy.' }).expect(200)).body;
    expect(noted.activity.notes).toBe('Windy.');
    expect(noted.activity.metrics.distanceKm).toBe(25); // a note-only edit leaves the measurements alone
  });

  it('disconnecting with purge removes imported data and recalculates', async () => {
    const res = (await t.api().delete('/api/v1/integrations/health/apple_health?purge=true').set(a.auth).expect(200)).body;
    expect(res.removed).toBeGreaterThanOrEqual(3);
    const list = (await t.api().get('/api/v1/activities').set(a.auth).expect(200)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(manualId);
    expect(await t.prisma.assessment.count({ where: { userId: a.id, source: 'wearable_import' } })).toBe(0);
    const o = await overview(t, a);
    expect(o.attributes.find((x: { key: string }) => x.key === 'recovery').current).toBeNull();
  });

  it('rejects malformed payloads and unknown providers', async () => {
    await t.api().post('/api/v1/integrations/health/sync').set(a.auth).send({ provider: 'fitbit', workouts: [] }).expect(400);
    await t.api().post('/api/v1/integrations/health/sync').set(a.auth).send({ provider: 'health_connect', workouts: [{ typeKey: 'running' }] }).expect(400);
    await t.api().post('/api/v1/integrations/health/sync').send(payload()).expect(401);
  });
});

describe('the same run from the phone, a Garmin and Samsung Health', () => {
  let t: TestApp;
  let a: Athlete;
  const ROUTE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
  const GARMIN = 'com.garmin.android.apps.connectmobile';
  const sync = async (workouts: object[]) => (await t.api().post('/api/v1/integrations/health/sync').set(a.auth).send({ provider: 'health_connect', workouts, samples: [] }).expect(201)).body.summary;
  const metricsOf = async (id: string) => (await t.prisma.activity.findUniqueOrThrow({ where: { id } })).metrics as Record<string, unknown>;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    a = await createAthlete(t, 'Garmin');
  });
  afterAll(() => t.close());

  it('a run recorded on the phone takes the Garmin copy\'s heart rate, climb, splits and route, and keeps its own distance', async () => {
    const startedAt = ago(1, 5);
    const phoneId = (await log(t, a, { ...run(1, 5, 28), startedAt })).activity.id;
    const summary = await sync([
      { externalId: 'hc-garmin-1', typeKey: 'running', startedAt, durationSec: 28 * 60 + 20, metrics: { distanceKm: 5.08, avgHeartRate: 152, maxHeartRate: 178, elevationGainM: 64, splitsSecPerKm: [330, 335, 340, 332, 338] }, sourceApp: GARMIN, route: ROUTE },
    ]);
    expect(summary).toMatchObject({ duplicates: 1, enriched: 1, imported: 0 });
    expect(await metricsOf(phoneId)).toMatchObject({ distanceKm: 5, avgHeartRate: 152, maxHeartRate: 178, elevationGainM: 64, splitsSecPerKm: [330, 335, 340, 332, 338] });
    expect(await t.prisma.activityRoute.findUnique({ where: { activityId: phoneId } })).toMatchObject({ polyline: ROUTE });
    // Still one run counted.
    expect(await t.prisma.activity.count({ where: { userId: a.id, typeKey: 'running', status: { in: ['accepted', 'flagged'] }, deletedAt: null } })).toBe(1);

    // Samsung Health's copy of it arrives later: nothing left to add, nothing changed.
    const again = await sync([{ externalId: 'hc-samsung-1', typeKey: 'running', startedAt, durationSec: 28 * 60 + 18, metrics: { distanceKm: 5.1, avgHeartRate: 150, elevationGainM: 58 }, sourceApp: 'com.sec.android.app.shealth', route: ROUTE }]);
    expect(again).toMatchObject({ duplicates: 1, enriched: 0 });
    expect(await metricsOf(phoneId)).toMatchObject({ distanceKm: 5, avgHeartRate: 152, elevationGainM: 64 });
  });

  it('when Samsung Health\'s copy arrives first, the Garmin\'s fills in what it lacks', async () => {
    const startedAt = ago(3, 5);
    await sync([{ externalId: 'hc-samsung-2', typeKey: 'running', startedAt, durationSec: 40 * 60, metrics: { distanceKm: 8 }, sourceApp: 'com.sec.android.app.shealth' }]);
    const first = await t.prisma.activity.findFirstOrThrow({ where: { userId: a.id, externalId: 'hc-samsung-2' } });
    expect(first.status).toBe('accepted');
    const summary = await sync([{ externalId: 'hc-garmin-2', typeKey: 'running', startedAt, durationSec: 40 * 60, metrics: { distanceKm: 8.02, avgHeartRate: 160 }, sourceApp: GARMIN }]);
    expect(summary).toMatchObject({ duplicates: 1, enriched: 1 });
    expect(await metricsOf(first.id)).toMatchObject({ distanceKm: 8, avgHeartRate: 160 });
  });

  it('skips a copy that Strava wrote into the health store', async () => {
    const summary = await sync([{ externalId: 'hc-strava-1', typeKey: 'running', startedAt: ago(7, 5), durationSec: 30 * 60, metrics: { distanceKm: 5 }, sourceApp: 'com.strava' }]);
    expect(summary).toMatchObject({ imported: 0, alreadyImported: 1 });
    expect(await t.prisma.activity.count({ where: { userId: a.id, externalId: 'hc-strava-1' } })).toBe(0);
  });

  it('a session imported before calories were read gets them on the next sync, once', async () => {
    const workout = { externalId: 'hc-kcal-1', typeKey: 'running', startedAt: ago(5, 5), durationSec: 30 * 60, metrics: { distanceKm: 5 }, sourceApp: GARMIN };
    await sync([workout]);
    const stored = await t.prisma.activity.findFirstOrThrow({ where: { userId: a.id, externalId: 'hc-kcal-1' } });
    expect(await sync([{ ...workout, metrics: { distanceKm: 5, caloriesKcal: 392 } }])).toMatchObject({ alreadyImported: 1 });
    expect(await metricsOf(stored.id)).toMatchObject({ distanceKm: 5, caloriesKcal: 392 });
    await sync([{ ...workout, metrics: { distanceKm: 5, caloriesKcal: 999 } }]);
    expect(await metricsOf(stored.id)).toMatchObject({ caloriesKcal: 392 });
  });
});

describe('daily step totals from a wearable', () => {
  let t: TestApp;
  let a: Athlete;
  // A device-local day two days back, synced from a phone on UTC.
  const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  const steps = (count: number, externalId = `steps-${day}`) => ({
    provider: 'health_connect',
    workouts: [{ externalId, typeKey: 'steps', startedAt: `${day}T00:00:00.000Z`, durationSec: 0, utcOffsetMinutes: 0, metrics: { steps: count } }],
    samples: [],
  });
  const sync = async (body: object) => (await t.api().post('/api/v1/integrations/health/sync').set(a.auth).send(body).expect(201)).body.summary;
  const dayRows = () => t.prisma.activity.findMany({ where: { userId: a.id, typeKey: 'steps', localDate: day } });
  const xpFor = async (id: string) => (await t.prisma.xpEntry.aggregate({ where: { userId: a.id, OR: [{ sourceId: id }, { sourceId: { startsWith: `${id}:` } }] }, _sum: { amount: true } }))._sum.amount ?? 0;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    a = await createAthlete(t, 'Walker');
  });
  afterAll(() => t.close());

  it('raises a day already imported when the total has grown, and pays the new tier', async () => {
    expect(await sync(steps(4500))).toMatchObject({ imported: 1 });
    const [first] = await dayRows();
    expect(await xpFor(first!.id)).toBe(5);

    expect(await sync(steps(11_200))).toMatchObject({ imported: 0, updated: 1, alreadyImported: 0 });
    const rows = await dayRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(first!.id);
    expect(rows[0]!.metrics).toMatchObject({ steps: 11_200 });
    expect(await xpFor(first!.id)).toBe(15);
  });

  it('never lowers a total, e.g. a sync that read only part of the day', async () => {
    expect(await sync(steps(9000))).toMatchObject({ updated: 0, alreadyImported: 1 });
    expect((await dayRows())[0]!.metrics).toMatchObject({ steps: 11_200 });
  });

  it('updates the same day imported under an older id instead of adding a second one', async () => {
    expect(await sync(steps(12_000, `steps-${day}-com.sec.android.app.shealth`))).toMatchObject({ imported: 0, updated: 1 });
    const rows = await dayRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.metrics).toMatchObject({ steps: 12_000 });
  });

  it('keeps a day the athlete deleted deleted', async () => {
    const [row] = await dayRows();
    await t.api().delete(`/api/v1/activities/${row!.id}`).set(a.auth).expect((res) => expect(res.status).toBeLessThan(300));
    expect(await sync(steps(14_000))).toMatchObject({ imported: 0, updated: 0, alreadyImported: 1 });
    expect((await dayRows()).filter((r) => !r.deletedAt)).toHaveLength(0);
  });
});
