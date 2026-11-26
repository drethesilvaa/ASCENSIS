import { ago, createAthlete, createTestApp, grantPlan, type Athlete, type TestApp } from './helpers.js';

const strength = { kind: 'strength', name: 'Leg day', note: 'Leave 2 reps in reserve', payload: { exercises: [{ exerciseKey: 'back_squat', sets: [{ reps: 5, weightKg: 100 }, { reps: 5, weightKg: 100 }] }] } };
const run = { kind: 'run', name: 'Track intervals', payload: { steps: [{ kind: 'warmup', durationSec: 600, effort: 'easy' }, { kind: 'repeat', times: 6, steps: [{ kind: 'run', distanceM: 800, paceSecPerKm: 240 }, { kind: 'recovery', distanceM: 400, effort: 'easy' }] }, { kind: 'cooldown', durationSec: 600 }] } };
const hybrid = { kind: 'hybrid', name: 'Engine builder', payload: { format: 'rounds', rounds: 4, blocks: [{ kind: 'run', distanceM: 1000 }, { kind: 'station', name: 'Wall balls', reps: 20, weightKg: 6 }] } };

describe('coach workouts', () => {
  let t: TestApp;
  let coach: Athlete;
  let ana: Athlete;
  let rui: Athlete;
  const verify = (coachId: string, athleteId: string) => t.prisma.coachAttestation.create({ data: { coachId, athleteId, disciplineKey: 'running', status: 'verified' } });
  const send = (who: Athlete, workout: unknown, athleteIds: string[], expected = 201) => t.api().post('/api/v1/coach/workouts').set(who.auth).send({ workout, athleteIds }).expect(expected);

  beforeAll(async () => {
    t = await createTestApp();
    coach = await grantPlan(t, await createAthlete(t, 'WorkoutCoach'), ['coach']);
    ana = await createAthlete(t, 'WorkoutAna');
    rui = await createAthlete(t, 'WorkoutRui');
    await verify(coach.id, ana.id);
    await verify(coach.id, rui.id);
  });
  afterAll(() => t.close());

  it('sends run, strength and hybrid workouts to verified athletes, with a notification each', async () => {
    const sent = (await send(coach, strength, [ana.id, rui.id])).body;
    expect(sent.sent).toBe(2);
    expect(sent.workouts[0]).toMatchObject({ kind: 'strength', typeKey: 'strength_training', status: 'assigned' });
    await send(coach, run, [ana.id]);
    await send(coach, hybrid, [ana.id]);

    const mine = (await t.api().get('/api/v1/me/coach-workouts').set(ana.auth).expect(200)).body;
    expect(mine.open.map((w: { kind: string }) => w.kind).sort()).toEqual(['hybrid', 'run', 'strength']);
    expect(mine.open[0].coach.name).toBeTruthy();
    const inbox = await t.prisma.notification.findMany({ where: { userId: ana.id, title: 'New workout from your coach' } });
    expect(inbox).toHaveLength(3);
    expect(inbox[0]!.data).toMatchObject({ screen: 'coach-workout' });
  });

  it('refuses athletes without a verified relationship, coaches without the plan, and bad workouts', async () => {
    const stranger = await createAthlete(t, 'NotCoached');
    await send(coach, strength, [stranger.id], 403);
    const pending = await createAthlete(t, 'PendingClient');
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: pending.id, disciplineKey: 'running', status: 'accepted' } });
    await send(coach, strength, [pending.id], 403);

    const unpaid = await createAthlete(t, 'NoPlanCoach');
    await verify(unpaid.id, ana.id);
    await send(unpaid, strength, [ana.id], 402);

    await send(coach, { ...strength, payload: { exercises: [{ exerciseKey: 'nope', sets: [{ reps: 5 }] }] } }, [ana.id], 400);
    await send(coach, { kind: 'run', name: 'x', payload: { steps: [{ kind: 'run' }] } }, [ana.id], 400);
    await send(coach, { kind: 'hybrid', name: 'x', payload: { format: 'amrap', blocks: [{ kind: 'station', name: 'Burpees', reps: 10 }] } }, [ana.id], 400);
  });

  it('marks a workout done when the athlete logs from it, tells the coach, and shows the coach that session only', async () => {
    const w = (await send(coach, run, [rui.id])).body.workouts[0];
    // The wrong kind of session does not complete it.
    const walk = (await t.api().post('/api/v1/activities').set(rui.auth).send({ typeKey: 'walking', startedAt: ago(1), durationSec: 1800, metrics: { distanceKm: 3 }, coachWorkoutId: w.id }).expect(201)).body;
    expect(walk.coachWorkoutDone).toBe(false);
    const logged = (await t.api().post('/api/v1/activities').set(rui.auth).send({ typeKey: 'running', startedAt: ago(0, 2), durationSec: 2700, metrics: { distanceKm: 9, splitsSecPerKm: [300, 290, 250, 245, 300, 250, 248, 300, 310] }, coachWorkoutId: w.id }).expect(201)).body;
    expect(logged.coachWorkoutDone).toBe(true);

    const done = await t.prisma.notification.findFirst({ where: { userId: coach.id, title: 'Workout done' } });
    expect(done?.data).toMatchObject({ screen: 'coach-workout-result', id: w.id });

    const result = (await t.api().get(`/api/v1/coach/workouts/${w.id}/result`).set(coach.auth).expect(200)).body;
    expect(result.workout.status).toBe('done');
    expect(result.activity).toMatchObject({ id: logged.activity.id, typeKey: 'running' });
    // Nothing else of Rui's: no session-sharing consent.
    await t.api().get(`/api/v1/coach/clients/${rui.id}/activities`).set(coach.auth).expect(404);

    // Done workouts are locked; another athlete's workout id is ignored.
    await t.api().patch(`/api/v1/coach/workouts/${w.id}`).set(coach.auth).send(run).expect(409);
    const anaWorkout = (await send(coach, run, [ana.id])).body.workouts[0];
    const other = (await t.api().post('/api/v1/activities').set(rui.auth).send({ typeKey: 'running', startedAt: ago(2), durationSec: 1800, metrics: { distanceKm: 5 }, coachWorkoutId: anaWorkout.id }).expect(201)).body;
    expect(other.coachWorkoutDone).toBe(false);

    // Deleting the session opens the workout again.
    await t.api().delete(`/api/v1/activities/${logged.activity.id}`).set(rui.auth).expect((res) => expect([200, 204]).toContain(res.status));
    const after = (await t.api().get(`/api/v1/me/coach-workouts/${w.id}`).set(rui.auth).expect(200)).body;
    expect(after.status).toBe('assigned');
  });

  it('lets the coach edit an open workout (the athlete is told) and delete it; the athlete can skip and undo', async () => {
    const w = (await send(coach, strength, [ana.id])).body.workouts[0];
    const edited = (await t.api().patch(`/api/v1/coach/workouts/${w.id}`).set(coach.auth).send({ ...strength, name: 'Heavy legs' }).expect(200)).body;
    expect(edited).toMatchObject({ name: 'Heavy legs', status: 'assigned' });
    expect(edited.editedAt).toBeTruthy();
    expect(await t.prisma.notification.count({ where: { userId: ana.id, title: 'Workout updated' } })).toBe(1);
    await t.api().patch(`/api/v1/coach/workouts/${w.id}`).set(rui.auth).send(strength).expect(402);

    await t.api().post(`/api/v1/me/coach-workouts/${w.id}/skip`).set(ana.auth).expect(200);
    await t.api().post(`/api/v1/me/coach-workouts/${w.id}/skip`).set(rui.auth).expect(404);
    await t.api().post(`/api/v1/me/coach-workouts/${w.id}/reopen`).set(ana.auth).expect(200);

    await t.api().delete(`/api/v1/coach/workouts/${w.id}`).set(coach.auth).expect(204);
    await t.api().get(`/api/v1/me/coach-workouts/${w.id}`).set(ana.auth).expect(404);
  });

  it('sends nothing to an athlete who blocked the coach, and hides workouts once the relationship ends', async () => {
    const blocker = await createAthlete(t, 'BlocksCoach');
    await verify(coach.id, blocker.id);
    await t.api().post('/api/v1/safety/block').set(blocker.auth).send({ userId: coach.id }).expect(204);
    const sent = (await send(coach, strength, [blocker.id, ana.id])).body;
    expect(sent.workouts.map((w: { athleteId: string }) => w.athleteId)).toEqual([ana.id]);

    const leaver = await createAthlete(t, 'LeavesCoach');
    const rel = await verify(coach.id, leaver.id);
    await send(coach, strength, [leaver.id]);
    await t.prisma.coachAttestation.update({ where: { id: rel.id }, data: { status: 'declined' } });
    const mine = (await t.api().get('/api/v1/me/coach-workouts').set(leaver.auth).expect(200)).body;
    expect(mine.open).toHaveLength(0);
  });
});
