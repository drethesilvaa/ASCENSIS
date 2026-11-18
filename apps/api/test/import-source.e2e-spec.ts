import { toAthleteProfile } from '../src/modules/progression/mappers.js';
import { ActivitiesService } from '../src/modules/activities/activities.service.js';
import { ProgressionService } from '../src/modules/progression/progression.service.js';
import { ago, createAthlete, createTestApp, type TestApp } from './helpers.js';

/** The `import` activity source (A, for B's CSV and edition-transfer imports). */
describe('import activity source', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  const ingest = async (userId: string, input: { typeKey: string; startedAt: string; durationSec: number; metrics: Record<string, unknown>; source: 'import' | 'wearable'; externalId: string }) => {
    const activities = t.app.get(ActivitiesService);
    const progression = t.app.get(ProgressionService);
    return progression.mutate(userId, async (tx) => {
      const profile = await tx.profile.findUniqueOrThrow({ where: { userId } });
      const result = await activities.ingest(tx, userId, toAthleteProfile(profile), profile.utcOffsetMinutes, { ...input, sourceApp: 'test' });
      if (result.outcome !== 'stored') throw new Error(`not stored: ${result.outcome}`);
      return { value: result.activity, trigger: { type: 'test_import', dates: [result.activity.localDate] } };
    });
  };

  it('stores imports, pays no XP outside the 7-day window, and weights evidence as a workout record', async () => {
    const a = await createAthlete(t, 'Importer');
    const old = (await ingest(a.id, { typeKey: 'strength_training', startedAt: ago(30), durationSec: 3600, source: 'import', externalId: 'csv:old', metrics: { sets: [{ exerciseKey: 'back_squat', reps: 5, weightKg: 100 }] } })).value;
    expect(old.source).toBe('import');
    const oldXp = await t.prisma.xpEntry.aggregate({ where: { userId: a.id, sourceId: { startsWith: old.id } }, _sum: { amount: true } });
    expect(oldXp._sum.amount ?? 0).toBe(0);
    const evidence = await t.prisma.assessment.findMany({ where: { userId: a.id, activityId: old.id } });
    expect(evidence.length).toBeGreaterThan(0);
    expect(evidence.every((e) => e.source === 'workout_record')).toBe(true);

    const recent = (await ingest(a.id, { typeKey: 'running', startedAt: ago(1), durationSec: 1800, source: 'import', externalId: 'csv:recent', metrics: { distanceKm: 5 } })).value;
    const recentXp = await t.prisma.xpEntry.aggregate({ where: { userId: a.id, sourceId: { startsWith: recent.id } }, _sum: { amount: true } });
    expect(recentXp._sum.amount ?? 0).toBeGreaterThan(0);
  });
});
