import { createAthlete, createTestApp, type TestApp } from './helpers.js';

describe('CSV imports', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('imports supported strength rows and is idempotent by source and line', async () => {
    const a = await createAthlete(t, 'Importer');
    const csv = 'Date,Exercise,Weight,Weight Unit,Reps,Duration\n10/11/2026,Back Squat,80,kg,5,1h 5m\n10/11/2026,Bench Press,80,lb,8,65 min';
    const first = await t.api().post('/api/v1/imports/csv').set(a.auth).send({ source: 'fitnotes', csv }).expect(201);
    expect(first.body).toMatchObject({ status: 'completed', received: 2, imported: 1, duplicates: 0 });
    const imported = await t.prisma.activity.findFirstOrThrow({ where: { userId: a.id, source: 'import' }, include: { sets: true } });
    expect(imported.durationSec).toBe(3900);
    expect(imported.sets.find((set) => set.exerciseKey === 'bench_press')?.weightKg).toBeCloseTo(36.2874, 3);
    const second = await t.api().post('/api/v1/imports/csv').set(a.auth).send({ source: 'fitnotes', csv }).expect(201);
    expect(second.body).toMatchObject({ status: 'completed', imported: 0, duplicates: 1 });
    expect(await t.prisma.importJob.count({ where: { userId: a.id, status: 'completed' } })).toBeGreaterThanOrEqual(2);
  });
});
