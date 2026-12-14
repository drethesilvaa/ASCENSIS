import { ago, createAthlete, createTestApp, type TestApp } from './helpers.js';

interface Entry { discipline: string; isPrimary: boolean; isRemoved: boolean; destination: { kind: string; key: string }; beltProgress: { label: string } | null; power: number | null }

describe('disciplines overview', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('indexes active paths once, keeps removed ones under other paths, and links belts', async () => {
    const a = await createAthlete(t, 'Pathfinder', { disciplines: [{ key: 'bjj', isPrimary: true }, { key: 'swimming' }, { key: 'football' }] });
    await t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'bjj', kind: 'belt', key: 'blue', stripes: 0, achievedAt: ago(3) }).expect(201);
    await t.api().put('/api/v1/me/disciplines').set(a.auth).send({ disciplines: [{ key: 'bjj', isPrimary: true }, { key: 'swimming' }], remove: ['football'] }).expect(200);

    const o = (await t.api().get('/api/v1/disciplines/overview').set(a.auth).expect(200)).body;
    expect(o.active.map((d: Entry) => d.discipline)).toEqual(['bjj', 'swimming']);
    expect(o.active[0]).toMatchObject({ isPrimary: true, destination: { kind: 'hub', key: 'bjj' }, beltProgress: { label: 'Blue belt' } });
    expect(o.active[1]).toMatchObject({ isPrimary: false, destination: { kind: 'detail', key: 'swimming' } });
    expect(o.other).toEqual([expect.objectContaining({ discipline: 'football', isRemoved: true })]);
    expect(o.recentProgression).toEqual([expect.objectContaining({ discipline: 'bjj', eventType: 'belt', title: 'Blue belt', destination: { kind: 'belt', key: 'bjj' } })]);
  });

  it('works for an athlete with no paths', async () => {
    const a = await createAthlete(t, 'Blank', { disciplines: [] });
    const o = (await t.api().get('/api/v1/disciplines/overview').set(a.auth).expect(200)).body;
    expect(o).toMatchObject({ active: [], other: [], recentProgression: [] });
  });
});
