import { RemindersService } from '../src/modules/reminders/reminders.service.js';
import { createAthlete, createTestApp, log, run, type TestApp } from './helpers.js';

/** An instant at which the athlete's local clock reads hh:05 on their current day. */
async function localTime(t: TestApp, userId: string, hour: number): Promise<Date> {
  const { utcOffsetMinutes } = await t.prisma.profile.findUniqueOrThrow({ where: { userId } });
  const localDate = new Date(Date.now() + utcOffsetMinutes * 60_000).toISOString().slice(0, 10);
  return new Date(Date.parse(`${localDate}T00:00:00Z`) + (hour * 60 + 5 - utcOffsetMinutes) * 60_000);
}

describe('daily reminders', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  const reminders = (userId: string) => t.prisma.notification.findMany({ where: { userId, category: 'reminder' } });

  it('sends one evening reminder for unclaimed XP, once per day, and only to reachable athletes', async () => {
    const ana = await createAthlete(t, 'Reminded', { disciplines: [{ key: 'running', isPrimary: true }] });
    const silent = await createAthlete(t, 'NoDevice', { disciplines: [{ key: 'running', isPrimary: true }] });
    for (const a of [ana, silent]) await log(t, a, run(0, 6, 36));
    await t.prisma.pushToken.create({ data: { userId: ana.id, token: `ExponentPushToken[reminder-${ana.id}]`, platform: 'ios' } });

    const service = t.app.get(RemindersService);
    const evening = await localTime(t, ana.id, 19);
    await service.runOnce(evening);
    await service.runOnce(new Date(evening.getTime() + 15 * 60_000));

    const sent = await reminders(ana.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.data).toMatchObject({ screen: 'quests' });
    expect(['claim_waiting', 'almost_there', 'claim_expiring']).toContain((sent[0]!.data as { reminder: string }).reminder);
    expect(await reminders(silent.id)).toHaveLength(0);

    // A milestone finished long ago and never claimed is not reminded about any more.
    const stale = await createAthlete(t, 'StaleMilestone', { disciplines: [{ key: 'running', isPrimary: true }] });
    await log(t, stale, run(0, 6, 36));
    await t.prisma.pushToken.create({ data: { userId: stale.id, token: `ExponentPushToken[reminder-${stale.id}]`, platform: 'ios' } });
    // Only the milestone is left to claim, whichever dailies today's draw holds.
    await t.prisma.userQuest.updateMany({ where: { userId: stale.id, status: 'completed', windowEnd: { lt: '9999-12-31' } }, data: { status: 'claimed', claimedAt: new Date() } });
    await t.prisma.userQuest.updateMany({ where: { userId: stale.id, status: 'completed' }, data: { completedAt: new Date(Date.now() - 30 * 86_400_000) } });
    const staleEvening = await localTime(t, stale.id, 19);
    await service.runOnce(staleEvening);
    expect((await reminders(stale.id)).filter((r) => (r.data as { reminder?: string }).reminder === 'claim_waiting')).toHaveLength(0);

    // Nothing at lunchtime.
    const other = await createAthlete(t, 'Lunch', { disciplines: [{ key: 'running', isPrimary: true }] });
    await log(t, other, run(0, 6, 36));
    await t.prisma.pushToken.create({ data: { userId: other.id, token: `ExponentPushToken[reminder-${other.id}]`, platform: 'ios' } });
    await service.runOnce(await localTime(t, other.id, 13));
    expect(await reminders(other.id)).toHaveLength(0);
  });

  it('nudges an athlete who has not opened the app or logged anything today to log something', async () => {
    const quiet = await createAthlete(t, 'Quiet', { disciplines: [{ key: 'running', isPrimary: true }] });
    const opened = await createAthlete(t, 'Opened', { disciplines: [{ key: 'running', isPrimary: true }] });
    const gone = await createAthlete(t, 'LongGone', { disciplines: [{ key: 'running', isPrimary: true }] });
    for (const a of [quiet, opened, gone]) await t.prisma.pushToken.create({ data: { userId: a.id, token: `ExponentPushToken[nudge-${a.id}]`, platform: 'ios' } });
    const evening = await localTime(t, quiet.id, 19);
    await t.prisma.profile.update({ where: { userId: quiet.id }, data: { lastSeenAt: new Date(evening.getTime() - 2 * 86_400_000) } });
    await t.prisma.profile.update({ where: { userId: opened.id }, data: { lastSeenAt: await localTime(t, opened.id, 9) } });
    await t.prisma.profile.update({ where: { userId: gone.id }, data: { lastSeenAt: new Date(evening.getTime() - 30 * 86_400_000) } });

    const service = t.app.get(RemindersService);
    for (const a of [quiet, opened, gone]) await service.runOnce(await localTime(t, a.id, 19));

    const sent = await reminders(quiet.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.data).toMatchObject({ screen: 'log', reminder: 'log_nudge' });
    expect(await reminders(opened.id)).toHaveLength(0);
    expect(await reminders(gone.id)).toHaveLength(0);
  });

  it('skips athletes on a pause and those who turned reminders off', async () => {
    const paused = await createAthlete(t, 'Resting', { disciplines: [{ key: 'running', isPrimary: true }] });
    const optedOut = await createAthlete(t, 'OptedOut', { disciplines: [{ key: 'running', isPrimary: true }] });
    for (const a of [paused, optedOut]) {
      await log(t, a, run(0, 6, 36));
      await t.prisma.pushToken.create({ data: { userId: a.id, token: `ExponentPushToken[reminder-${a.id}]`, platform: 'ios' } });
    }
    await t.prisma.user.update({ where: { id: paused.id }, data: { pausedAt: new Date(Date.now() - 86_400_000), pauseReason: 'injury' } });
    await t.api().put('/api/v1/notifications/preferences').set(optedOut.auth).send({ preferences: [{ category: 'reminder', inApp: false, push: false }] }).expect(200);

    const service = t.app.get(RemindersService);
    await service.runOnce(await localTime(t, paused.id, 19));
    await service.runOnce(await localTime(t, optedOut.id, 19));
    expect(await reminders(paused.id)).toHaveLength(0);
    expect(await reminders(optedOut.id)).toHaveLength(0);
  });

  it('suggests a due retest once a week, and never to athletes who turned reminders off', async () => {
    const [due, optedOut] = [await createAthlete(t, 'Retest'), await createAthlete(t, 'NoRetest')];
    for (const a of [due, optedOut]) {
      await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'max_pushups', rawValue: 30 }).expect(201);
      // The result is 30 days old, and so is its XP; nothing else is waiting this evening.
      const old = new Date(Date.now() - 30 * 86_400_000);
      await t.prisma.assessment.updateMany({ where: { userId: a.id }, data: { localDate: old.toISOString().slice(0, 10), measuredAt: old } });
      await t.prisma.xpEntry.updateMany({ where: { userId: a.id, sourceType: 'assessment' }, data: { createdAt: old } });
      await t.prisma.userQuest.updateMany({ where: { userId: a.id }, data: { status: 'expired' } });
      await t.prisma.pushToken.create({ data: { userId: a.id, token: `ExponentPushToken[retest-${a.id}]`, platform: 'ios' } });
    }
    await t.api().put('/api/v1/notifications/preferences').set(optedOut.auth).send({ preferences: [{ category: 'reminder', inApp: false, push: false }] }).expect(200);

    const service = t.app.get(RemindersService);
    const evening = await localTime(t, due.id, 19);
    await service.runOnce(evening);
    await service.runOnce(new Date(evening.getTime() + 86_400_000));
    await service.runOnce(await localTime(t, optedOut.id, 19));

    const sent = await reminders(due.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: 'Max push-ups test ready', data: { screen: 'test', typeKey: 'max_pushups', reminder: 'retest_due' } });
    expect(sent[0]!.body).toContain('+40 XP');
    expect(await reminders(optedOut.id)).toHaveLength(0);
  });

  it('lists reminders among the notification preferences, on by default', async () => {
    const a = await createAthlete(t, 'Prefs');
    const { preferences } = (await t.api().get('/api/v1/notifications/preferences').set(a.auth).expect(200)).body;
    expect(preferences).toContainEqual({ category: 'reminder', inApp: true, push: true });
  });

  it('tells an athlete once when their rival takes the lead', async () => {
    const [leader, trailer] = [await createAthlete(t, 'Hare'), await createAthlete(t, 'Tortoise')];
    const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
    const rivalry = await t.prisma.rivalry.create({ data: { challengerId: leader.id, opponentId: trailer.id, metric: 'xp', durationDays: 7, status: 'active', startsOn: day(-2), endsOn: day(4) } });
    await log(t, leader, run(0, 6, 36));

    const service = t.app.get(RemindersService);
    const noon = await localTime(t, trailer.id, 12);
    await service.runOnce(noon);
    await service.runOnce(new Date(noon.getTime() + 15 * 60_000));

    const told = await t.prisma.notification.findMany({ where: { userId: trailer.id, category: 'rivalry' } });
    expect(told).toHaveLength(1);
    expect(told[0]!.title).toMatch(/^Hare .*pulled ahead$/);
    expect(told[0]!.data).toMatchObject({ screen: 'rivalry', rivalryId: rivalry.id });
    expect(await t.prisma.notification.count({ where: { userId: leader.id, category: 'rivalry' } })).toBe(0);
    expect((await t.prisma.rivalry.findUniqueOrThrow({ where: { id: rivalry.id } })).leaderId).toBe(leader.id);
  });

  it('claims every finished quest at once', async () => {
    const a = await createAthlete(t, 'ClaimAll', { disciplines: [{ key: 'running', isPrimary: true }] });
    await log(t, a, run(0, 6, 36));
    const board = (await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body;
    const ready = [...board.daily, ...board.weekly, ...board.monthly, ...board.milestones, ...board.events].filter((q: { status: string }) => q.status === 'completed');
    expect(ready.length).toBeGreaterThan(0);
    const xp = ready.reduce((sum: number, q: { reward: { xp: number } }) => sum + q.reward.xp, 0);

    const res = (await t.api().post('/api/v1/quests/claim-all').set(a.auth).expect(201)).body;
    expect(res.claimed).toEqual({ count: ready.length, xp });
    await t.api().post('/api/v1/quests/claim-all').set(a.auth).expect(409);
  });
});
