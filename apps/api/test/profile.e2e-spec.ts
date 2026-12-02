import { createAthlete, createTestApp, lift, localDay, log, run, type Athlete, type TestApp } from './helpers.js';

describe('profile statistics', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  const befriend = async (x: Athlete, y: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(x.auth).send({ userId: y.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(y.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(y.auth).expect(200);
  };
  const puzzle = (userId: string, days: number[]) => t.prisma.gameResult.createMany({
    data: days.map((d) => ({ userId, gameKey: 'sudoku', level: 'easy', puzzle: `daily-${userId}-${d}`, durationSeconds: 120, points: 10, dailyDate: localDay(d), localDate: localDay(d) })),
  });

  it('returns the 12-week chart, calendar, body map, next trophies and shared puzzle streaks', async () => {
    const me = await createAthlete(t, 'Charted', { disciplines: [{ key: 'running', isPrimary: true }] });
    const friend = await createAthlete(t, 'PuzzlePal');
    await befriend(me, friend);
    await log(t, me, run(0, 5, 30));
    await log(t, me, run(8, 8, 50));
    await log(t, me, lift(1, 'back_squat', 80, 5));
    await puzzle(me.id, [0, 1, 2, 3]);
    await puzzle(friend.id, [0, 1, 2]);

    const s = (await t.api().get('/api/v1/me/profile-stats').set(me.auth).expect(200)).body;
    expect(s.weeks).toHaveLength(12);
    expect(s.weeks.at(-1).sessions).toBeGreaterThanOrEqual(1);
    expect(s.weeks.reduce((n: number, w: { sessions: number }) => n + w.sessions, 0)).toBe(3);
    expect(s.top[0].key).toBe('running');
    expect(s.calendar.days.length).toBeGreaterThanOrEqual(2);
    expect(s.body.sets.legs).toBeGreaterThan(0);
    // The squat lands on the legs, nowhere near the chest.
    expect(s.body.muscles).toMatchObject({ quads: 1, glutes: 1, hamstrings: 0.5, chest: 0, biceps: 0 });
    expect(s.nextTrophies.length).toBeGreaterThan(0);
    for (const n of s.nextTrophies) expect(n.current).toBeLessThanOrEqual(n.target);
    expect(s.puzzleFriends).toEqual([expect.objectContaining({ days: 3, player: expect.objectContaining({ userId: friend.id }) })]);
  });

  it('shows a friend their chart, respects the activity-summary setting, and hides it from strangers', async () => {
    const owner = await createAthlete(t, 'Owner', { disciplines: [{ key: 'running', isPrimary: true }] });
    const pal = await createAthlete(t, 'Pal');
    const stranger = await createAthlete(t, 'Stranger');
    await befriend(owner, pal);
    await log(t, owner, run(0, 5, 30));

    const seen = (await t.api().get(`/api/v1/players/${owner.id}/progress`).set(pal.auth).expect(200)).body;
    expect(seen.shared).toBe(true);
    expect(seen.weeks.at(-1).sessions).toBe(1);
    await t.api().get(`/api/v1/players/${owner.id}/progress`).set(stranger.auth).expect(404);

    await t.api().patch('/api/v1/me/profile').set(owner.auth).send({ publicActivitySummary: false }).expect(200);
    expect((await t.api().get(`/api/v1/players/${owner.id}/progress`).set(pal.auth).expect(200)).body).toEqual({ shared: false });
  });

  it('builds the month and year in review, with the previous period for comparison', async () => {
    const a = await createAthlete(t, 'Reviewed', { disciplines: [{ key: 'running', isPrimary: true }] });
    await log(t, a, run(0, 5, 30));
    const month = localDay(0).slice(0, 7);

    const r = (await t.api().get('/api/v1/me/report').query({ period: month }).set(a.auth).expect(200)).body;
    expect(r).toMatchObject({ period: month, kind: 'month', complete: false, sessions: 1, minutes: 30, activeDays: 1, topDiscipline: { key: 'running' } });
    expect(r.xp).toBeGreaterThan(0);
    expect(r.previous.sessions).toBe(0);

    const y = (await t.api().get('/api/v1/me/report').query({ period: month.slice(0, 4) }).set(a.auth).expect(200)).body;
    expect(y.kind).toBe('year');
    expect(y.months).toHaveLength(12);
    expect(y.sessions).toBe(1);

    await t.api().get('/api/v1/me/report').query({ period: '2999-01' }).set(a.auth).expect(400);
    await t.api().get('/api/v1/me/report').query({ period: 'soon' }).set(a.auth).expect(400);
  });

  it('gives an invite link that names the athlete', async () => {
    const a = await createAthlete(t, 'Inviter');
    const inv = (await t.api().get('/api/v1/me/invite').set(a.auth).expect(200)).body;
    expect(inv.url).toMatch(/\/api\/v1\/r\/friend$/);
    expect(inv.message).toContain(inv.name);
  });
  it('sets the profile banner to a shipped sport photo, shows it to friends, and clears it', async () => {
    const me = await createAthlete(t, 'Bannered');
    const pal = await createAthlete(t, 'BannerPal');
    await befriend(me, pal);

    // Nothing chosen: the app follows the main sport.
    expect((await t.api().get('/api/v1/character').set(me.auth).expect(200)).body.bannerKey).toBeNull();

    const set = (await t.api().patch('/api/v1/character').set(me.auth).send({ bannerKey: 'swim' }).expect(200)).body;
    expect(set.bannerKey).toBe('swim');
    // Home reads the character from the progression overview; the profile from the player card.
    expect((await t.api().get('/api/v1/progression').set(me.auth).expect(200)).body.character.bannerKey).toBe('swim');
    expect((await t.api().get(`/api/v1/players/${me.id}`).set(me.auth).expect(200)).body.player.bannerKey).toBe('swim');
    expect((await t.api().get(`/api/v1/players/${me.id}`).set(pal.auth).expect(200)).body.player.bannerKey).toBe('swim');

    // Only banners the app ships; uploads or made-up keys are refused and change nothing.
    await t.api().patch('/api/v1/character').set(me.auth).send({ bannerKey: 'https://example.com/me.jpg' }).expect(400);
    await t.api().patch('/api/v1/character').set(me.auth).send({ bannerKey: 'quests' }).expect(400);
    expect((await t.api().get('/api/v1/character').set(me.auth).expect(200)).body.bannerKey).toBe('swim');

    // Other edits leave it alone; null goes back to the main sport.
    await t.api().patch('/api/v1/character').set(me.auth).send({ featuredBadge: 'profile' }).expect(200);
    expect((await t.api().get('/api/v1/character').set(me.auth).expect(200)).body.bannerKey).toBe('swim');
    expect((await t.api().patch('/api/v1/character').set(me.auth).send({ bannerKey: null }).expect(200)).body.bannerKey).toBeNull();
  });
});
