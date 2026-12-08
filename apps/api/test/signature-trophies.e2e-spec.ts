import { trophyLadder } from '@ascensis/engine';
import { createAthlete, createTestApp, log, run, type TestApp } from './helpers.js';

describe('signature trophies on a session', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  const trophiesOf = async (a: { auth: Record<string, string> }, id: string): Promise<string[]> =>
    ((await t.api().get(`/api/v1/activities/${id}`).set(a.auth).expect(200)).body.trophies as { key: string }[]).map((x) => x.key);

  it('credits a session with the sport trophies it earned, biggest first', async () => {
    const a = await createAthlete(t, 'Medal');
    const res = await log(t, a, run(1, 10.1, 55));
    const keys = await trophiesOf(a, res.activity.id);
    expect(res.progress.events.some((e: { type: string; payload: { key?: string } }) => e.type === 'achievement_unlocked' && e.payload.key === 'sig_R2')).toBe(true);
    expect(keys).toEqual(expect.arrayContaining(['sig_R1', 'sig_R2']));
    expect(keys.indexOf('sig_R2')).toBeLessThan(keys.indexOf('sig_R1'));
  });

  it('grants trophies the history already met quietly, without crediting the next session', async () => {
    const a = await createAthlete(t, 'Backfill');
    await log(t, a, run(3, 10.1, 55));
    // As if the trophies came with an engine upgrade after this history was logged.
    await t.prisma.userAchievement.deleteMany({ where: { userId: a.id, key: { startsWith: 'sig_' } } });

    const res = await log(t, a, run(1, 3, 20));
    const held = (await t.prisma.userAchievement.findMany({ where: { userId: a.id, key: { startsWith: 'sig_' } }, select: { key: true } })).map((x) => x.key);
    expect(held).toEqual(expect.arrayContaining(['sig_R1', 'sig_R2']));
    expect(await trophiesOf(a, res.activity.id)).toEqual([]);
    expect((res.progress.events as { type: string; payload: { key?: string } }[]).filter((e) => e.type === 'achievement_unlocked' && e.payload.key?.startsWith('sig_'))).toEqual([]);
  });

  it("shows a friend the profile's trophy count as the trophy room counts it: a ladder once", async () => {
    const a = await createAthlete(t, 'Shelf');
    const b = await createAthlete(t, 'Viewer');
    await log(t, a, run(2, 10.1, 45));
    await log(t, a, run(1, 10.1, 44));
    await t.api().post('/api/v1/friends/requests').set(b.auth).send({ userId: a.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(a.auth).expect(200)).body.incoming as { id: string }[];
    await t.api().post(`/api/v1/friends/requests/${incoming[0]!.id}/accept`).set(a.auth).expect(200);

    const held = (await t.prisma.userAchievement.findMany({ where: { userId: a.id }, select: { key: true } })).map((x) => x.key);
    const tiles = new Set(held.map((k) => trophyLadder(k) ?? k)).size;
    expect(held.some((k) => trophyLadder(k))).toBe(true);

    const seen = (await t.api().get(`/api/v1/players/${a.id}`).set(b.auth).expect(200)).body.publicSummary.trophies;
    expect(seen.earned).toBe(tiles);
    const defs = (await t.prisma.achievementDefinition.findMany({ where: { active: true }, select: { key: true } })).map((x) => x.key);
    expect(seen.achievementsTotal).toBe(new Set(defs.map((k) => trophyLadder(k) ?? k)).size);
  });
});
