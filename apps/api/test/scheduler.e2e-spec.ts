import { randomUUID } from 'node:crypto';
import { RetentionService } from '../src/modules/scheduler/retention.service.js';
import { SchedulerService } from '../src/modules/scheduler/scheduler.service.js';
import { createAthlete, createTestApp, makeAdmin, type TestApp } from './helpers.js';

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

describe('scheduler', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('allows staff to run an idempotent refresh and rejects athletes', async () => {
    const athlete = await createAthlete(t, 'Scheduled');
    await t.api().post('/api/v1/admin/scheduler/run').set(athlete.auth).expect(403);
    const admin = await makeAdmin(t, 'SchedulerAdmin');
    const result = await t.api().post('/api/v1/admin/scheduler/run').set(admin.auth).expect(201);
    expect(result.body).toMatchObject({ trigger: 'manual' });
    expect(result.body.athletes).toBeGreaterThanOrEqual(athlete.id ? 1 : 0);
  });

  it('refreshes recent athletes daily and athletes who stayed away weekly', async () => {
    const active = await createAthlete(t, 'Recent');
    const away = await createAthlete(t, 'Away');
    const longAway = await createAthlete(t, 'LongAway');
    const set = async (userId: string, seen: Date, calculated: Date) => {
      await t.prisma.profile.update({ where: { userId }, data: { lastSeenAt: seen } });
      await t.prisma.character.update({ where: { userId }, data: { calculatedAt: calculated } });
    };
    await set(active.id, daysAgo(1), daysAgo(2));
    await set(away.id, daysAgo(30), daysAgo(2));
    await set(longAway.id, daysAgo(30), daysAgo(8));

    await t.app.get(SchedulerService).runOnce('manual');

    const at = async (userId: string) => (await t.prisma.character.findUniqueOrThrow({ where: { userId }, select: { calculatedAt: true } })).calculatedAt!.getTime();
    expect(await at(active.id)).toBeGreaterThan(daysAgo(0.01).getTime());
    expect(await at(away.id)).toBeLessThan(daysAgo(1).getTime());
    expect(await at(longAway.id)).toBeGreaterThan(daysAgo(0.01).getTime());
  });

  it('records no calculation run when a recalculation changes nothing', async () => {
    const athlete = await createAthlete(t, 'Quiet');
    // Daily refreshes twice over: whatever they record, no run is stored without a change.
    for (let i = 0; i < 2; i++) {
      await t.prisma.character.update({ where: { userId: athlete.id }, data: { calculatedAt: daysAgo(1) } });
      await t.app.get(SchedulerService).runOnce('manual');
    }
    const runs = await t.prisma.calculationRun.findMany({ where: { userId: athlete.id }, select: { changes: true } });
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.every((r) => Array.isArray(r.changes) && r.changes.length > 0)).toBe(true);
  });

  it('trims tables that only grow and keeps what is still needed', async () => {
    const a = await createAthlete(t, 'Retained');
    const userId = a.id;
    const token = (expiresAt: Date) => ({ userId, tokenHash: randomUUID(), familyId: randomUUID(), expiresAt });
    await t.prisma.refreshToken.createMany({ data: [token(daysAgo(3)), token(new Date(Date.now() + DAY))] });

    const emptyRun = await t.prisma.calculationRun.create({ data: { userId, trigger: 'test', engineVersion: 'x', changes: [], createdAt: daysAgo(3) } });
    const run = await t.prisma.calculationRun.create({ data: { userId, trigger: 'test', engineVersion: 'x', changes: [{ kind: 'xp' }], createdAt: daysAgo(400) } });
    // Two snapshots in the same old week: one is thinned. One recent snapshot is kept.
    const snap = (createdAt: Date) => ({ userId, overall: 1, physical: 1, rankPower: 1, overallIndex: 0.01, specializations: [], breakdown: {}, confidence: 0, formulaVersion: 'x', runId: run.id, createdAt });
    const monday = new Date(daysAgo(300));
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    monday.setUTCHours(10, 0, 0, 0);
    await t.prisma.powerSnapshot.createMany({ data: [snap(monday), snap(new Date(monday.getTime() + DAY)), snap(daysAgo(10))] });

    await t.prisma.notification.createMany({ data: [
      { userId, category: 'test', title: 'old read', body: '', readAt: daysAgo(100), createdAt: daysAgo(100) },
      { userId, category: 'test', title: 'old unread', body: '', createdAt: daysAgo(100) },
    ] });

    await t.app.get(RetentionService).runOnce(new Date());

    const tokens = await t.prisma.refreshToken.findMany({ where: { userId }, select: { expiresAt: true } });
    expect(tokens.every((x) => x.expiresAt.getTime() > daysAgo(1).getTime())).toBe(true);
    expect(await t.prisma.calculationRun.findUnique({ where: { id: emptyRun.id } })).toBeNull();
    // The old run still has a snapshot pointing at it, so it stays.
    expect(await t.prisma.calculationRun.findUnique({ where: { id: run.id } })).not.toBeNull();
    const snaps = await t.prisma.powerSnapshot.findMany({ where: { userId, runId: run.id }, orderBy: { createdAt: 'asc' } });
    expect(snaps).toHaveLength(2);
    expect(snaps[0]!.createdAt.getTime()).toBe(monday.getTime() + DAY);
    const titles = (await t.prisma.notification.findMany({ where: { userId, category: 'test' } })).map((n) => n.title);
    expect(titles).toEqual(['old unread']);
  });
});
