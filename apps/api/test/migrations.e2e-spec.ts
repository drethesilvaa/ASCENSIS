import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { inject } from 'vitest';
import { createTestApp, type TestApp } from './helpers.js';

/**
 * The run database was built by applying every migration to an empty
 * database (see global-setup.ts). These tests confirm the result matches
 * the Prisma schema exactly and that the constraints the application relies
 * on really exist in PostgreSQL.
 */
describe('database migrations', () => {
  let t: TestApp;
  const env = { ...process.env, DATABASE_URL: inject('databaseUrl') };

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('the schema file is valid', () => {
    expect(() => execFileSync('npx', ['prisma', 'validate'], { env, stdio: 'pipe' })).not.toThrow();
  });

  it('every migration is recorded as applied', async () => {
    const applied = await t.prisma.$queryRaw<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`
      SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name`;
    const onDisk = readdirSync('prisma/migrations', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    expect(applied.map((m) => m.migration_name)).toEqual(onDisk);
    expect(applied.every((m) => m.finished_at !== null && m.rolled_back_at === null)).toBe(true);
  });

  it('the migrated database has no drift from the Prisma schema', () => {
    // Exit code 0 = no difference, 2 = the schema and the migrations disagree.
    expect(() =>
      execFileSync('npx', ['prisma', 'migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--exit-code'], { env, stdio: 'pipe' }),
    ).not.toThrow();
  });

  it('enforces the uniqueness the progression pipeline depends on', async () => {
    const user = await t.prisma.user.create({ data: { email: `constraint-${Date.now()}@example.test`, passwordHash: 'x', profile: { create: { displayName: 'Constraint' } } } });
    const entry = { userId: user.id, amount: 10, sourceType: 'quest' as const, sourceId: 'same-source', localDate: '2026-01-01', reason: 'test', rulesVersion: 'test' };
    await t.prisma.xpEntry.create({ data: entry });
    // The same reward can never be paid twice.
    await expect(t.prisma.xpEntry.create({ data: entry })).rejects.toMatchObject({ code: 'P2002' });

    const imported = { userId: user.id, typeKey: 'running', category: 'fitness', startedAt: new Date(), durationSec: 600, localDate: '2026-01-01', source: 'apple_health' as const, externalId: 'dup', metrics: {} };
    await t.prisma.activity.create({ data: imported });
    await expect(t.prisma.activity.create({ data: imported })).rejects.toMatchObject({ code: 'P2002' });

    await expect(t.prisma.user.create({ data: { email: user.email, passwordHash: 'x' } })).rejects.toMatchObject({ code: 'P2002' });
    await t.prisma.user.delete({ where: { id: user.id } });
  });

  it('cascades: deleting an account leaves no orphaned rows', async () => {
    const user = await t.prisma.user.create({
      data: { email: `cascade-${Date.now()}@example.test`, passwordHash: 'x', profile: { create: { displayName: 'Cascade' } }, character: { create: { name: 'Cascade', appearance: {} } } },
    });
    const activity = await t.prisma.activity.create({
      data: { userId: user.id, typeKey: 'strength_training', category: 'fitness', startedAt: new Date(), durationSec: 600, localDate: '2026-01-01', metrics: {}, sets: { create: { position: 0, exerciseKey: 'back_squat', reps: 5, weightKg: 100 } } },
    });
    await t.prisma.assessment.create({ data: { userId: user.id, typeKey: 'e1rm_squat', rawValue: 116.7, unit: 'kg', score: 50, measuredAt: new Date(), localDate: '2026-01-01', source: 'workout_record', status: 'accepted', activityId: activity.id, engineVersion: 'test' } });

    await t.prisma.user.delete({ where: { id: user.id } });
    const counts = await Promise.all([
      t.prisma.profile.count({ where: { userId: user.id } }),
      t.prisma.character.count({ where: { userId: user.id } }),
      t.prisma.activity.count({ where: { userId: user.id } }),
      t.prisma.activitySet.count({ where: { activityId: activity.id } }),
      t.prisma.assessment.count({ where: { userId: user.id } }),
    ]);
    expect(counts).toEqual([0, 0, 0, 0, 0]);
  });

  it('has the indexes that back the hot queries', async () => {
    const rows = await t.prisma.$queryRaw<{ indexname: string }[]>`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`;
    const names = rows.map((r) => r.indexname);
    for (const expected of ['Activity_userId_localDate_idx', 'Activity_userId_source_externalId_key', 'XpEntry_userId_sourceType_sourceId_key', 'Character_bracketKey_overallPower_idx', 'Assessment_userId_typeKey_measuredAt_idx']) {
      expect(names, expected).toContain(expected);
    }
  });
});
