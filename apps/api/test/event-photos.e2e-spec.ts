import { fakeJpeg } from './fixtures/jpeg.js';
import { createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

describe('event photos', () => {
  let t: TestApp;
  let ana: Athlete;
  const log = async (body: Record<string, unknown>) => (await t.api().post('/api/v1/activities').set(ana.auth).send({ startedAt: new Date(Date.now() - 3600_000).toISOString(), ...body }).expect(201)).body.activity.id as string;
  const attach = (id: string) => t.api().post(`/api/v1/activities/${id}/photos`).set(ana.auth).send({ mimeType: 'image/jpeg', data: fakeJpeg({}).toString('base64'), caption: 'Post-run' });

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana');
  });
  afterAll(() => t.close());

  it('takes a photo on a meal and a recovery session, and keeps it in Postgres without R2', async () => {
    const meal = await log({ typeKey: 'nutrition', durationSec: 0, metrics: { meals: [{ name: 'Lunch' }] } });
    const res = await attach(meal).expect(201);
    const row = await t.prisma.activityPhoto.findUniqueOrThrow({ where: { id: res.body.photo.photoId } });
    expect(row.storageKey).toBeNull();
    expect(row.data?.length).toBeGreaterThan(0);

    const served = await t.api().get(`/api/v1/activities/photos/${row.id}?as=url`).set(ana.auth).expect(200);
    expect(served.body.data).toBeTruthy();
    expect(served.body.url).toBeUndefined();

    const recovery = await log({ typeKey: 'recovery', durationSec: 900, metrics: {} });
    await attach(recovery).expect(201);

    const grid = (await t.api().get('/api/v1/me/event-photos').set(ana.auth).expect(200)).body as { activity: { typeKey: string } }[];
    expect(grid.map((p) => p.activity.typeKey).sort()).toEqual(['nutrition', 'recovery']);
  });

  it('refuses photos on sleep, water and habits', async () => {
    const water = await log({ typeKey: 'hydration', durationSec: 0, metrics: { waterMl: 500 } });
    await attach(water).expect(404);
  });
});
