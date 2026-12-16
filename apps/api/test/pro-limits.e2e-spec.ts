import { encodePolyline, generateMathSprint } from '@ascensis/engine';
import { EntitlementsService } from '../src/modules/billing/entitlements.service.js';
import { fakeJpeg } from './fixtures/jpeg.js';
import { createAthlete, createTestApp, log, makeAdmin, resetData, run, type Athlete, type TestApp } from './helpers.js';

const sprint = (seed: number) => generateMathSprint('medium', seed).slice(0, 20).map((q, i) => [q.answer, (i + 1) * 2000]);

/** Free limits Ascensis Pro removes (docs/plan/pro-and-lifetime.md). Only while PRO_ENFORCED is on. */
describe('Pro free limits', () => {
  let t: TestApp;
  let enforcePro: (on: boolean) => void;
  let admin: Athlete;
  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    let on = true;
    vi.spyOn(t.app.get(EntitlementsService), 'proEnforced', 'get').mockImplementation(() => on);
    enforcePro = (value) => { on = value; };
    admin = await makeAdmin(t, 'LimitStaff');
  });
  afterEach(() => enforcePro(true));
  afterAll(() => t.close());

  const giveaPro = (who: Athlete) => t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: who.id, features: ['pro'] }).expect(201);
  const expectLimit = (body: Record<string, unknown>, limit: string) => expect(body).toMatchObject({ code: 'pro_limit', feature: 'pro', limit });

  it('caps open rivalries at 2 for free accounts, and Pro lifts it', async () => {
    const me = await createAthlete(t, 'RivalFree');
    const [a, b, c] = await Promise.all([createAthlete(t, 'RivalA'), createAthlete(t, 'RivalB'), createAthlete(t, 'RivalC')]);
    const challenge = (opponent: Athlete, expected: number) => t.api().post('/api/v1/rivalries').set(me.auth).send({ opponentId: opponent.id, metric: 'xp', durationDays: 7 }).expect(expected);
    await challenge(a, 201);
    await challenge(b, 201);
    expectLimit((await challenge(c, 409)).body, 'activeRivalries');
    // Off while Pro isn't on sale.
    enforcePro(false);
    await challenge(c, 201);
  });

  it('lets a free athlete found 1 guild, and Pro found more', async () => {
    const me = await createAthlete(t, 'GuildFree');
    await t.api().post('/api/v1/guilds').set(me.auth).send({ name: 'Limit One', tag: 'LIM1' }).expect(201);
    expectLimit((await t.api().post('/api/v1/guilds').set(me.auth).send({ name: 'Limit Two', tag: 'LIM2' }).expect(409)).body, 'guildsCreated');
    await giveaPro(me);
    await t.api().post('/api/v1/guilds').set(me.auth).send({ name: 'Limit Two', tag: 'LIM2' }).expect(201);
  });

  it('keeps 10 progress photos free; the ones already there stay', async () => {
    const me = await createAthlete(t, 'PhotoFree');
    const upload = (expected: number) => t.api().post('/api/v1/me/progress-photos').set(me.auth).send({ takenOn: '2026-12-01', mimeType: 'image/jpeg', data: fakeJpeg().toString('base64') }).expect(expected);
    for (let i = 0; i < 10; i++) await upload(201);
    expectLimit((await upload(409)).body, 'progressPhotos');
    expect((await t.api().get('/api/v1/me/progress-photos').set(me.auth).expect(200)).body.photos ?? []).toBeDefined();
    expect(await t.prisma.progressPhoto.count({ where: { athleteId: me.id } })).toBe(10);
  });

  it('allows 3 practice games a day for free accounts', async () => {
    const me = await createAthlete(t, 'GamesFree');
    const play = (seed: number, expected: number) => t.api().post('/api/v1/games/math/solves').set(me.auth).send({ level: 'medium', seed, answers: sprint(seed) }).expect(expected);
    await play(701, 201);
    await play(702, 201);
    await play(703, 201);
    expect((await t.api().get('/api/v1/games').set(me.auth).expect(200)).body.practice).toEqual({ today: 3, limit: 3 });
    expectLimit((await play(704, 409)).body, 'practiceGamesPerDay');
    await giveaPro(me);
    expect((await t.api().get('/api/v1/games').set(me.auth).expect(200)).body.practice).toEqual({ today: 0, limit: null });
    await play(704, 201);
  });

  it('shows free accounts the last 60 days of sessions; older ones come back with Pro', async () => {
    const me = await createAthlete(t, 'HistoryFree');
    const old = (await log(t, me, run(1, 5, 30))).activity.id as string;
    await log(t, me, run(2, 5, 30));
    const longAgo = new Date(Date.now() - 90 * 86_400_000);
    await t.prisma.activity.update({ where: { id: old }, data: { startedAt: longAgo, localDate: longAgo.toISOString().slice(0, 10) } });

    const free = (await t.api().get('/api/v1/activities').set(me.auth).expect(200)).body;
    expect(free.historyFloor).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(free.items.map((a: { id: string }) => a.id)).not.toContain(old);
    await t.api().get(`/api/v1/activities/${old}`).set(me.auth).expect(404);
    const stats = (await t.api().get('/api/v1/me/profile-stats').set(me.auth).expect(200)).body;
    expect(stats.calendar.from).toBe(free.historyFloor);
    expectLimit((await t.api().get('/api/v1/me/report').query({ period: String(new Date().getUTCFullYear()) }).set(me.auth).expect(409)).body, 'historyDays');
    // The default report (last month) stays free.
    await t.api().get('/api/v1/me/report').set(me.auth).expect(200);

    await giveaPro(me);
    const pro = (await t.api().get('/api/v1/activities').set(me.auth).expect(200)).body;
    expect(pro.historyFloor).toBeNull();
    expect(pro.items.map((a: { id: string }) => a.id)).toContain(old);
  });

  it('counts a Coach plan as Pro', async () => {
    const me = await createAthlete(t, 'CoachPro');
    await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: me.id, features: ['coach'] }).expect(201);
    expect((await t.api().get('/api/v1/activities').set(me.auth).expect(200)).body.historyFloor).toBeNull();
  });

  it('keeps pinning stickers for Pro; taking a pin off is always allowed', async () => {
    const me = await createAthlete(t, 'StickerFree');
    expectLimit((await t.api().put('/api/v1/me/stickers/pin').set(me.auth).send({ id: 'sport_bjj' }).expect(409)).body, 'stickers');
    await t.api().put('/api/v1/me/stickers/pin').set(me.auth).send({ id: null }).expect(200);
    expectLimit((await t.api().get('/api/v1/me/stickers').set(me.auth).expect(409)).body, 'stickers');
    await giveaPro(me);
    await t.api().get('/api/v1/me/stickers').set(me.auth).expect(200);
  });

  it('keeps the friends and global boards free; filters are Pro', async () => {
    const me = await createAthlete(t, 'BoardFree');
    await t.api().get('/api/v1/leaderboards').set(me.auth).expect(200);
    await t.api().get('/api/v1/leaderboards').query({ scope: 'friends' }).set(me.auth).expect(200);
    expectLimit((await t.api().get('/api/v1/leaderboards').query({ ageBracket: 'm40' }).set(me.auth).expect(409)).body, 'leaderboardFilters');
    expectLimit((await t.api().get('/api/v1/leaderboards').query({ metric: 'overall_power', discipline: 'running' }).set(me.auth).expect(409)).body, 'leaderboardFilters');
    await giveaPro(me);
    await t.api().get('/api/v1/leaderboards').query({ ageBracket: 'm40' }).set(me.auth).expect(200);
  });

  it('exports sessions as CSV and a route as GPX with Pro only', async () => {
    const me = await createAthlete(t, 'ExportFree');
    const points = Array.from({ length: 50 }, (_, i) => ({ latitude: 38.7 + i * 0.00018, longitude: -9.14 }));
    const id = (await log(t, me, { ...run(1, 1, 8), route: encodePolyline(points), force: true })).activity.id as string;
    expectLimit((await t.api().get('/api/v1/activities/export.csv').set(me.auth).expect(409)).body, 'export');
    expectLimit((await t.api().get(`/api/v1/activities/${id}/route.gpx`).set(me.auth).expect(409)).body, 'export');
    await giveaPro(me);
    const csv = (await t.api().get('/api/v1/activities/export.csv').set(me.auth).expect(200)).body;
    expect(csv.filename).toMatch(/\.csv$/);
    expect(csv.content.split('\n')[0]).toContain('date,started_at,type');
    expect(csv.content).toContain(id);
    const gpx = (await t.api().get(`/api/v1/activities/${id}/route.gpx`).set(me.auth).expect(200)).body;
    expect(gpx.content).toContain('<gpx version="1.1"');
    expect(gpx.content.match(/<trkpt /g)?.length).toBeGreaterThan(10);
    // Someone else's session is never exported.
    const other = await createAthlete(t, 'ExportOther');
    await giveaPro(other);
    await t.api().get(`/api/v1/activities/${id}/route.gpx`).set(other.auth).expect(404);
  });

  it('gives free accounts 60 days of attribute and power history', async () => {
    const me = await createAthlete(t, 'ChartsFree');
    const power = (await t.api().get('/api/v1/progression/power').set(me.auth).expect(200)).body;
    expect(power.historyFloor).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await giveaPro(me);
    expect((await t.api().get('/api/v1/progression/power').set(me.auth).expect(200)).body.historyFloor).toBeNull();
  });

  it('trims class paths, the profile tree and old profile history for free accounts', async () => {
    const me = await createAthlete(t, 'ClassesFree');
    const character = await t.prisma.character.findUniqueOrThrow({ where: { userId: me.id } });
    const longAgo = new Date(Date.now() - 200 * 86_400_000);
    await t.prisma.classHistory.create({ data: { characterId: character.id, classKey: 'sprinter', affinity: 50, selectedAt: longAgo, endedAt: longAgo } });

    const free = (await t.api().get('/api/v1/progression').set(me.auth).expect(200)).body;
    const locked = free.classes.filter((c: { locked?: string }) => c.locked === 'pro');
    expect(locked.length).toBeGreaterThan(0);
    expect(locked.every((c: { drivers: unknown[]; requirement?: unknown }) => c.drivers.length === 0 && c.requirement === undefined)).toBe(true);
    // The closest locked class keeps its path.
    expect(free.classes.some((c: { unlocked: boolean; locked?: string; drivers: unknown[] }) => !c.unlocked && !c.locked && c.drivers.length > 0)).toBe(true);
    expect(free.evolutionPath.every((p: { reachable: boolean }) => p.reachable)).toBe(true);
    const freeHistory = (await t.api().get('/api/v1/character/history').set(me.auth).expect(200)).body;
    expect(freeHistory.historyFloor).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(freeHistory.classes).toHaveLength(0);

    await giveaPro(me);
    const pro = (await t.api().get('/api/v1/progression').set(me.auth).expect(200)).body;
    expect(pro.classes.some((c: { locked?: string }) => c.locked)).toBe(false);
    expect(pro.evolutionPath.length).toBeGreaterThanOrEqual(free.evolutionPath.length);
    const proHistory = (await t.api().get('/api/v1/character/history').set(me.auth).expect(200)).body;
    expect(proHistory.historyFloor).toBeNull();
    expect(proHistory.classes).toHaveLength(1);
  });
});
