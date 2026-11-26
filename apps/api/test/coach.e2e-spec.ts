import { createAthlete, createTestApp, grantPlan, type TestApp } from './helpers.js';

describe('coach verification', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('requires an accepted coach relationship before recording a competition result', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'Coach'), ['coach']);
    const athlete = await createAthlete(t, 'Client');
    await t.api().post('/api/v1/coach/competition-results').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running', key: 'race_5k', label: '5K race', achievedAt: new Date().toISOString(), eventName: 'Test race' }).expect(409);
    await t.api().post('/api/v1/coach/attestations/invite').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(201);
    await t.api().post('/api/v1/coach/attestations/accept').set(athlete.auth).send({ token: 'invalid-token-that-is-long-enough' }).expect(404);
    const relationship = await t.prisma.coachAttestation.findFirstOrThrow({ where: { coachId: coach.id, athleteId: athlete.id } });
    await t.prisma.coachAttestation.update({ where: { id: relationship.id }, data: { status: 'verified', inviteTokenHash: null } });
    const result = await t.api().post('/api/v1/coach/competition-results').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running', key: 'race_5k', label: '5K race', achievedAt: new Date().toISOString(), eventName: 'Test race', placing: 3 }).expect(201);
    expect(result.body.milestone.verification).toBe('pending');
  });

  it('only exposes client sessions while explicit coach consent is active', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'ReadCoach'), ['coach']);
    const client = await createAthlete(t, 'ReadClient');
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: client.id, disciplineKey: 'running', status: 'verified' } });
    await t.api().get(`/api/v1/coach/clients/${client.id}/activities`).set(coach.auth).expect(404);
    await t.api().post('/api/v1/coach/consent').set(client.auth).send({ coachId: coach.id }).expect(201);
    await t.api().get('/api/v1/coach/clients').set(coach.auth).expect(200).expect((res) => expect(res.body[0].clientId).toBe(client.id));
    await t.api().get(`/api/v1/coach/clients/${client.id}/activities`).set(coach.auth).expect(200);
    await t.api().post(`/api/v1/coach/consent/${coach.id}/revoke`).set(client.auth).expect(201);
    await t.api().get(`/api/v1/coach/clients/${client.id}/activities`).set(coach.auth).expect(404);
  });

  it('lists relationships with names, lets the athlete answer in the app, and refuses duplicates and blocked pairs', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'NamedCoach'), ['coach']);
    const athlete = await createAthlete(t, 'NamedClient');
    await t.api().post('/api/v1/coach/attestations/invite').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running', note: 'Club coach' }).expect(201);
    // The athlete hears about it in the app, not only by email.
    const inbox = await t.prisma.notification.findMany({ where: { userId: athlete.id, category: 'social' } });
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ title: 'Coach invitation', data: { screen: 'coaching' } });
    await t.api().post('/api/v1/coach/attestations/invite').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(409);

    const list = (await t.api().get('/api/v1/coach/attestations').set(athlete.auth).expect(200)).body;
    expect(list[0]).toMatchObject({ role: 'athlete', status: 'pending', sessionAccess: false, expired: false });
    expect(list[0].coach.name).toBeTruthy();
    await t.api().post(`/api/v1/coach/attestations/${list[0].id}/respond`).set(coach.auth).send({ decision: 'accept' }).expect(404); // only the athlete answers
    await t.api().post(`/api/v1/coach/attestations/${list[0].id}/respond`).set(athlete.auth).send({ decision: 'accept' }).expect(201);
    const coachView = (await t.api().get('/api/v1/coach/attestations').set(coach.auth).expect(200)).body;
    expect(coachView[0]).toMatchObject({ role: 'coach', status: 'accepted' });
    expect(coachView[0].athlete.name).toBeTruthy();

    const blocker = await createAthlete(t, 'NoCoach');
    await t.api().post('/api/v1/safety/block').set(blocker.auth).send({ userId: coach.id }).expect(204);
    await t.api().post('/api/v1/coach/attestations/invite').set(coach.auth).send({ athleteId: blocker.id, disciplineKey: 'running' }).expect(404);
  });
});
