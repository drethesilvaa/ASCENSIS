import { createAthlete, createTestApp, type TestApp } from './helpers.js';

describe('coach verification', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('requires an accepted coach relationship before recording a competition result', async () => {
    const coach = await createAthlete(t, 'Coach');
    const athlete = await createAthlete(t, 'Client');
    await t.api().post('/api/v1/coach/competition-results').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running', key: 'race_5k', label: '5K race', achievedAt: new Date().toISOString(), eventName: 'Test race' }).expect(409);
    await t.api().post('/api/v1/coach/attestations/invite').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(201);
    await t.api().post('/api/v1/coach/attestations/accept').set(athlete.auth).send({ token: 'invalid-token-that-is-long-enough' }).expect(404);
    const relationship = await t.prisma.coachAttestation.findFirstOrThrow({ where: { coachId: coach.id, athleteId: athlete.id } });
    await t.prisma.coachAttestation.update({ where: { id: relationship.id }, data: { status: 'verified', inviteTokenHash: null } });
    const result = await t.api().post('/api/v1/coach/competition-results').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running', key: 'race_5k', label: '5K race', achievedAt: new Date().toISOString(), eventName: 'Test race', placing: 3 }).expect(201);
    expect(result.body.milestone.verification).toBe('pending');
  });
});
