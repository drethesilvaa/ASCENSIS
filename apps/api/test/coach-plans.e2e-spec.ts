import { createAthlete, createTestApp, grantPlan, type Athlete, type TestApp } from './helpers.js';

const easyRun = { kind: 'run', name: 'Easy run', payload: { steps: [{ kind: 'run', durationSec: 2400, effort: 'easy' }] } };
const legs = { kind: 'strength', name: 'Legs', payload: { exercises: [{ exerciseKey: 'back_squat', sets: [{ reps: 5, weightKg: 80 }] }] } };
const ride = { kind: 'ride', name: 'Sweet spot', payload: { steps: [{ kind: 'warmup', durationSec: 600 }, { kind: 'repeat', times: 3, steps: [{ kind: 'run', durationSec: 600, powerW: 220 }, { kind: 'recovery', durationSec: 300 }] }] } };
const swim = { kind: 'swim', name: 'CSS set', payload: { steps: [{ kind: 'repeat', times: 10, steps: [{ kind: 'run', distanceM: 100, paceSecPer100m: 95 }] }] } };
const bjj = { kind: 'bjj', name: 'Guard passing', payload: { focus: 'Passing half guard', techniques: ['Knee cut', 'Backstep'], gi: 'gi', drillMin: 20, rounds: 6, roundSec: 300 } };

/** Monday of this week, YYYY-MM-DD (UTC). */
const thisMonday = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

describe('coach plans, library, progress and organisations', () => {
  let t: TestApp;
  let coach: Athlete;
  let ana: Athlete;
  beforeAll(async () => {
    t = await createTestApp();
    coach = await grantPlan(t, await createAthlete(t, 'PlanCoach'), ['coach', 'organisations']);
    ana = await createAthlete(t, 'PlanAna');
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: ana.id, disciplineKey: 'running', status: 'verified' } });
  });
  afterAll(() => t.close());

  it('sends ride, swim and BJJ workouts and checks each sport has its own target', async () => {
    for (const w of [ride, swim, bjj]) await t.api().post('/api/v1/coach/workouts').set(coach.auth).send({ workout: w, athleteIds: [ana.id] }).expect(201);
    await t.api().post('/api/v1/coach/workouts').set(coach.auth).send({ workout: { ...swim, payload: { steps: [{ kind: 'run', distanceM: 100, powerW: 200 }] } }, athleteIds: [ana.id] }).expect(400);
    const mine = (await t.api().get('/api/v1/me/coach-workouts').set(ana.auth).expect(200)).body;
    expect(mine.open.map((w: { typeKey: string }) => w.typeKey).sort()).toEqual(['bjj', 'cycling', 'swimming']);
    const bjjWorkout = mine.open.find((w: { kind: string }) => w.kind === 'bjj');
    const logged = (await t.api().post('/api/v1/activities').set(ana.auth).send({ typeKey: 'bjj', startedAt: new Date(Date.now() - 3 * 3600_000).toISOString(), durationSec: 5400, metrics: { rounds: 6 }, coachWorkoutId: bjjWorkout.id }).expect(201)).body;
    expect(logged.coachWorkoutDone).toBe(true);
  });

  it('sends a plan: workouts land on their days from the Monday it starts, and the athlete follows it', async () => {
    const startsOn = thisMonday();
    await t.api().post('/api/v1/coach/plans').set(coach.auth).send({ plan: { name: 'x', weeks: 1, items: [{ week: 1, day: 0, workout: easyRun }] }, startsOn: '2026-11-25', athleteIds: [ana.id] }).expect(400);
    await t.api().post('/api/v1/coach/plans').set(coach.auth).send({ plan: { name: 'x', weeks: 1, items: [{ week: 2, day: 0, workout: easyRun }] }, startsOn, athleteIds: [ana.id] }).expect(400);
    const plan = { name: '5K base', note: 'Easy means easy', weeks: 2, items: [{ week: 1, day: 1, workout: easyRun }, { week: 1, day: 3, workout: legs }, { week: 2, day: 1, workout: easyRun }] };
    const sent = (await t.api().post('/api/v1/coach/plans').set(coach.auth).send({ plan, startsOn, athleteIds: [ana.id] }).expect(201)).body;
    expect(sent.sent).toBe(1);
    const planId = sent.plans[0].id;

    const mine = (await t.api().get(`/api/v1/me/coach-plans/${planId}`).set(ana.auth).expect(200)).body;
    expect(mine).toMatchObject({ name: '5K base', weeks: 2, counts: { total: 3, done: 0 } });
    expect(mine.workouts.map((w: { week: number; day: number; dueOn: string }) => [w.week, w.day, w.dueOn])).toEqual([
      [1, 1, addDays(startsOn, 1)], [1, 3, addDays(startsOn, 3)], [2, 1, addDays(startsOn, 8)],
    ]);
    expect(await t.prisma.notification.count({ where: { userId: ana.id, title: 'New training plan' } })).toBe(1);
    expect((await t.api().get('/api/v1/me/coach-plans').set(ana.auth).expect(200)).body[0]).toMatchObject({ id: planId, endsOn: addDays(startsOn, 13) });

    // Done workouts stay when the coach ends the plan; open ones go.
    const first = mine.workouts[0];
    await t.api().post('/api/v1/activities').set(ana.auth).send({ typeKey: 'running', startedAt: new Date(Date.now() - 3600_000).toISOString(), durationSec: 2400, metrics: { distanceKm: 6 }, coachWorkoutId: first.id }).expect(201);
    expect((await t.api().get(`/api/v1/coach/plans/${planId}`).set(coach.auth).expect(200)).body.counts).toMatchObject({ total: 3, done: 1 });
    await t.api().delete(`/api/v1/coach/plans/${planId}`).set(coach.auth).expect(204);
    expect(await t.prisma.coachWorkout.count({ where: { athleteId: ana.id, name: { in: ['Easy run', 'Legs'] }, status: 'done' } })).toBeGreaterThanOrEqual(1);
    expect(await t.prisma.coachWorkout.count({ where: { athleteId: ana.id, name: 'Legs', status: 'assigned' } })).toBe(0);
  });

  it('keeps a library of workouts and plans per coach', async () => {
    const saved = (await t.api().post('/api/v1/coach/library').set(coach.auth).send({ kind: 'workout', name: 'Easy run', data: easyRun }).expect(201)).body;
    await t.api().post('/api/v1/coach/library').set(coach.auth).send({ kind: 'plan', name: 'Base', data: { name: 'Base', weeks: 1, items: [{ week: 1, day: 0, workout: legs }] } }).expect(201);
    await t.api().post('/api/v1/coach/library').set(coach.auth).send({ kind: 'workout', name: 'Bad', data: { ...legs, payload: { exercises: [{ exerciseKey: 'nope', sets: [{ reps: 1 }] }] } } }).expect(400);
    expect((await t.api().get('/api/v1/coach/library').set(coach.auth).expect(200)).body).toHaveLength(2);
    await t.api().patch(`/api/v1/coach/library/${saved.id}`).set(coach.auth).send({ kind: 'workout', name: 'Recovery run', data: easyRun }).expect(200);
    await t.api().delete(`/api/v1/coach/library/${saved.id}`).set(ana.auth).expect(402);
    await t.api().delete(`/api/v1/coach/library/${saved.id}`).set(coach.auth).expect(204);
  });

  it('shows the coach completion per athlete, week by week', async () => {
    const stats = (await t.api().get('/api/v1/coach/stats?weeks=4').set(coach.auth).expect(200)).body;
    expect(stats.weeks).toBe(4);
    const row = stats.athletes.find((a: { athleteId: string }) => a.athleteId === ana.id);
    expect(row.weeks).toHaveLength(4);
    expect(row.done).toBeGreaterThanOrEqual(1);
    expect(row.rate).toBeGreaterThan(0);
  });

  it('sends to a whole organisation it organises; members see it while they belong', async () => {
    const org = (await t.api().post('/api/v1/organisations').set(coach.auth).send({ name: 'Porto Runners' }).expect(201)).body.organisation;
    const rui = await createAthlete(t, 'OrgRui');
    const eva = await createAthlete(t, 'OrgEva');
    await t.prisma.organisationMember.createMany({ data: [{ organisationId: org.id, userId: rui.id }, { organisationId: org.id, userId: eva.id }] });

    // A plain member cannot send to the organisation.
    await grantPlan(t, rui, ['coach']);
    await t.api().post('/api/v1/coach/workouts').set(rui.auth).send({ workout: easyRun, organisationId: org.id }).expect(403);

    const sent = (await t.api().post('/api/v1/coach/plans').set(coach.auth).send({ plan: { name: 'Club block', weeks: 1, items: [{ week: 1, day: 2, workout: easyRun }] }, startsOn: thisMonday(), organisationId: org.id }).expect(201)).body;
    expect(sent.sent).toBe(2);
    const evaPlans = (await t.api().get('/api/v1/me/coach-plans').set(eva.auth).expect(200)).body;
    expect(evaPlans[0]).toMatchObject({ name: 'Club block', organisation: { name: 'Porto Runners' } });
    const note = await t.prisma.notification.findFirst({ where: { userId: eva.id, title: 'New training plan' } });
    expect(note?.body).toContain('(Porto Runners)');

    await t.prisma.organisationMember.delete({ where: { organisationId_userId: { organisationId: org.id, userId: eva.id } } });
    expect((await t.api().get('/api/v1/me/coach-plans').set(eva.auth).expect(200)).body).toHaveLength(0);
    expect((await t.api().get('/api/v1/me/coach-workouts').set(eva.auth).expect(200)).body.open).toHaveLength(0);
  });
});

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
