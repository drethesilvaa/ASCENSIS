import { randomUUID } from 'node:crypto';
import { createAthlete, createTestApp, lift, localDay, log, registerAthlete, run, type Athlete, type TestApp } from './helpers.js';

const unique = () => randomUUID().slice(0, 12);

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

  it('gives an invite link that is the athlete\'s own, and welcomes the friend by name', async () => {
    const a = await createAthlete(t, 'Inviter');
    const inv = (await t.api().get('/api/v1/me/invite').set(a.auth).expect(200)).body;
    expect(inv.url).toMatch(/\/api\/v1\/i\/[a-z0-9]{8}$/);
    expect(inv.message).toContain(inv.name);
    expect(inv.message).toContain(inv.url);
    // The same link every time, and a different one for each athlete.
    expect((await t.api().get('/api/v1/me/invite').set(a.auth).expect(200)).body.url).toBe(inv.url);
    const b = await createAthlete(t, 'OtherInviter');
    expect((await t.api().get('/api/v1/me/invite').set(b.auth).expect(200)).body.url).not.toBe(inv.url);

    const path = new URL(inv.url).pathname;
    const page = await t.api().get(path).set('user-agent', 'Mozilla/5.0 (Macintosh)').expect(200);
    expect(page.text).toContain(`${inv.name} invited you to Ascensis.`);
    // In Portuguese, for a Portuguese browser; the athlete's own message follows the app's language.
    expect((await t.api().get(path).set('accept-language', 'pt-PT').expect(200)).text).toContain(`${inv.name} convidou-te para a Ascensis.`);
    expect((await t.api().get('/api/v1/me/invite').set(a.auth).set('accept-language', 'pt-PT').expect(200)).body.message).toContain('Treina comigo');
    // Phones go straight to their store.
    expect((await t.api().get(path).set('user-agent', 'Mozilla/5.0 (Linux; Android 14)').redirects(0).expect(302)).headers.location).toContain('play.google.com');
    // The page counts people (not link previews) and gives the code to type at sign-up.
    expect(page.text).toContain(inv.code);
    expect(inv.message).toContain(`Invite code at sign-up: ${inv.code}`);
    const taps = (await t.api().get('/api/v1/me/invite').set(a.auth).expect(200)).body.taps;
    await t.api().get(path).set('user-agent', 'WhatsApp/2.23 (link preview bot)').expect(200);
    expect((await t.api().get('/api/v1/me/invite').set(a.auth).expect(200)).body.taps).toBe(taps);
    expect(taps).toBeGreaterThanOrEqual(3);
    // A link that is not any athlete's still leads to the app, and says nothing about anyone.
    const unknown = await t.api().get('/api/v1/i/zzzzzzzz').expect(200);
    expect(unknown.text).not.toContain('invited you');
    await t.api().get('/api/v1/i/not%20a%20slug!').expect(200);
  });
  it('credits a friend\'s invite code at sign-up and afterwards, once, and tells the inviter only how many', async () => {
    const inviter = await createAthlete(t, 'Credited');
    const { code, name } = (await t.api().get('/api/v1/me/invite').set(inviter.auth).expect(200)).body;
    // The sign-up screen checks the code as it is typed: a friend's code is valid and names the friend.
    expect((await t.api().get(`/api/v1/creators/codes/${code}`).expect(200)).body).toMatchObject({ valid: true, name, club: null });
    expect((await t.api().get('/api/v1/creators/codes/ZZZZZZZZ').expect(200)).body.valid).toBe(false);

    const email = `${unique()}@example.com`;
    const reg = await t.api().post('/api/v1/auth/register').send({ email, password: 'a-long-enough-password', displayName: 'Newcomer', referralCode: code }).expect(201);
    expect(reg.body.user).toBeDefined();
    await t.api().post('/api/v1/auth/register').send({ email: `${unique()}@example.com`, password: 'a-long-enough-password', displayName: 'Nope', referralCode: 'ZZZZZZZZ' }).expect(400);

    // A second account added the code after sign-up; the same account cannot add it twice, nor use its own.
    const late = await registerAthlete(t, 'LateInvitee');
    await t.api().post('/api/v1/me/referral').set(late.auth).send({ code: ` ${code.toLowerCase()} ` }).expect(201);
    await t.api().post('/api/v1/me/referral').set(late.auth).send({ code }).expect(409);
    await t.api().post('/api/v1/me/referral').set(inviter.auth).send({ code }).expect(400);

    expect((await t.api().get('/api/v1/me/invite').set(inviter.auth).expect(200)).body.signedUp).toBe(2);
    const stranger = await createAthlete(t, 'Stranger');
    expect((await t.api().get('/api/v1/me/invite').set(stranger.auth).expect(200)).body.signedUp).toBe(0);
  });
  it('earns the recruiting trophies only when invited friends finish setup, and keeps them', async () => {
    const inviter = await createAthlete(t, 'Recruiter');
    const { code } = (await t.api().get('/api/v1/me/invite').set(inviter.auth).expect(200)).body;
    const medals = async () => ((await t.api().get('/api/v1/achievements').set(inviter.auth).expect(200)).body.items as { key: string; unlockedAt: string | null; xp?: number }[]).filter((m) => m.key.endsWith('_recruit') || m.key.endsWith('_recruits'));
    expect((await medals()).every((m) => !m.unlockedAt)).toBe(true);
    // The recruiter badge is for those who earned a trophy.
    await t.api().patch('/api/v1/character').set(inviter.auth).send({ featuredBadge: 'recruiter' }).expect(400);

    const join = async (name: string, finishSetup: boolean) => {
      const email = `${unique()}@example.test`;
      const reg = await t.api().post('/api/v1/auth/register').send({ email, password: 'a-long-enough-password', displayName: name, referralCode: code }).expect(201);
      if (!finishSetup) return reg.body.user.id as string;
      await t.prisma.user.update({ where: { id: reg.body.user.id }, data: { emailVerifiedAt: new Date() } });
      const login = await t.api().post('/api/v1/auth/login').send({ email, password: 'a-long-enough-password' }).expect(200);
      await t.api().post('/api/v1/me/onboarding').set({ Authorization: `Bearer ${login.body.accessToken}` }).send({ sex: 'male', birthYear: 1995, heightCm: 180, bodyweightKg: 80, utcOffsetMinutes: 0, disciplines: [] }).expect(201);
      return reg.body.user.id as string;
    };

    // Signed up but not set up: nothing yet.
    await join('Lurker', false);
    expect((await medals()).every((m) => !m.unlockedAt)).toBe(true);

    // Set up: the first trophy arrives without the inviter doing anything, and it carries no XP.
    const first = await join('Finisher', true);
    const after = await medals();
    expect(after.find((m) => m.key === 'first_recruit')?.unlockedAt).toBeTruthy();
    expect(after.find((m) => m.key === 'three_recruits')?.unlockedAt).toBeFalsy();
    expect((await t.api().get('/api/v1/me/invite').set(inviter.auth).expect(200)).body.signedUp).toBe(2);
    // Now the badge can be shown, and others see it with its tier.
    await t.api().patch('/api/v1/character').set(inviter.auth).send({ featuredBadge: 'recruiter' }).expect(200);
    const card = (await t.api().get(`/api/v1/players/${inviter.id}`).set(inviter.auth).expect(200)).body.player;
    expect(card).toMatchObject({ featuredBadge: 'recruiter', recruiterTier: 1 });

    // The friend deleting their account does not take the trophy back.
    await t.prisma.user.delete({ where: { id: first } });
    await t.api().get('/api/v1/me/invite').set(inviter.auth).expect(200);
    await join('Second', true);
    await join('Third', true);
    // Two are left after the deletion; a third makes three.
    await join('Fourth', true);
    const three = await medals();
    expect(three.find((m) => m.key === 'three_recruits')?.unlockedAt).toBeTruthy();
    expect(three.find((m) => m.key === 'first_recruit')?.unlockedAt).toBeTruthy();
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
