import { DetectedActivitiesService } from '../src/modules/integrations/detected-activities.service.js';
import { ago, createAthlete, createTestApp, log, overview, resetData, run, type Athlete, type TestApp } from './helpers.js';

/**
 * "New activities detected": routine health syncs hold new watch sessions for the
 * athlete to review (edit, confirm, discard) before they count, like Strava.
 */
describe('detected activities (review before posting)', () => {
  let t: TestApp;
  let a: Athlete;

  const sync = (athlete: Athlete, workouts: unknown[], review = true) =>
    t.api().post('/api/v1/integrations/health/sync').set(athlete.auth).send({ provider: 'health_connect', review, workouts }).expect(201).then((r) => r.body);
  const pending = (athlete: Athlete) => t.api().get('/api/v1/integrations/health/detected').set(athlete.auth).expect(200).then((r) => r.body.items);
  const counted = (athlete: Athlete) => t.prisma.activity.count({ where: { userId: athlete.id, deletedAt: null, status: { in: ['accepted', 'flagged'] } } });

  // A Huawei watch run, and Samsung Health's copy of the same run.
  const huaweiRun = { externalId: 'hc-huawei-run', typeKey: 'running', startedAt: ago(0, 3), durationSec: 30 * 60, metrics: { distanceKm: 5.1 }, sourceApp: 'com.huawei.health', sourceDevice: 'HUAWEI WATCH GT 5' };
  const secondCopy = { externalId: 'hc-samsung-run', typeKey: 'running', startedAt: ago(0, 3), durationSec: 30 * 60 + 20, metrics: { distanceKm: 5.08, avgHeartRate: 151, maxHeartRate: 172 }, sourceApp: 'com.sec.android.app.shealth', route: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' };
  const huaweiWorkout = { externalId: 'hc-huawei-other', typeKey: 'other_sport', startedAt: ago(1, 4), durationSec: 50 * 60, metrics: { label: 'other workout' }, sourceApp: 'com.huawei.health' };

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    a = await createAthlete(t, 'Reviewer');
  });
  afterAll(() => t.close());

  it('holds new watch sessions instead of posting them, and folds a second copy into the same card', async () => {
    const xpBefore = (await overview(t, a)).character.totalXp;
    const res = await sync(a, [
      huaweiRun,
      secondCopy,
      huaweiWorkout,
      // Never held: daily totals and sleep, and sessions recorded in Ascensis itself.
      { externalId: 'steps-2026-12-01', typeKey: 'steps', startedAt: ago(0, 10), durationSec: 0, metrics: { steps: 8000 } },
      { externalId: 'hc-sleep', typeKey: 'sleep', startedAt: ago(1, 12), durationSec: 7 * 3600, metrics: {} },
      { externalId: 'hc-ascensis', typeKey: 'strength_training', startedAt: ago(2, 3), durationSec: 45 * 60, metrics: {}, sourceApp: 'com.ascensis.app', recordedInAscensis: true },
    ]);
    expect(res.summary).toMatchObject({ detected: 2, imported: 3 });
    expect(await counted(a)).toBe(3);
    expect((await overview(t, a)).character.totalXp).toBeGreaterThanOrEqual(xpBefore);

    const items = await pending(a);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ typeKey: 'other_sport', sourceApp: 'Huawei Health', title: 'other workout' });
    expect(items[1]).toMatchObject({ typeKey: 'running', sourceApp: 'Huawei Health', alsoFrom: ['Samsung Health'], distanceKm: 5.1 });
    expect(Date.parse(items[1].autoConfirmAt) - Date.parse(items[1].detectedAt)).toBe(48 * 3600_000);

    const status = (await t.api().get('/api/v1/integrations/health').set(a.auth).expect(200)).body;
    expect(status.detectedPending).toBe(2);
  });

  it('syncing again neither duplicates the cards nor posts them', async () => {
    const res = await sync(a, [huaweiRun, secondCopy, huaweiWorkout]);
    expect(res.summary).toMatchObject({ detected: 0, imported: 0, alreadyImported: 3 });
    expect(await pending(a)).toHaveLength(2);
  });

  it('confirming with edits posts one session, filled in from the other copy', async () => {
    const run = (await pending(a)).find((i: { typeKey: string }) => i.typeKey === 'running');
    const res = (await t.api().post(`/api/v1/integrations/health/detected/${run.id}/confirm`).set(a.auth).send({ title: 'Morning tempo', notes: 'Legs felt good' }).expect(200)).body;
    expect(res.activityId).toBeTruthy();
    expect(res.progress).toBeDefined();

    const activity = await t.prisma.activity.findUniqueOrThrow({ where: { id: res.activityId }, include: { route: true } });
    expect(activity).toMatchObject({ externalId: 'hc-huawei-run', status: 'accepted', notes: 'Legs felt good', sourceApp: 'com.huawei.health' });
    expect(activity.metrics).toMatchObject({ label: 'Morning tempo', distanceKm: 5.1, avgHeartRate: 151, maxHeartRate: 172 });
    expect(activity.route).not.toBeNull();
    // The second copy is kept for attribution only.
    expect(await t.prisma.activity.findFirst({ where: { userId: a.id, externalId: 'hc-samsung-run' } })).toMatchObject({ status: 'duplicate', duplicateOfId: res.activityId });
    expect(await pending(a)).toHaveLength(1);

    await t.api().post(`/api/v1/integrations/health/detected/${run.id}/confirm`).set(a.auth).send({}).expect(409);
  });

  it('lets the athlete fix the type, and refuses a type that is not a session', async () => {
    const [other] = await pending(a);
    await t.api().post(`/api/v1/integrations/health/detected/${other.id}/confirm`).set(a.auth).send({ typeKey: 'sleep' }).expect(422);
    const res = (await t.api().post(`/api/v1/integrations/health/detected/${other.id}/confirm`).set(a.auth).send({ typeKey: 'strength_training', title: '' }).expect(200)).body;
    const activity = await t.prisma.activity.findUniqueOrThrow({ where: { id: res.activityId } });
    expect(activity.typeKey).toBe('strength_training');
    expect((activity.metrics as { label?: string }).label).toBeUndefined();
  });

  it('a discarded session is never imported again', async () => {
    await sync(a, [{ ...huaweiWorkout, externalId: 'hc-walk-mistake', typeKey: 'walking', startedAt: ago(0, 6), durationSec: 20 * 60, metrics: {} }]);
    const [walk] = await pending(a);
    await t.api().post(`/api/v1/integrations/health/detected/${walk.id}/discard`).set(a.auth).expect(200);
    const res = await sync(a, [{ ...huaweiWorkout, externalId: 'hc-walk-mistake', typeKey: 'walking', startedAt: ago(0, 6), durationSec: 20 * 60, metrics: {} }]);
    expect(res.summary).toMatchObject({ detected: 0, imported: 0, alreadyImported: 1 });
    expect(await t.prisma.activity.count({ where: { userId: a.id, externalId: 'hc-walk-mistake' } })).toBe(0);
  });

  it('does not hold a session already on file, or one the rules reject', async () => {
    const b = await createAthlete(t, 'Logger');
    const manual = (await log(t, b, { ...run(0, 5, 30), startedAt: ago(0, 8) })).activity.id;
    const res = await sync(b, [
      { externalId: 'hc-copy', typeKey: 'running', startedAt: ago(0, 8), durationSec: 30 * 60, metrics: { distanceKm: 5, avgHeartRate: 150 }, sourceApp: 'com.huawei.health' },
      { externalId: 'hc-bad', typeKey: 'running', startedAt: ago(1, 4), durationSec: 30 * 60, metrics: { distanceKm: 40 }, sourceApp: 'com.huawei.health' },
    ]);
    expect(res.summary).toMatchObject({ detected: 0, duplicates: 1, enriched: 1, rejected: 1 });
    expect(await pending(b)).toHaveLength(0);
    expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: manual } })).metrics).toMatchObject({ avgHeartRate: 150 });
  });

  it('imports straight away when the app does not ask for review, the athlete turned it off, or the session is old', async () => {
    const c = await createAthlete(t, 'Direct');
    // Older app builds (no review screen) and first syncs send no `review` flag.
    expect((await sync(c, [{ ...huaweiRun, externalId: 'old-build' }], false)).summary).toMatchObject({ imported: 1, detected: 0 });
    // A catch-up after a long gap goes straight in.
    expect((await sync(c, [{ ...huaweiRun, externalId: 'old-session', startedAt: ago(20, 3) }])).summary).toMatchObject({ imported: 1, detected: 0 });
    // The athlete's setting.
    await t.api().patch('/api/v1/integrations/health/health_connect').set(c.auth).send({ reviewImports: false }).expect(200);
    expect((await sync(c, [{ ...huaweiWorkout, externalId: 'setting-off', startedAt: ago(2, 3) }])).summary).toMatchObject({ imported: 1, detected: 0 });
    expect(await pending(c)).toHaveLength(0);
  });

  it('"Add all" confirms every card as it came', async () => {
    const d = await createAthlete(t, 'AddAll');
    await sync(d, [{ ...huaweiRun, externalId: 'all-1' }, { ...huaweiWorkout, externalId: 'all-2' }]);
    const res = (await t.api().post('/api/v1/integrations/health/detected/confirm-all').set(d.auth).expect(200)).body;
    expect(res).toMatchObject({ confirmed: 2, skipped: 0 });
    expect(await counted(d)).toBe(2);
    expect(await pending(d)).toHaveLength(0);
  });

  it('a card that is rejected when added stays pending instead of being discarded', async () => {
    const f = await createAthlete(t, 'Rejected');
    await sync(f, [{ ...huaweiRun, externalId: 'reject-1' }]);
    const row = await t.prisma.detectedActivity.findFirstOrThrow({ where: { userId: f.id } });
    // What was held no longer passes the rules.
    await t.prisma.detectedActivity.update({ where: { id: row.id }, data: { payload: { ...(row.payload as object), metrics: { distanceKm: 40 } }, createdAt: new Date(Date.now() - 49 * 3600_000) } });

    const res = (await t.api().post('/api/v1/integrations/health/detected/confirm-all').set(f.auth).expect(200)).body;
    expect(res).toMatchObject({ confirmed: 0, skipped: 1 });
    expect(await counted(f)).toBe(0);
    expect(await pending(f)).toEqual([expect.objectContaining({ id: row.id, needsAttention: true })]);
    // Auto-confirm leaves it alone from now on.
    const marked = await t.prisma.detectedActivity.findUniqueOrThrow({ where: { id: row.id } });
    await t.app.get(DetectedActivitiesService).autoConfirmDue(new Date());
    expect((await t.prisma.detectedActivity.findUniqueOrThrow({ where: { id: row.id } })).addFailedAt).toEqual(marked.addFailedAt);
    await t.api().post(`/api/v1/integrations/health/detected/${row.id}/confirm`).set(f.auth).send({}).expect(422);
    // The same record again keeps the mark; a corrected one clears it.
    const bad = { ...huaweiRun, externalId: 'reject-1', metrics: { distanceKm: 40 } };
    await sync(f, [bad]);
    expect((await pending(f))[0].needsAttention).toBe(true);
    await sync(f, [{ ...bad, metrics: { distanceKm: 5.1 } }]);
    expect((await pending(f))[0].needsAttention).toBe(false);
  });

  it('cards nobody answers are added as they came after 48 hours', async () => {
    const e = await createAthlete(t, 'Busy');
    await sync(e, [{ ...huaweiRun, externalId: 'auto-1' }, { ...huaweiWorkout, externalId: 'auto-2' }]);
    await t.prisma.detectedActivity.updateMany({ where: { userId: e.id, externalId: 'auto-1' }, data: { createdAt: new Date(Date.now() - 49 * 3600_000) } });
    const confirmed = await t.app.get(DetectedActivitiesService).autoConfirmDue(new Date());
    expect(confirmed).toBeGreaterThanOrEqual(1);
    expect(await t.prisma.activity.count({ where: { userId: e.id, externalId: 'auto-1', status: 'accepted' } })).toBe(1);
    // The younger card is still waiting.
    expect((await pending(e)).map((i: { typeKey: string }) => i.typeKey)).toEqual(['other_sport']);
  });

  it('only the owner can see or decide a card', async () => {
    const owner = await createAthlete(t, 'Owner');
    const other = await createAthlete(t, 'Stranger');
    await sync(owner, [{ ...huaweiRun, externalId: 'private-1' }]);
    const [card] = await pending(owner);
    expect(await pending(other)).toHaveLength(0);
    await t.api().post(`/api/v1/integrations/health/detected/${card.id}/confirm`).set(other.auth).send({}).expect(404);
    await t.api().post(`/api/v1/integrations/health/detected/${card.id}/discard`).set(other.auth).expect(404);
  });
});
