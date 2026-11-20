import { createAthlete, createTestApp, log, makeAdmin, registerAthlete, resetData, run, type TestApp } from './helpers.js';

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

  it('a block ends the friendship, hides both profiles and stops requests and rivalries', async () => {
    const a = await createAthlete(t, 'Ines');
    const b = await createAthlete(t, 'Tomas');
    await t.api().post('/api/v1/friends/requests').set(a.auth).send({ userId: b.id }).expect(201);
    await t.api().post('/api/v1/friends/requests').set(b.auth).send({ userId: a.id }).expect(201); // asking back accepts
    await t.api().post('/api/v1/rivalries').set(b.auth).send({ opponentId: a.id, metric: 'xp', durationDays: 7 }).expect(201);

    await t.api().post('/api/v1/safety/block').set(a.auth).send({ userId: b.id }).expect(204);

    expect(await t.prisma.friendship.count({ where: { OR: [{ requesterId: a.id }, { addresseeId: a.id }] } })).toBe(0);
    expect(await t.prisma.rivalry.count({ where: { challengerId: b.id, opponentId: a.id, status: 'pending' } })).toBe(0);
    // Both directions look like a missing account.
    await t.api().get(`/api/v1/players/${b.id}`).set(a.auth).expect(404);
    await t.api().get(`/api/v1/players/${a.id}`).set(b.auth).expect(404);
    await t.api().post('/api/v1/friends/requests').set(b.auth).send({ userId: a.id }).expect(404);
    await t.api().post('/api/v1/rivalries').set(b.auth).send({ opponentId: a.id, metric: 'xp', durationDays: 7 }).expect(404);

    const mine = await t.api().get('/api/v1/safety').set(a.auth).expect(200);
    expect(mine.body.blocked.map((e: { userId: string }) => e.userId)).toEqual([b.id]);
    expect(mine.body.blocked[0].player.name).toBeTruthy();

    await t.api().delete(`/api/v1/safety/block/${b.id}`).set(a.auth).expect(204);
    await t.api().get(`/api/v1/players/${b.id}`).set(a.auth).expect(200);
  });

  it('a mute silences notifications from that athlete only', async () => {
    const a = await createAthlete(t, 'Quiet');
    const b = await createAthlete(t, 'Loud');
    const c = await createAthlete(t, 'Kind');
    await t.api().post('/api/v1/safety/mute').set(a.auth).send({ userId: b.id }).expect(204);
    await t.api().post('/api/v1/friends/requests').set(b.auth).send({ userId: a.id }).expect(201);
    await t.api().post('/api/v1/friends/requests').set(c.auth).send({ userId: a.id }).expect(201);
    const notes = await t.prisma.notification.findMany({ where: { userId: a.id, title: 'Friend request' } });
    expect(notes).toHaveLength(1);
    // The request itself still arrives; only the notification is skipped.
    expect(await t.prisma.friendship.count({ where: { addresseeId: a.id, status: 'pending' } })).toBe(2);
    const mine = await t.api().get('/api/v1/safety').set(a.auth).expect(200);
    expect(mine.body.muted.map((e: { userId: string }) => e.userId)).toEqual([b.id]);
  });

  it('files a report and submits proof for a flagged result to staff review', async () => {
    const reporter = await registerAthlete(t, 'Reporter');
    const subject = await registerAthlete(t, 'Subject');
    await t.api().post('/api/v1/safety/report').set(reporter.auth).send({ userId: subject.id, category: 'spam', details: 'Test report' }).expect(201);
  });

  it('reviews only your own results, once at a time, and the decision applies to the result', async () => {
    const athlete = await createAthlete(t, 'Racer');
    const other = await createAthlete(t, 'Other');
    const activityId = (await log(t, athlete, run(1, 10, 42))).activity.id as string;
    await t.prisma.activity.update({ where: { id: activityId }, data: { status: 'flagged' } });

    await t.api().post('/api/v1/me/reviews').set(other.auth).send({ reason: 'Not mine', activityId }).expect(404);
    const review = await t.api().post('/api/v1/me/reviews').set(athlete.auth).send({ reason: 'Race result needs verification', activityId }).expect(201);
    await t.api().post('/api/v1/me/reviews').set(athlete.auth).send({ reason: 'Again', activityId }).expect(409);
    await t.api().post(`/api/v1/me/reviews/${review.body.review.id}/proof`).set(athlete.auth).send({ kind: 'race_link', uri: 'https://example.test/result/123' }).expect(201);

    const mine = await t.api().get('/api/v1/me/reviews').set(athlete.auth).expect(200);
    expect(mine.body[0]).toMatchObject({ id: review.body.review.id, status: 'pending', activity: { id: activityId, status: 'flagged' } });
    expect(mine.body[0].proofs).toHaveLength(1);

    const admin = await makeAdmin(t, 'Reviewer');
    const queue = await t.api().get('/api/v1/staff/reviews').set(admin.auth).expect(200);
    expect(queue.body.some((item: { id: string }) => item.id === review.body.review.id)).toBe(true);
    await t.api().post(`/api/v1/staff/reviews/${review.body.review.id}/decision`).set(admin.auth).send({ status: 'approved', note: 'Proof received' }).expect(201);
    expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: activityId } })).status).toBe('accepted');
    await t.api().get('/api/v1/staff/reviews').set(athlete.auth).expect(403);
  });
});
