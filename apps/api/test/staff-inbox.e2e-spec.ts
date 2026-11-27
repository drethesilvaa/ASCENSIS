import { fakeJpeg } from './fixtures/jpeg.js';
import { StaffService } from '../src/modules/staff/staff.service.js';
import { createAthlete, createTestApp, grantPlan, log, makeAdmin, run, type Athlete, type TestApp } from './helpers.js';

describe('staff inbox', () => {
  let t: TestApp;
  let admin: Athlete;
  let second: Athlete;
  beforeAll(async () => {
    t = await createTestApp();
    admin = await makeAdmin(t, 'Inbox');
    second = await makeAdmin(t, 'Backup');
  });
  afterAll(() => t.close());

  const staffNotes = (userId: string, staffItem: string) =>
    t.prisma.notification.findMany({ where: { userId, category: 'staff', data: { path: ['staffItem'], equals: staffItem } }, orderBy: { createdAt: 'asc' } });

  /** An accepted coach relationship, made through the athlete's own answer. */
  async function acceptedCoach(name: string) {
    const coach = await grantPlan(t, await createAthlete(t, `${name}Coach`), ['coach']);
    const athlete = await createAthlete(t, `${name}Athlete`);
    const invite = await t.api().post('/api/v1/coach/attestations/invite').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(201);
    const id = invite.body.attestation.id as string;
    await t.api().post(`/api/v1/coach/attestations/${id}/respond`).set(athlete.auth).send({ decision: 'accept' }).expect(201);
    return { coach, athlete, id };
  }

  it('tells every admin, and only admins, when an athlete accepts a coach', async () => {
    const { coach, athlete, id } = await acceptedCoach('Told');
    expect(await staffNotes(admin.id, `coach:${id}`)).toHaveLength(1);
    expect(await staffNotes(second.id, `coach:${id}`)).toHaveLength(1);
    expect(await t.prisma.notification.count({ where: { userId: { in: [coach.id, athlete.id] }, category: 'staff' } })).toBe(0);
    const [note] = await staffNotes(admin.id, `coach:${id}`);
    expect(note!.data).toMatchObject({ screen: 'staff-reviews' });
  });

  it('rejects a coach check: both people are told and every admin notification is cleared', async () => {
    const { coach, athlete, id } = await acceptedCoach('Fake');
    await t.api().post(`/api/v1/coach/attestations/${id}/reject`).set(coach.auth).send({}).expect(403);
    const res = await t.api().post(`/api/v1/coach/attestations/${id}/reject`).set(admin.auth).send({ note: 'No club listing found.' }).expect(201);
    expect(res.body).toMatchObject({ status: 'rejected', decisionNote: 'No club listing found.' });
    expect((await staffNotes(second.id, `coach:${id}`)).every((n) => n.readAt)).toBe(true);
    expect(await t.prisma.notification.count({ where: { userId: coach.id, title: 'Coach not verified' } })).toBe(1);
    expect(await t.prisma.notification.count({ where: { userId: athlete.id, title: 'Coach not verified' } })).toBe(1);
    // Decided once only, and the coach may invite again.
    await t.api().post(`/api/v1/coach/attestations/${id}/reject`).set(admin.auth).send({}).expect(404);
    await t.api().post('/api/v1/coach/attestations/invite').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(201);
  });

  it('verifying a coach tells both people', async () => {
    const { coach, athlete, id } = await acceptedCoach('Real');
    await t.api().post(`/api/v1/coach/attestations/${id}/attest`).set(admin.auth).expect(201);
    expect(await t.prisma.notification.count({ where: { userId: { in: [coach.id, athlete.id] }, title: 'Coach verified' } })).toBe(2);
    expect((await staffNotes(admin.id, `coach:${id}`)).every((n) => n.readAt)).toBe(true);
  });

  it('a snoozed item leaves its queue and the counts, then comes back with a notification', async () => {
    const { id } = await acceptedCoach('Later');
    const before = (await t.api().get('/api/v1/staff/counts').set(admin.auth).expect(200)).body;
    await t.api().post('/api/v1/staff/snooze').set(admin.auth).send({ kind: 'coach', itemId: id, days: 3 }).expect(201);
    const after = (await t.api().get('/api/v1/staff/counts').set(admin.auth).expect(200)).body;
    expect(after.coach).toBe(before.coach - 1);
    expect(after.snoozed).toBe(before.snoozed + 1);
    const queue = (await t.api().get('/api/v1/coach/attestations/review').set(admin.auth).expect(200)).body as { id: string }[];
    expect(queue.some((r) => r.id === id)).toBe(false);
    const snoozed = (await t.api().get('/api/v1/staff/snoozed').set(admin.auth).expect(200)).body as { itemId: string; open: boolean }[];
    expect(snoozed.find((s) => s.itemId === id)).toMatchObject({ open: true });
    expect((await staffNotes(admin.id, `coach:${id}`)).every((n) => n.readAt)).toBe(true);

    // Time is up: the scheduler brings it back.
    await t.prisma.staffSnooze.update({ where: { kind_itemId: { kind: 'coach', itemId: id } }, data: { until: new Date(Date.now() - 1000) } });
    const tick = await t.app.get(StaffService).runOnce(new Date());
    expect(tick.staffWoken).toBeGreaterThanOrEqual(1);
    const notes = await staffNotes(admin.id, `coach:${id}`);
    expect(notes.at(-1)).toMatchObject({ title: 'Snoozed item is back', readAt: null });
    expect(await t.prisma.staffSnooze.count({ where: { itemId: id } })).toBe(0);
    const back = (await t.api().get('/api/v1/coach/attestations/review').set(admin.auth).expect(200)).body as { id: string }[];
    expect(back.some((r) => r.id === id)).toBe(true);
  });

  it('bringing an item back early and snoozing a decided item', async () => {
    const { id } = await acceptedCoach('Early');
    await t.api().post('/api/v1/staff/snooze').set(admin.auth).send({ kind: 'coach', itemId: id, days: 7 }).expect(201);
    await t.api().delete(`/api/v1/staff/snooze/coach/${id}`).set(admin.auth).expect(204);
    expect(await t.prisma.staffSnooze.count({ where: { itemId: id } })).toBe(0);
    await t.api().post(`/api/v1/coach/attestations/${id}/attest`).set(admin.auth).expect(201);
    await t.api().post('/api/v1/staff/snooze').set(admin.auth).send({ kind: 'coach', itemId: id, days: 1 }).expect(409);
    await t.api().post('/api/v1/staff/snooze').set(admin.auth).send({ kind: 'coach', itemId: id, days: 2 }).expect(400);
  });

  it('a photo report names the photo; staff can open it and take it down', async () => {
    const owner = await createAthlete(t, 'PhotoOwner');
    const reporter = await createAthlete(t, 'PhotoReporter');
    const other = await createAthlete(t, 'PhotoBystander');
    const activityId = (await t.api().post('/api/v1/activities').set(owner.auth).send({ startedAt: new Date(Date.now() - 3600_000).toISOString(), typeKey: 'recovery', durationSec: 900, metrics: {} }).expect(201)).body.activity.id as string;
    const photoId = (await t.api().post(`/api/v1/activities/${activityId}/photos`).set(owner.auth).send({ mimeType: 'image/jpeg', data: fakeJpeg({}).toString('base64') }).expect(201)).body.photo.photoId as string;

    // The photo must belong to the person reported.
    await t.api().post('/api/v1/safety/report').set(reporter.auth).send({ userId: other.id, category: 'unsafe', photoId }).expect(404);
    const a = (await t.api().post('/api/v1/safety/report').set(reporter.auth).send({ userId: owner.id, category: 'unsafe', photoId }).expect(201)).body;
    const b = (await t.api().post('/api/v1/safety/report').set(other.auth).send({ userId: owner.id, category: 'spam', photoId }).expect(201)).body;
    const [note] = await staffNotes(admin.id, `report:${a.id}`);
    expect(note!.title).toBe('Photo reported');

    const list = (await t.api().get('/api/v1/staff/reports').set(admin.auth).expect(200)).body as { id: string; photoId: string | null; activityId: string | null; photoExists: boolean }[];
    expect(list.find((r) => r.id === a.id)).toMatchObject({ photoId, activityId, photoExists: true });
    // Staff can open it although they are not friends with the owner.
    await t.api().get(`/api/v1/activities/photos/${photoId}?as=url`).set(admin.auth).expect(200);
    await t.api().get(`/api/v1/activities/photos/${photoId}?as=url`).set(reporter.auth).expect(404);

    await t.api().post(`/api/v1/staff/reports/${a.id}/remove-photo`).set(reporter.auth).send({}).expect(403);
    await t.api().post(`/api/v1/staff/reports/${a.id}/remove-photo`).set(admin.auth).send({}).expect(201);
    expect(await t.prisma.activityPhoto.count({ where: { id: photoId } })).toBe(0);
    // Both reports on that photo are closed, both reporters thanked, the owner told.
    for (const id of [a.id, b.id]) expect(await t.prisma.report.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'resolved', resolvedById: admin.id });
    expect(await t.prisma.notification.count({ where: { userId: { in: [reporter.id, other.id] }, title: 'Report reviewed' } })).toBe(2);
    expect(await t.prisma.notification.count({ where: { userId: owner.id, title: 'Photo removed' } })).toBe(1);
    const after = (await t.api().get('/api/v1/staff/reports?status=all').set(admin.auth).expect(200)).body as { id: string; photoExists: boolean }[];
    expect(after.find((r) => r.id === a.id)?.photoExists).toBe(false);
  });

  it('a user report reaches staff, who resolve or dismiss it; the reporter is thanked', async () => {
    const reporter = await createAthlete(t, 'Reporter');
    const reported = await createAthlete(t, 'Reported');
    const filed = (await t.api().post('/api/v1/safety/report').set(reporter.auth).send({ userId: reported.id, category: 'spam', details: 'Sends links.' }).expect(201)).body;
    expect(await staffNotes(admin.id, `report:${filed.id}`)).toHaveLength(1);
    const list = (await t.api().get('/api/v1/staff/reports').set(admin.auth).expect(200)).body as { id: string; reportsAgainst: number; details: string }[];
    expect(list.find((r) => r.id === filed.id)).toMatchObject({ reportsAgainst: 1, details: 'Sends links.' });

    await t.api().post(`/api/v1/staff/reports/${filed.id}/decision`).set(admin.auth).send({ status: 'dismissed', note: 'Not spam.' }).expect(201);
    await t.api().post(`/api/v1/staff/reports/${filed.id}/decision`).set(admin.auth).send({ status: 'resolved' }).expect(409);
    const row = await t.prisma.report.findUniqueOrThrow({ where: { id: filed.id } });
    expect(row).toMatchObject({ status: 'dismissed', resolvedById: admin.id, resolutionNote: 'Not spam.' });
    expect((await staffNotes(second.id, `report:${filed.id}`)).every((n) => n.readAt)).toBe(true);
    expect(await t.prisma.notification.count({ where: { userId: reporter.id, title: 'Report reviewed' } })).toBe(1);
    const open = (await t.api().get('/api/v1/staff/reports').set(admin.auth).expect(200)).body as { id: string }[];
    expect(open.some((r) => r.id === filed.id)).toBe(false);
  });

  it('a review request and its proof reach staff; the athlete hears the decision', async () => {
    const athlete = await createAthlete(t, 'Reviewed');
    const activity = await log(t, athlete, run(1, 5, 25));
    const activityId = (activity.activity?.id ?? activity.id) as string;
    const review = (await t.api().post('/api/v1/me/reviews').set(athlete.auth).send({ activityId, reason: 'My watch was right.' }).expect(201)).body.review;
    await t.api().post(`/api/v1/me/reviews/${review.id}/proof`).set(athlete.auth).send({ kind: 'race_link', uri: 'https://example.com/result' }).expect(201);
    expect(await staffNotes(admin.id, `review:${review.id}`)).toHaveLength(2);
    await t.api().post(`/api/v1/staff/reviews/${review.id}/decision`).set(admin.auth).send({ status: 'approved' }).expect(201);
    expect((await staffNotes(admin.id, `review:${review.id}`)).every((n) => n.readAt)).toBe(true);
    expect(await t.prisma.notification.count({ where: { userId: athlete.id, title: 'Review approved' } })).toBe(1);
  });

  it('a coach-recorded result reaches staff; verifying it tells the athlete', async () => {
    const { coach, athlete, id } = await acceptedCoach('Result');
    await t.api().post(`/api/v1/coach/attestations/${id}/attest`).set(admin.auth).expect(201);
    const res = await t.api().post('/api/v1/coach/competition-results').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running', key: 'race_10k', label: '10K race', achievedAt: new Date().toISOString(), eventName: 'City 10K' }).expect(201);
    const milestoneId = res.body.milestone.id as string;
    expect(await staffNotes(admin.id, `milestone:${milestoneId}`)).toHaveLength(1);
    await t.api().post(`/api/v1/admin/milestones/${milestoneId}/verify`).set(admin.auth).expect(201);
    expect((await staffNotes(admin.id, `milestone:${milestoneId}`)).every((n) => n.readAt)).toBe(true);
    expect(await t.prisma.notification.count({ where: { userId: athlete.id, title: 'Milestone verified' } })).toBe(1);
  });

  it('new flagged results are announced once, as a count', async () => {
    const staff = t.app.get(StaffService);
    await staff.runOnce(new Date());
    const athlete = await createAthlete(t, 'Flagged');
    for (const days of [1, 2]) {
      const body = await log(t, athlete, run(days, 5, 25));
      await t.prisma.activity.update({ where: { id: (body.activity?.id ?? body.id) as string }, data: { status: 'flagged' } });
    }
    const tick = await staff.runOnce(new Date());
    expect(tick.staffFlagged).toBe(2);
    expect((await staffNotes(admin.id, 'flagged:summary')).at(-1)).toMatchObject({ body: '2 new results were flagged by validation.' });
    expect((await staff.runOnce(new Date())).staffFlagged).toBe(0);
  });

  it('staff routes are closed to athletes, and only admins see the staff preference', async () => {
    const athlete = await createAthlete(t, 'Curious');
    for (const path of ['/staff/counts', '/staff/snoozed', '/staff/reports']) await t.api().get(`/api/v1${path}`).set(athlete.auth).expect(403);
    await t.api().post('/api/v1/staff/snooze').set(athlete.auth).send({ kind: 'coach', itemId: athlete.id, days: 1 }).expect(403);
    await t.api().post(`/api/v1/staff/reports/${athlete.id}/decision`).set(athlete.auth).send({ status: 'dismissed' }).expect(403);
    const mine = (await t.api().get('/api/v1/notifications/preferences').set(athlete.auth).expect(200)).body.preferences as { category: string }[];
    expect(mine.some((p) => p.category === 'staff')).toBe(false);
    const theirs = (await t.api().get('/api/v1/notifications/preferences').set(admin.auth).expect(200)).body.preferences as { category: string }[];
    expect(theirs.some((p) => p.category === 'staff')).toBe(true);
  });
});
