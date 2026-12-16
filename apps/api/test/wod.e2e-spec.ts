import { ago, createAthlete, createTestApp, grantPlan, log, resetData, type Athlete, type TestApp } from './helpers.js';

describe('WOD score and benchmark records', () => {
  let t: TestApp;
  let ana: Athlete;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'WodAna');
  });
  afterAll(() => t.close());

  const stored = async (id: string) => (await t.prisma.activity.findUniqueOrThrow({ where: { id } })).metrics as Record<string, unknown>;
  const fran = (daysAgo: number, durationSec: number, division = 'rx') => log(t, ana, { typeKey: 'crossfit', startedAt: ago(daysAgo, 3), durationSec, metrics: { label: 'Fran', wod: { format: 'for_time', division, loadKg: 40, timeSec: durationSec } } });

  it('stores the score and keeps a benchmark record per division', async () => {
    const first = await fran(5, 300);
    expect((await stored(first.activity.id)).wod).toEqual({ format: 'for_time', division: 'rx', timeSec: 300 });
    await fran(4, 260);
    await fran(3, 200, 'scaled');
    const records = await t.prisma.recordEntry.findMany({ where: { userId: ana.id }, orderBy: { achievedAt: 'asc' } });
    expect(records.map((r) => [r.key, r.value, r.isRecord])).toEqual([['wod:fran:rx:for_time', 300, false], ['wod:fran:rx:for_time', 260, true], ['wod:fran:scaled:for_time', 200, false]]);
  });

  it('keeps the score when an older app edits the session, and clears it on null', async () => {
    const logged = await log(t, ana, { typeKey: 'crossfit', startedAt: ago(2, 3), durationSec: 1200, metrics: { label: 'Cindy', rounds: 70, wod: { format: 'amrap', division: 'scaled', extraReps: 4 } } });
    const url = `/api/v1/activities/${logged.activity.id}`;
    await t.api().patch(url).set(ana.auth).send({ metrics: { label: 'Cindy', rounds: 71 } }).expect(200);
    expect((await stored(logged.activity.id)).wod).toMatchObject({ format: 'amrap', extraReps: 4 });
    await t.api().patch(url).set(ana.auth).send({ metrics: { label: 'Cindy', rounds: 71, wod: null } }).expect(200);
    expect((await stored(logged.activity.id)).wod ?? null).toBeNull();
    expect(await t.prisma.recordEntry.count({ where: { activityId: logged.activity.id } })).toBe(0);
  });

  it('refuses a score on other sports', async () => {
    await log(t, ana, { typeKey: 'running', startedAt: ago(1, 3), durationSec: 1800, metrics: { distanceKm: 5, wod: { format: 'amrap' } } }, 400);
  });

  it('logs a CrossFit coach\'s hybrid workout as CrossFit', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'WodCoach'), ['coach']);
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: ana.id, disciplineKey: 'crossfit', status: 'verified' } });
    const workout = { kind: 'hybrid', name: 'Fran', payload: { format: 'for_time', blocks: [{ kind: 'station', name: 'Thrusters', reps: 45 }] } };
    const sent = (await t.api().post('/api/v1/coach/workouts').set(coach.auth).send({ workout, athleteIds: [ana.id] }).expect(201)).body.workouts[0];
    expect(sent.typeKey).toBe('crossfit');
    const done = await log(t, ana, { typeKey: 'crossfit', startedAt: ago(0, 2), durationSec: 400, metrics: { label: 'Fran' }, coachWorkoutId: sent.id });
    expect(done.coachWorkoutDone).toBe(true);
  });
});

describe('WOD movements count as sets', () => {
  let t: TestApp;
  let rita: Athlete;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    rita = await createAthlete(t, 'WodRita');
  });
  afterAll(() => t.close());

  it('writes them once, rebuilds them on edit, and takes no record from them', async () => {
    const wod = { format: 'amrap', division: 'rx', blocks: [{ kind: 'station', exerciseKey: 'pull_up', reps: 5 }] };
    const logged = await log(t, rita, { typeKey: 'crossfit', startedAt: ago(1, 3), durationSec: 1200, metrics: { label: 'Metcon', rounds: 3, wod } });
    const url = `/api/v1/activities/${logged.activity.id}`;
    const stored = () => t.prisma.activitySet.findMany({ where: { activityId: logged.activity.id }, orderBy: { position: 'asc' } });
    expect(await stored()).toMatchObject([{ reps: 5, fromWod: true }, { fromWod: true }, { fromWod: true }]);
    expect(await t.prisma.recordEntry.count({ where: { activityId: logged.activity.id } })).toBe(0);
    // An older app sends every set back as its own, and no score.
    await t.api().patch(url).set(rita.auth).send({ metrics: { label: 'Metcon', rounds: 2, sets: [1, 2, 3].map(() => ({ exerciseKey: 'pull_up', reps: 5, weightKg: 0 })) } }).expect(200);
    expect((await stored()).map((s) => s.fromWod)).toEqual([true, true]);
    await t.api().patch(url).set(rita.auth).send({ metrics: { label: 'Metcon', rounds: 2, wod: null } }).expect(200);
    expect(await stored()).toEqual([]);
  });
});
