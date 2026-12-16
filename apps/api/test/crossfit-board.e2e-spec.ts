import { ago, createAthlete, createTestApp, log, resetData, type Athlete, type TestApp } from './helpers.js';

describe('CrossFit sets and WOD board', () => {
  let t: TestApp;
  let ana: Athlete;
  let rui: Athlete;
  let orgId: string;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'BoardAna');
    rui = await createAthlete(t, 'BoardRui');
    orgId = (await t.prisma.organisation.create({ data: { name: 'The Box', ownerId: ana.id, members: { create: [{ userId: ana.id, role: 'organiser' }, { userId: rui.id }] } } })).id;
  });
  afterAll(() => t.close());

  const board = async (who: Athlete) => (await t.api().get(`/api/v1/organisations/${orgId}/wod-board`).set(who.auth).expect(200)).body;
  const share = (who: Athlete, show: boolean) => t.api().put(`/api/v1/organisations/${orgId}/wod-board`).set(who.auth).send({ show }).expect(200);
  const grace = (who: Athlete, timeSec: number, daysAgo: number) => log(t, who, { typeKey: 'crossfit', startedAt: ago(daysAgo, 3), durationSec: 1800, metrics: { label: 'Grace', wod: { format: 'for_time', division: 'rx', timeSec } } });

  it('stores distance, calories and set options, and refuses an empty cardio set', async () => {
    const logged = await log(t, ana, { typeKey: 'crossfit', startedAt: ago(6, 3), durationSec: 900, metrics: { sets: [{ exerciseKey: 'row', reps: 1, distanceM: 500, calories: 25 }, { exerciseKey: 'pull_up', reps: 20, style: 'kipping' }, { exerciseKey: 'front_squat', reps: 5, weightKg: 80, tempo: '31x1', percent1rm: 75, complex: '+ 1 jerk' }] } });
    const sets = await t.prisma.activitySet.findMany({ where: { activityId: logged.activity.id }, orderBy: { position: 'asc' } });
    expect(sets[0]).toMatchObject({ distanceM: 500, calories: 25 });
    expect(sets[1]).toMatchObject({ style: 'kipping' });
    expect(sets[2]).toMatchObject({ tempo: '31X1', percent1rm: 75, complex: '+ 1 jerk' });
    // Kipping reps are a record, but not the strict pull-up test.
    expect(await t.prisma.recordEntry.count({ where: { activityId: logged.activity.id, key: 'reps:pull_up' } })).toBe(1);
    expect(await t.prisma.assessment.count({ where: { activityId: logged.activity.id, typeKey: 'max_pullups' } })).toBe(0);
    await log(t, ana, { typeKey: 'crossfit', startedAt: ago(7, 3), durationSec: 900, metrics: { sets: [{ exerciseKey: 'row', reps: 1 }] } }, 422);
  });

  it('keeps set details when an older app edits the session', async () => {
    const logged = await log(t, ana, { typeKey: 'crossfit', startedAt: ago(9, 3), durationSec: 900, metrics: { sets: [{ exerciseKey: 'row', reps: 1, distanceM: 500 }, { exerciseKey: 'front_squat', reps: 5, weightKg: 80, style: 'pause' }] } });
    const edit = (sets: object[]) => t.api().patch(`/api/v1/activities/${logged.activity.id}`).set(ana.auth).send({ metrics: { sets } }).expect(200);
    const stored = () => t.prisma.activitySet.findMany({ where: { activityId: logged.activity.id }, orderBy: { position: 'asc' } });
    await edit([{ exerciseKey: 'row', reps: 1 }, { exerciseKey: 'front_squat', reps: 5, weightKg: 80 }]);
    expect(await stored()).toMatchObject([{ distanceM: 500 }, { style: 'pause' }]);
    // A current app clears a detail by sending null.
    await edit([{ exerciseKey: 'row', reps: 1, distanceM: 600 }, { exerciseKey: 'front_squat', reps: 5, weightKg: 80, style: null }]);
    expect(await stored()).toMatchObject([{ distanceM: 600 }, { style: null }]);
  });

  it('lists each member only after they share, by their best', async () => {
    await grace(ana, 200, 3);
    await grace(ana, 180, 2);
    await grace(rui, 150, 2);
    expect((await board(ana)).boards[0].entries.map((e: { value: number }) => e.value)).toEqual([180]);
    await share(rui, true);
    expect((await board(ana)).boards[0].entries.map((e: { value: number; position: number; isMe: boolean }) => [e.position, e.value, e.isMe])).toEqual([[1, 150, false], [2, 180, true]]);
    await share(rui, false);
    expect((await board(ana)).boards[0].entries).toHaveLength(1);
  });

  it('ranks women and men in separate tables', async () => {
    await share(rui, true);
    await t.prisma.profile.update({ where: { userId: rui.id }, data: { sex: 'female' } });
    await t.prisma.profile.update({ where: { userId: ana.id }, data: { sex: 'male' } });
    const { boards } = await board(ana);
    expect(boards.map((b: { category: string; entries: unknown[] }) => [b.category, b.entries.length])).toEqual([['female', 1], ['male', 1]]);
  });

  it('is closed to people outside the organisation', async () => {
    const stranger = await createAthlete(t, 'BoardStranger');
    await t.api().get(`/api/v1/organisations/${orgId}/wod-board`).set(stranger.auth).expect(404);
  });
});
