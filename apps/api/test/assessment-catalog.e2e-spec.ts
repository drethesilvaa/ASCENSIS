import { createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

interface CatalogType { key: string; latest: { score: number } | null; lastXpAt: string | null; standardizedOnRecord: boolean }

describe('assessment catalogue: what the next result is worth', () => {
  let t: TestApp;
  let a: Athlete;
  const catalog = async () => (await t.api().get('/api/v1/assessments/catalog').set(a.auth).expect(200)).body as { types: CatalogType[]; xpPaidToday: number };
  const find = (types: CatalogType[], key: string) => types.find((x) => x.key === key)!;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    a = await createAthlete(t, 'Measurer');
  });
  afterAll(() => t.close());

  it('starts with nothing paid and nothing on record', async () => {
    const c = await catalog();
    expect(c.xpPaidToday).toBe(0);
    expect(find(c.types, 'max_pushups')).toMatchObject({ latest: null, lastXpAt: null, standardizedOnRecord: false });
  });

  it('records when XP was paid, today’s count, and what counts toward the rank', async () => {
    await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'max_pushups', rawValue: 30 }).expect(201);
    await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'plank_hold', rawValue: 90, source: 'self_reported' }).expect(201);
    const c = await catalog();
    expect(c.xpPaidToday).toBe(2);
    expect(find(c.types, 'max_pushups').lastXpAt).not.toBeNull();
    expect(find(c.types, 'max_pushups').standardizedOnRecord).toBe(true);
    // An estimate pays XP but does not count as a standardized test.
    expect(find(c.types, 'plank_hold')).toMatchObject({ standardizedOnRecord: false });
    expect(find(c.types, 'plank_hold').lastXpAt).not.toBeNull();
  });

  it('keeps the first payment date when a retest inside the cooldown pays nothing', async () => {
    const before = find((await catalog()).types, 'max_pushups').lastXpAt;
    const res = await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'max_pushups', rawValue: 32 }).expect(201);
    expect(res.body.xpAwarded).toBe(0);
    const c = await catalog();
    expect(find(c.types, 'max_pushups').lastXpAt).toBe(before);
    expect(c.xpPaidToday).toBe(2);
  });

  it('ignores the analytics fields the app sends with a result', async () => {
    const res = await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'broad_jump', rawValue: 220, from: 'profile_ring', firstTime: true }).expect(201);
    expect(res.body.assessment).not.toHaveProperty('from');
  });
});
