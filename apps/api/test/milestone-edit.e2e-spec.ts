import { ago, createAthlete, createTestApp, type TestApp } from './helpers.js';

describe('editing milestones', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('corrects a competition result, its date and its organiser', async () => {
    const a = await createAthlete(t, 'Runner');
    const made = (await t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'running', kind: 'competition', key: 'half', label: 'City half, 1:42', achievedAt: ago(30) }).expect(201)).body;
    const when = ago(40);
    const edited = (await t.api().patch(`/api/v1/milestones/${made.milestone.id}`).set(a.auth).send({ label: 'City half marathon · 1:41:58', achievedAt: when, federation: 'City RC' }).expect(200)).body;
    expect(edited.milestone).toMatchObject({ label: 'City half marathon · 1:41:58', data: expect.objectContaining({ federation: 'City RC' }) });
    expect(new Date(edited.milestone.achievedAt).toISOString()).toBe(new Date(when).toISOString());
    await t.api().patch(`/api/v1/milestones/${made.milestone.id}`).set(a.auth).send({ achievedAt: new Date(Date.now() + 86_400_000).toISOString() }).expect(400);
  });

  it('keeps a competition result structured', async () => {
    const a = await createAthlete(t, 'Medallist');
    const made = (await t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'bjj', kind: 'competition', key: 'open', label: 'Lisbon Open · Gold', event: 'Lisbon Open', result: { type: 'medal', value: 'gold', category: 'Blue, -76 kg' }, achievedAt: ago(3) }).expect(201)).body;
    expect(made.milestone.data).toMatchObject({ event: 'Lisbon Open', result: { type: 'medal', value: 'gold', category: 'Blue, -76 kg' } });
    const edited = (await t.api().patch(`/api/v1/milestones/${made.milestone.id}`).set(a.auth).send({ label: 'Lisbon Open · Silver', result: { type: 'medal', value: 'silver' } }).expect(200)).body;
    expect(edited.milestone.data.result).toEqual({ type: 'medal', value: 'silver' });
    expect(edited.milestone.data.event).toBe('Lisbon Open');
  });

  it('re-checks a belt against the rules when its date moves, and moves its evidence', async () => {
    const a = await createAthlete(t, 'Mover');
    const send = (key: string, achievedAt: string) => t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'bjj', kind: 'belt', key, stripes: 0, achievedAt }).expect(201);
    await send('blue', ago(1000));
    const purple = (await send('purple', ago(900))).body;
    expect(purple.issues.map((i: { code: string }) => i.code)).toContain('short_time_in_grade');

    const moved = ago(200);
    const fixed = (await t.api().patch(`/api/v1/milestones/${purple.milestone.id}`).set(a.auth).send({ achievedAt: moved }).expect(200)).body;
    expect(fixed.issues.map((i: { code: string }) => i.code)).not.toContain('short_time_in_grade');
    const evidence = await t.prisma.assessment.findFirstOrThrow({ where: { milestoneId: purple.milestone.id } });
    expect(evidence.status).not.toBe('flagged');
    expect(evidence.measuredAt.toISOString()).toBe(moved);
  });

  it('locks a verified milestone apart from its notes', async () => {
    const a = await createAthlete(t, 'Locked');
    const made = (await t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'bjj', kind: 'belt', key: 'white', stripes: 1, achievedAt: ago(50) }).expect(201)).body;
    await t.prisma.milestone.update({ where: { id: made.milestone.id }, data: { verification: 'verified' } });
    await t.api().patch(`/api/v1/milestones/${made.milestone.id}`).set(a.auth).send({ achievedAt: ago(60) }).expect(409);
    const noted = (await t.api().patch(`/api/v1/milestones/${made.milestone.id}`).set(a.auth).send({ federation: 'Gracie Academy' }).expect(200)).body;
    expect(noted.milestone.data).toMatchObject({ federation: 'Gracie Academy', stripes: 1 });
  });

  it('only edits your own milestones', async () => {
    const a = await createAthlete(t, 'Owner');
    const b = await createAthlete(t, 'Other');
    const made = (await t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'running', kind: 'certification', key: 'c', label: 'Coach L1', achievedAt: ago(5) }).expect(201)).body;
    await t.api().patch(`/api/v1/milestones/${made.milestone.id}`).set(b.auth).send({ label: 'Mine now' }).expect(404);
  });
});
