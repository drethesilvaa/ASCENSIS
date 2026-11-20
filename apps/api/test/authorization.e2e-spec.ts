import { ago, createAthlete, createTestApp, log, makeAdmin, resetData, run, type Athlete, type TestApp } from './helpers.js';

/**
 * Every private resource is scoped to its owner. Another signed-in athlete
 * must never be able to read, change or delete it — and should not even be
 * able to tell that it exists (404, not 403).
 */
describe('authorization', () => {
  let t: TestApp;
  let alice: Athlete;
  let mallory: Athlete;
  let activityId: string;
  let assessmentId: string;
  let milestoneId: string;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    alice = await createAthlete(t, 'Alice');
    mallory = await createAthlete(t, 'Mallory');
    activityId = (await log(t, alice, run(0, 5, 27))).activity.id;
    assessmentId = (await t.api().post('/api/v1/assessments').set(alice.auth).send({ typeKey: 'vertical_jump', rawValue: 50 }).expect(201)).body.assessment.id;
    milestoneId = (await t.api().post('/api/v1/milestones').set(alice.auth).send({ disciplineKey: 'bjj', kind: 'belt', key: 'blue', achievedAt: ago(30) }).expect(201)).body.milestone.id;
  });
  afterAll(() => t.close());

  it("cannot read, edit or delete another athlete's activity", async () => {
    await t.api().get(`/api/v1/activities/${activityId}`).set(mallory.auth).expect(404);
    await t.api().patch(`/api/v1/activities/${activityId}`).set(mallory.auth).send({ notes: 'mine now' }).expect(404);
    await t.api().delete(`/api/v1/activities/${activityId}`).set(mallory.auth).expect(404);
    const list = (await t.api().get('/api/v1/activities').set(mallory.auth).expect(200)).body;
    expect(list.items).toHaveLength(0);
    // Untouched for its owner.
    const mine = (await t.api().get(`/api/v1/activities/${activityId}`).set(alice.auth).expect(200)).body;
    expect(mine.notes).toBeNull();
    expect(mine.deletedAt).toBeNull();
  });

  it("cannot delete another athlete's results or milestones", async () => {
    await t.api().delete(`/api/v1/assessments/${assessmentId}`).set(mallory.auth).expect(404);
    await t.api().delete(`/api/v1/milestones/${milestoneId}`).set(mallory.auth).expect(404);
    expect((await t.api().get('/api/v1/assessments').set(mallory.auth).expect(200)).body.items).toHaveLength(0);
    expect((await t.api().get('/api/v1/milestones').set(mallory.auth).expect(200)).body.items).toHaveLength(0);
    expect((await t.api().get('/api/v1/assessments').set(alice.auth).expect(200)).body.items.length).toBeGreaterThan(0);
  });

  it("cannot claim another athlete's quest", async () => {
    const quests = (await t.api().get('/api/v1/quests').set(alice.auth).expect(200)).body;
    const completed = quests.milestones.find((q: { status: string }) => q.status === 'completed');
    expect(completed).toBeDefined();
    const before = (await t.api().get('/api/v1/progression').set(mallory.auth).expect(200)).body.character.totalXp;
    await t.api().post(`/api/v1/quests/${completed.id}/claim`).set(mallory.auth).expect(409);
    expect((await t.api().get('/api/v1/progression').set(mallory.auth).expect(200)).body.character.totalXp).toBe(before);
    expect((await t.prisma.userQuest.findUniqueOrThrow({ where: { id: completed.id } })).status).toBe('completed');
  });

  it('only ever returns the caller\'s own progression, export and notifications', async () => {
    const a = (await t.api().get('/api/v1/progression').set(alice.auth).expect(200)).body;
    const m = (await t.api().get('/api/v1/progression').set(mallory.auth).expect(200)).body;
    expect(a.character.userId).toBe(alice.id);
    expect(m.character.userId).toBe(mallory.id);
    expect(m.character.totalXp).toBe(0);

    const exported = (await t.api().get('/api/v1/me/export').set(mallory.auth).expect(200)).body;
    expect(exported.account.id).toBe(mallory.id);
    expect(exported.activities).toHaveLength(0);
    expect(JSON.stringify(exported)).not.toContain(alice.id);
    expect(JSON.stringify(exported)).not.toMatch(/passwordHash/);

    const note = await t.prisma.notification.create({ data: { userId: alice.id, category: 'quest', title: 'Private', body: 'For Alice only' } });
    expect((await t.api().get('/api/v1/notifications').set(mallory.auth).expect(200)).body.items).toHaveLength(0);
    await t.api().post(`/api/v1/notifications/${note.id}/read`).set(mallory.auth).expect(204);
    expect((await t.prisma.notification.findUniqueOrThrow({ where: { id: note.id } })).readAt).toBeNull();
  });

  it("another athlete's public card exposes game identity only", async () => {
    const card = (await t.api().get(`/api/v1/players/${alice.id}`).set(mallory.auth).expect(200)).body;
    expect(card.player).toMatchObject({ userId: alice.id, raceName: 'Human' });
    const text = JSON.stringify(card);
    for (const secret of ['bodyweightKg', 'birthYear', 'email', 'heightCm', 'snapshot', 'sex']) expect(text).not.toContain(secret);
    // Provisional ratings are not shown to others.
    expect(card.player.overallPower).toBeNull();
  });

  it('a trophy room is open to its owner and closed to strangers', async () => {
    const own = (await t.api().get(`/api/v1/players/${alice.id}/trophies`).set(alice.auth).expect(200)).body;
    expect(own.visible).toBe(true);
    expect(own.achievements.length).toBeGreaterThan(0);
    // Everyone holds the first athlete profile badge from the start.
    expect(own.badges.profiles.map((b: { key: string }) => b.key)).toContain(own.badges.currentProfile);
    await t.api().get(`/api/v1/players/${alice.id}/trophies`).set(mallory.auth).expect(404);
  });

  it('staff routes are closed to athletes and open to staff', async () => {
    await t.api().get('/api/v1/admin/quests').set(mallory.auth).expect(403);
    await t.api().put('/api/v1/admin/quests/free_xp').set(mallory.auth).send({}).expect(403);
    await t.api().post(`/api/v1/admin/assessments/${assessmentId}/verify`).set(mallory.auth).expect(403);
    await t.api().post('/api/v1/admin/challenges').set(mallory.auth).send({}).expect(403);
    await t.api().get('/api/v1/admin/quests').expect(401);

    const admin = await makeAdmin(t);
    const quests = (await t.api().get('/api/v1/admin/quests').set(admin.auth).expect(200)).body.quests;
    expect(quests.length).toBeGreaterThan(20);
  });

  it('staff lists of content and results are closed to athletes', async () => {
    for (const path of ['/admin/lore', '/admin/heroes', '/admin/universes', '/admin/verification']) {
      await t.api().get(`/api/v1${path}`).set(mallory.auth).expect(403);
    }
    const admin = await makeAdmin(t, 'Lister');
    expect((await t.api().get('/api/v1/admin/universes').set(admin.auth).expect(200)).body.universes.length).toBeGreaterThan(0);
    const queue = (await t.api().get('/api/v1/admin/verification').set(admin.auth).expect(200)).body;
    expect(queue).toHaveProperty('flaggedAssessments');
    const one = (await t.api().get('/api/v1/admin/verification').query({ email: alice.email }).set(admin.auth).expect(200)).body;
    expect(one.unverifiedAssessments.every((a: { user: { id: string } }) => a.user.id === alice.id)).toBe(true);
    await t.api().get('/api/v1/admin/verification').query({ email: 'nobody@example.com' }).set(admin.auth).expect(404);
  });

  it('staff content is held to the same safety guardrails', async () => {
    const admin = await makeAdmin(t, 'Editor');
    const unsafe = { category: 'weekly', title: 'Never rest', description: 'Train every single day.', objective: { kind: 'active_days', target: 7 }, reward: { xp: 150 } };
    const res = (await t.api().put('/api/v1/admin/quests/never_rest').set(admin.auth).send(unsafe).expect(400)).body;
    expect(res.code).toBe('unsafe_quest');
    expect(res.issues.map((i: { code: string }) => i.code)).toContain('no_rest_days');
    expect(await t.prisma.questDefinition.findUnique({ where: { key: 'never_rest' } })).toBeNull();

    const safe = { ...unsafe, title: 'Five days', description: 'Train on five days this week.', objective: { kind: 'active_days', target: 5 } };
    await t.api().put('/api/v1/admin/quests/five_days').set(admin.auth).send(safe).expect(200);
    await t.api().put('/api/v1/admin/lore/codex_test_entry').set(admin.auth).send({ kind: 'codex', title: 'A new page', body: 'Added without a release.', order: 99 }).expect(200);
    const lore = (await t.api().get('/api/v1/lore').set(alice.auth).expect(200)).body.entries;
    expect(lore.some((e: { key: string }) => e.key === 'codex_test_entry')).toBe(true);
    await t.api().delete('/api/v1/admin/quests/five_days').set(admin.auth).expect(204);
    expect((await t.prisma.questDefinition.findUniqueOrThrow({ where: { key: 'five_days' } })).active).toBe(false);
  });

  it('a verified result can only be granted by staff, and then counts in full', async () => {
    const admin = await makeAdmin(t, 'Verifier');
    const self = (await t.api().post('/api/v1/assessments').set(alice.auth).send({ typeKey: 'bjj_grappling', rawValue: 9, source: 'verified_competition' }).expect(400)).body;
    expect(self.issues[0].field).toBe('source'); // an athlete cannot claim verification

    const rated = (await t.api().post('/api/v1/assessments').set(alice.auth).send({ typeKey: 'bjj_grappling', rawValue: 9 }).expect(201)).body;
    expect(rated.score).toBe(65); // capped while self-reported
    await t.api().post(`/api/v1/admin/assessments/${rated.assessment.id}/verify`).set(admin.auth).expect(201);
    const stored = await t.prisma.assessment.findUniqueOrThrow({ where: { id: rated.assessment.id } });
    expect(stored).toMatchObject({ source: 'verified_competition', status: 'verified', score: 85 });
  });
});
