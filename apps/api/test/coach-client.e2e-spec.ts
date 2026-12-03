import type { PhotoStore } from '../src/common/photo-storage.js';
import { deleteAccount } from '../src/modules/users/delete-account.js';
import { createAthlete, createTestApp, grantPlan, type TestApp } from './helpers.js';
import { fakeJpeg } from './fixtures/jpeg.js';

describe('coach client profiles', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('lets a verified coach create and update private client notes', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'ProfileCoach'), ['coach']);
    const athlete = await createAthlete(t, 'ProfileClient');
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: 'running', status: 'verified' } });

    const update = await t.api().patch(`/api/v1/coach/clients/${athlete.id}/profile`).set(coach.auth).send({ goals: 'Completar a primeira meia maratona.', privateNotes: 'Rever descanso ao domingo.', tags: ['online', 'corrida'], status: 'active' }).expect(200);
    expect(update.body).toMatchObject({ coachId: coach.id, athleteId: athlete.id, goals: 'Completar a primeira meia maratona.', privateNotes: 'Rever descanso ao domingo.', tags: ['online', 'corrida'] });

    const profile = await t.api().get(`/api/v1/coach/clients/${athlete.id}/profile`).set(coach.auth).expect(200);
    expect(profile.body.profile).toMatchObject({ goals: 'Completar a primeira meia maratona.', privateNotes: 'Rever descanso ao domingo.' });
    const athleteView = await t.api().get('/api/v1/coach/attestations').set(athlete.auth).expect(200);
    expect(athleteView.body[0]).not.toHaveProperty('privateNotes');
  });

  it('does not expose a blocked athlete profile', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'BlockedCoach'), ['coach']);
    const athlete = await createAthlete(t, 'BlockedClient');
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: 'running', status: 'verified' } });
    await t.prisma.block.create({ data: { blockerId: coach.id, blockedId: athlete.id } });
    await t.api().get(`/api/v1/coach/clients/${athlete.id}/profile`).set(coach.auth).expect(404);
  });

  it('lets an athlete submit a weekly check-in and the coach reply', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'CheckInCoach'), ['coach']);
    const athlete = await createAthlete(t, 'CheckInClient');
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: 'running', status: 'verified' } });
    const monday = new Date();
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const weekStart = monday.toISOString().slice(0, 10);
    await t.api().put(`/api/v1/coach/me/check-ins/${weekStart}`).set(athlete.auth).send({ energy: 2, sleep: 3, soreness: 4, stress: 3, adherence: 4, win: 'Fiz duas sessões.' }).expect(200);
    const list = await t.api().get(`/api/v1/coach/clients/${athlete.id}/check-ins`).set(coach.auth).expect(200);
    expect(list.body.items[0]).toMatchObject({ weekStart, energy: 2, soreness: 4 });
    await t.api().post(`/api/v1/coach/check-ins/${list.body.items[0].id}/comments`).set(coach.auth).send({ body: 'Boa consistência. Vamos proteger o descanso.' }).expect(201);
  });

  it('lets a coach send a simple meal plan and the athlete read it', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'MealCoach'), ['coach']);
    const athlete = await createAthlete(t, 'MealClient');
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: 'running', status: 'verified' } });
    await t.api().post('/api/v1/coach/meal-plans').set(coach.auth).send({ athleteIds: [athlete.id], plan: { name: 'Base simples', targets: { training: { kcal: 2200, proteinG: 130 } }, meals: [{ dayType: 'any', order: 0, name: 'Pequeno-almoço', description: 'Iogurte, aveia e fruta.', alternatives: [] }] } }).expect(201);
    const plans = await t.api().get('/api/v1/coach/me/meal-plan').set(athlete.auth).expect(200);
    expect(plans.body[0]).toMatchObject({ name: 'Base simples', active: true });
    expect(plans.body[0].meals[0].name).toBe('Pequeno-almoço');
  });

  it('keeps progress photos private until the athlete shares them', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'PhotoCoach'), ['coach']);
    const athlete = await createAthlete(t, 'PhotoClient');
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: 'running', status: 'verified' } });
    const photo = await t.api().post('/api/v1/me/progress-photos').set(athlete.auth).send({ takenOn: '2026-12-01', mimeType: 'image/jpeg', data: fakeJpeg().toString('base64') }).expect(201);
    await t.api().get(`/api/v1/coach/clients/${athlete.id}/progress-photos`).set(coach.auth).expect(200).expect((res) => expect(res.body).toHaveLength(0));
    await t.api().post(`/api/v1/me/progress-photos/${photo.body.id}/share/${coach.id}`).set(athlete.auth).expect(201);
    await t.api().get(`/api/v1/coach/clients/${athlete.id}/progress-photos`).set(coach.auth).expect(200).expect((res) => expect(res.body[0]).toMatchObject({ id: photo.body.id, takenOn: '2026-12-01' }))
      .expect((res) => { expect(res.body[0]).not.toHaveProperty('data'); expect(res.body[0]).not.toHaveProperty('storageKey'); });
    await t.api().delete(`/api/v1/me/progress-photos/${photo.body.id}/share/${coach.id}`).set(athlete.auth).expect(200);
    await t.api().get(`/api/v1/coach/clients/${athlete.id}/progress-photos`).set(coach.auth).expect(200).expect((res) => expect(res.body).toHaveLength(0));
  });

  it('lists an athlete coached in two sports once, with their alerts', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'RosterCoach'), ['coach']);
    const athlete = await createAthlete(t, 'RosterClient');
    for (const disciplineKey of ['running', 'strength']) await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey, status: 'verified' } });
    const { currentWeek } = (await t.api().get('/api/v1/coach/me/check-ins').set(athlete.auth).expect(200)).body;
    await t.api().put(`/api/v1/coach/me/check-ins/${currentWeek}`).set(athlete.auth).send({ energy: 1, sleep: 3, soreness: 2, stress: 2 }).expect(200);

    const roster = (await t.api().get('/api/v1/coach/clients').set(coach.auth).expect(200)).body;
    expect(roster).toHaveLength(1);
    expect([...roster[0].coach.disciplineKeys].sort()).toEqual(['running', 'strength']);
    expect(roster[0].needsAttention).toEqual(['low_wellbeing']);
    const profile = (await t.api().get(`/api/v1/coach/clients/${athlete.id}/profile`).set(coach.auth).expect(200)).body;
    expect(profile.needsAttention).toEqual(['low_wellbeing']);

    await t.prisma.coachCheckIn.updateMany({ where: { athleteId: athlete.id }, data: { weekStart: '2026-01-05' } });
    expect((await t.api().get('/api/v1/coach/clients').set(coach.auth).expect(200)).body[0].needsAttention).toEqual(['no_check_in']);
  });

  it('asks for check-ins only with a verified coach, and exports them', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'ExportCoach'), ['coach']);
    const athlete = await createAthlete(t, 'ExportClient');
    expect((await t.api().get('/api/v1/coach/me/check-ins').set(athlete.auth).expect(200)).body.hasCoach).toBe(false);
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: 'running', status: 'verified' } });
    const mine = (await t.api().get('/api/v1/coach/me/check-ins').set(athlete.auth).expect(200)).body;
    expect(mine.hasCoach).toBe(true);
    await t.api().put(`/api/v1/coach/me/check-ins/${mine.currentWeek}`).set(athlete.auth).send({ energy: 4, sleep: 4, soreness: 1, stress: 1 }).expect(200);
    await t.api().post('/api/v1/coach/meal-plans').set(coach.auth).send({ athleteIds: [athlete.id], plan: { name: 'Base', meals: [] } }).expect(201);
    const exported = (await t.api().get('/api/v1/me/export').set(athlete.auth).expect(200)).body;
    expect(exported.coachCheckIns).toHaveLength(1);
    expect(exported.coachMealPlans).toHaveLength(1);
  });

  it('clears progress photos from storage when the account is deleted', async () => {
    const athlete = await createAthlete(t, 'PhotoLeaver');
    const cleared: string[] = [];
    await deleteAccount(t.prisma, athlete.id, { enabled: true, deletePrefix: async (prefix: string) => { cleared.push(prefix); return 0; } } as unknown as PhotoStore);
    expect(cleared).toContain(`progress-photos/${athlete.id}/`);
  });
});
