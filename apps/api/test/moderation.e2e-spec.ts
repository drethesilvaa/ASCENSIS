import { createAthlete, createTestApp, makeAdmin, registerAthlete, resetData, type TestApp } from './helpers.js';

describe('trust and moderation', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); await resetData(t.prisma); });
  afterAll(() => t.close());

  it('blocks and mutes another athlete, and excludes blocked players from search', async () => {
    const a = await createAthlete(t, 'Blocker');
    const b = await createAthlete(t, 'Blocked');
    await t.api().post('/api/v1/safety/block').set(a.auth).send({ userId: b.id }).expect(204);
    await t.api().get('/api/v1/players/search').set(a.auth).query({ q: 'Blocked' }).expect(200).expect((res) => expect(res.body.players).toHaveLength(0));
    await t.api().delete(`/api/v1/safety/block/${b.id}`).set(a.auth).expect(204);
    await t.api().post('/api/v1/safety/mute').set(a.auth).send({ userId: b.id }).expect(204);
    await t.api().delete(`/api/v1/safety/mute/${b.id}`).set(a.auth).expect(204);
  });

  it('files a report and submits proof for a flagged result to staff review', async () => {
    const reporter = await registerAthlete(t, 'Reporter');
    const subject = await registerAthlete(t, 'Subject');
    await t.api().post('/api/v1/safety/report').set(reporter.auth).send({ userId: subject.id, category: 'spam', details: 'Test report' }).expect(201);
    const review = await t.api().post('/api/v1/me/reviews').set(reporter.auth).send({ reason: 'Race result needs verification', activityId: subject.id }).expect(201);
    await t.api().post(`/api/v1/me/reviews/${review.body.review.id}/proof`).set(reporter.auth).send({ kind: 'race_link', uri: 'https://example.test/result/123' }).expect(201);
    const admin = await makeAdmin(t, 'Reviewer');
    const queue = await t.api().get('/api/v1/staff/reviews').set(admin.auth).expect(200);
    expect(queue.body.some((item: { id: string }) => item.id === review.body.review.id)).toBe(true);
    await t.api().post(`/api/v1/staff/reviews/${review.body.review.id}/decision`).set(admin.auth).send({ status: 'approved', note: 'Proof received' }).expect(201);
    await t.api().get('/api/v1/staff/reviews').set(reporter.auth).expect(403);
  });
});
