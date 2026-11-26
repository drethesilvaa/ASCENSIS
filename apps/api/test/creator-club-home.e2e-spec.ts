import { addDays } from '@ascensis/engine';
import { fakeJpeg } from './fixtures/jpeg.js';
import { createAthlete, createTestApp, makeAdmin, type Athlete, type TestApp } from './helpers.js';

const today = () => new Date().toISOString().slice(0, 10);

describe('creator club home', () => {
  let t: TestApp;
  let creator: Athlete;
  let fanA: Athlete;
  let fanB: Athlete;
  let fanC: Athlete;
  let clubId: string;

  beforeAll(async () => {
    t = await createTestApp();
    const admin = await makeAdmin(t, 'Home Staff');
    creator = await createAthlete(t, 'Creator Nia');
    const influencerId = (await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: 'NIA', name: 'Nia Rolls' }).expect(201)).body.id;
    clubId = (await t.api().post(`/api/v1/admin/creators/${influencerId}/club`).set(admin.auth).send({ userId: creator.id }).expect(201)).body.id;
    fanA = await createAthlete(t, 'Fan Ana');
    fanB = await createAthlete(t, 'Fan Bruno');
    fanC = await createAthlete(t, 'Fan Carla');
    await t.api().post('/api/v1/organisations/join').set(fanA.auth).send({ code: 'NIA', showOnLeaderboard: true }).expect(200);
    await t.api().post('/api/v1/organisations/join').set(fanB.auth).send({ code: 'NIA' }).expect(200);
    await t.api().post('/api/v1/organisations/join').set(fanC.auth).send({ code: 'NIA', showOnLeaderboard: true }).expect(200);
  });
  afterAll(() => t.close());

  const xp = (userId: string, amount: number, sourceId: string) =>
    t.prisma.xpEntry.create({ data: { userId, amount, sourceType: 'activity', sourceId, localDate: today(), reason: 'test', rulesVersion: 'test' } });

  it('lets organisers set the club profile and photo, which anyone can preview before joining', async () => {
    await t.api().patch(`/api/v1/organisations/${clubId}/profile`).set(fanA.auth).send({ bio: 'Nope' }).expect(403);
    await t.api().patch(`/api/v1/organisations/${clubId}/profile`).set(creator.auth).send({ links: { website: 'http://insecure.example' } }).expect(400);
    await t.api().patch(`/api/v1/organisations/${clubId}/profile`).set(creator.auth).send({ accentColor: 'not-a-colour' }).expect(400);
    const saved = (await t.api().patch(`/api/v1/organisations/${clubId}/profile`).set(creator.auth)
      .send({ bio: 'Guard retention every week.', links: { instagram: '@nia.rolls', tiktok: '', website: 'https://nia.example' } }).expect(200)).body;
    expect(saved).toMatchObject({ bio: 'Guard retention every week.', links: { instagram: 'nia.rolls', website: 'https://nia.example' } });
    expect(saved.links).not.toHaveProperty('tiktok');

    const photo = (await t.api().put(`/api/v1/organisations/${clubId}/photo`).set(creator.auth).send({ mimeType: 'image/jpeg', data: fakeJpeg().toString('base64') }).expect(200)).body;
    expect(photo.photoUrl).toMatch(/^\/organisation-photos\//);
    await t.api().get(`/api/v1${photo.photoUrl}`).expect(200).expect('content-type', 'image/jpeg');

    const preview = (await t.api().get('/api/v1/creators/codes/nia').expect(200)).body;
    expect(preview.club).toMatchObject({ id: clubId, bio: 'Guard retention every week.', photoUrl: photo.photoUrl, members: 4 });

    const detail = (await t.api().get(`/api/v1/organisations/${clubId}`).set(fanB.auth).expect(200)).body;
    expect(detail).toMatchObject({ profile: { bio: 'Guard retention every week.', photoUrl: photo.photoUrl }, memberCount: 4, shownOnLeaderboard: false });
    expect(detail.creator.clubUrl).toMatch(/\/api\/v1\/c\/nia$/);
  });

  it('serves a club link page that opens the club in the app', async () => {
    const page = await t.api().get('/api/v1/c/NIA').set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)').expect(200);
    expect(page.text).toContain("Nia Rolls&#39;s club");
    expect(page.text).toMatch(/:\/\/join\?code=NIA/);
    expect(page.text).toContain('<b>NIA</b>');
    await t.api().get('/api/v1/c/NOBODY').expect(404);
  });

  it('ranks only members who opted in, and shows each member where they would be', async () => {
    await xp(fanA.id, 120, 'a1');
    await xp(fanB.id, 300, 'b1');
    await xp(fanC.id, 120, 'c1');
    await xp(creator.id, 50, 'n1');

    const asA = (await t.api().get(`/api/v1/organisations/${clubId}/leaderboard`).set(fanA.auth).expect(200)).body;
    expect(asA.entries.map((e: { position: number; xp: number }) => [e.position, e.xp])).toEqual([[1, 120], [1, 120]]);
    expect(asA.entries.map((e: { player: { name: string } }) => e.player.name)).not.toContain('Fan Bruno');
    expect(asA.me).toMatchObject({ position: 1, shown: true, xp: 120 });

    // Bruno is hidden, but sees he would top the table.
    const asB = (await t.api().get(`/api/v1/organisations/${clubId}/leaderboard`).set(fanB.auth).expect(200)).body;
    expect(asB.entries).toHaveLength(2);
    expect(asB.me).toMatchObject({ position: 1, shown: false, xp: 300 });

    await t.api().put(`/api/v1/organisations/${clubId}/leaderboard`).set(fanB.auth).send({ show: true }).expect(200);
    const after = (await t.api().get(`/api/v1/organisations/${clubId}/leaderboard`).set(fanA.auth).expect(200)).body;
    expect(after.entries.map((e: { position: number }) => e.position)).toEqual([1, 2, 2]);
    expect(after.me.position).toBe(2);

    const outsider = await createAthlete(t, 'Not In Club');
    await t.api().get(`/api/v1/organisations/${clubId}/leaderboard`).set(outsider.auth).expect(404);
  });

  it('lets organisers post and pin, members react, and tells members about a new post', async () => {
    await t.api().post(`/api/v1/organisations/${clubId}/posts`).set(fanA.auth).send({ body: 'Fan post' }).expect(403);
    const first = (await t.api().post(`/api/v1/organisations/${clubId}/posts`).set(creator.auth).send({ body: 'Welcome to the club!', pinned: true }).expect(201)).body;
    const second = (await t.api().post(`/api/v1/organisations/${clubId}/posts`).set(creator.auth).send({ body: 'New drill tonight.', notify: false }).expect(201)).body;
    expect(first).toMatchObject({ pinned: true, reactions: 0, reacted: false, author: { name: expect.any(String) } });

    await vi.waitFor(async () => {
      expect(await t.prisma.notification.count({ where: { category: 'organisation', data: { path: ['postId'], equals: first.id } } })).toBe(3);
    });
    expect(await t.prisma.notification.count({ where: { data: { path: ['postId'], equals: second.id } } })).toBe(0);

    await t.api().put(`/api/v1/organisations/${clubId}/posts/${first.id}/reaction`).set(fanA.auth).expect(200);
    const reacted = (await t.api().put(`/api/v1/organisations/${clubId}/posts/${first.id}/reaction`).set(fanB.auth).expect(200)).body;
    expect(reacted).toEqual({ reacted: true, reactions: 2 });
    expect((await t.api().delete(`/api/v1/organisations/${clubId}/posts/${first.id}/reaction`).set(fanB.auth).expect(200)).body).toEqual({ reacted: false, reactions: 1 });

    const list = (await t.api().get(`/api/v1/organisations/${clubId}/posts`).set(fanA.auth).expect(200)).body;
    expect(list.posts.map((p: { id: string }) => p.id)).toEqual([first.id, second.id]);
    expect(list).toMatchObject({ canPost: false, next: null });
    expect(list.posts[0]).toMatchObject({ reacted: true, reactions: 1 });

    // Pinning another post unpins the first; the club page shows the pinned one.
    await t.api().patch(`/api/v1/organisations/${clubId}/posts/${second.id}`).set(creator.auth).send({ pinned: true }).expect(200);
    const detail = (await t.api().get(`/api/v1/organisations/${clubId}`).set(fanC.auth).expect(200)).body;
    expect(detail.pinnedPost).toMatchObject({ id: second.id, body: 'New drill tonight.' });
    expect(await t.prisma.organisationPost.count({ where: { organisationId: clubId, pinned: true } })).toBe(1);

    await t.api().delete(`/api/v1/organisations/${clubId}/posts/${second.id}`).set(fanA.auth).expect(403);
    await t.api().delete(`/api/v1/organisations/${clubId}/posts/${second.id}`).set(creator.auth).expect(204);
    expect((await t.api().get(`/api/v1/organisations/${clubId}`).set(fanC.auth).expect(200)).body.pinnedPost).toBeNull();
  });

  it('notifies members of a launched challenge, carries its prize, and shows each member their progress', async () => {
    const template = (await t.api().post(`/api/v1/organisations/${clubId}/templates`).set(creator.auth)
      .send({ title: 'Guard week', objective: { kind: 'active_days', target: 3 }, prize: 'Top 3 get a shout-out' }).expect(201)).body;
    expect(template.prize).toBe('Top 3 get a shout-out');
    const challenge = (await t.api().post(`/api/v1/organisations/${clubId}/templates/${template.id}/launch`).set(creator.auth).send({ startsOn: today(), durationDays: 10 }).expect(201)).body;
    expect(challenge.prize).toBe('Top 3 get a shout-out');

    await vi.waitFor(async () => {
      expect(await t.prisma.notification.count({ where: { category: 'challenge', data: { path: ['challengeId'], equals: challenge.id } } })).toBe(3);
    });
    expect(await t.prisma.notification.count({ where: { userId: creator.id, data: { path: ['challengeId'], equals: challenge.id } } })).toBe(0);

    await t.api().post(`/api/v1/challenges/${challenge.id}/join`).set(fanA.auth).expect(200);
    const detail = (await t.api().get(`/api/v1/organisations/${clubId}`).set(fanA.auth).expect(200)).body;
    expect(detail.challenges[0]).toMatchObject({ id: challenge.id, state: 'running', myStatus: 'joined', target: 3, prize: 'Top 3 get a shout-out' });
  });

  it('reminds unfinished participants three days before a challenge ends, once', async () => {
    const started = addDays(today(), -7);
    const challenge = await t.prisma.challenge.create({ data: { scope: 'organisation', title: 'Ending soon', objective: { kind: 'active_days', target: 5 }, organisationId: clubId, creatorId: creator.id, startsOn: started, endsOn: addDays(today(), 2) } });
    await t.prisma.challengeParticipant.createMany({ data: [
      { challengeId: challenge.id, userId: fanA.id, status: 'joined', progress: 4 },
      { challengeId: challenge.id, userId: fanB.id, status: 'joined', progress: 1 },
      { challengeId: challenge.id, userId: fanC.id, status: 'completed', progress: 5 },
    ] });
    const admin = await makeAdmin(t, 'Scheduler Staff');
    const first = (await t.api().post('/api/v1/admin/scheduler/run').set(admin.auth).expect(201)).body;
    expect(first.challengeNudges).toBeGreaterThanOrEqual(2);
    const notes = await t.prisma.notification.findMany({ where: { data: { path: ['challengeId'], equals: challenge.id } } });
    const byUser = new Map(notes.map((n) => [n.userId, `${n.title} | ${n.body}`]));
    expect(byUser.size).toBe(2);
    expect(byUser.get(fanA.id)).toBe("3 days left: Ending soon | You're #2 of 3. A session or two could move you up.");
    expect(byUser.get(fanB.id)).toBe("3 days left: Ending soon | You're #3 of 3. A session or two could move you up.");
    await t.prisma.schedulerLease.updateMany({ data: { owner: null, lockedUntil: null } });
    await t.api().post('/api/v1/admin/scheduler/run').set(admin.auth).expect(201);
    expect(await t.prisma.notification.count({ where: { data: { path: ['challengeId'], equals: challenge.id } } })).toBe(2);
  });

  it('gives organisers counts-only insights', async () => {
    await t.api().get(`/api/v1/organisations/${clubId}/insights`).set(fanA.auth).expect(403);
    const insights = (await t.api().get(`/api/v1/organisations/${clubId}/insights`).set(creator.auth).expect(200)).body;
    expect(insights).toMatchObject({ members: 4, newThisWeek: 4, leaderboardOptIns: 3 });
    expect(insights.growth).toHaveLength(8);
    expect(insights.growth[7]).toMatchObject({ joined: 4, members: 4 });
    expect(insights.challenges.length).toBeGreaterThan(0);
    expect(insights.bestChallenge).not.toBeNull();
    expect(JSON.stringify(insights)).not.toContain(fanA.id);
  });
});
