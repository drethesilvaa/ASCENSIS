import { fakeJpeg } from './fixtures/jpeg.js';
import { dailySeed, generateMathSprint } from '@ascensis/engine';
import { createAthlete, localDay, createTestApp, log, resetData, run, type Athlete, type TestApp } from './helpers.js';

describe('friends feed', () => {
  let t: TestApp;
  let me: Athlete;
  let ana: Athlete;
  let bruno: Athlete;
  let stranger: Athlete;

  const befriend = async (a: Athlete, b: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(a.auth).send({ userId: b.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(b.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(b.auth).expect(200);
  };
  const feed = async (query = '') => (await t.api().get(`/api/v1/feed${query}`).set(me.auth).expect(200)).body;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    me = await createAthlete(t, 'Me');
    ana = await createAthlete(t, 'Ana');
    bruno = await createAthlete(t, 'Bruno');
    stranger = await createAthlete(t, 'Mallory');
    await befriend(me, ana);
    await befriend(me, bruno);
    await log(t, ana, { ...run(1, 5, 28, { avgHeartRate: 150 }), notes: 'Secret' });
    await log(t, ana, run(3, 8, 45));
    await log(t, bruno, run(2, 10, 55));
    await log(t, stranger, run(1, 3, 20));
    await log(t, me, run(1, 4, 22));
  });
  afterAll(() => t.close());

  it("shows friends' sessions newest first, without notes or heart rate, and pages through them", async () => {
    const all = await feed();
    expect(all.items.map((i: { player: { userId: string } }) => i.player.userId)).toEqual([ana.id, bruno.id, ana.id]);
    expect(JSON.stringify(all)).not.toContain('Secret');
    expect(all.items[0].activity.stats.avgHeartRate).toBeNull();
    expect(all.items[0].reactions).toEqual({ total: 0, counts: [], mine: null });

    const first = await feed('?limit=2');
    expect(first.items).toHaveLength(2);
    const second = await feed(`?limit=2&cursor=${encodeURIComponent(first.nextCursor)}`);
    expect(second.items.map((i: { id: string }) => i.id)).toEqual([all.items[2].id]);
    expect(second.nextCursor).toBeNull();
  });

  it('leaves out friends who keep activities private and friends you muted', async () => {
    await t.api().patch('/api/v1/me/profile').set(bruno.auth).send({ publicRecentActivities: false }).expect(200);
    await t.api().post('/api/v1/safety/mute').set(me.auth).send({ userId: ana.id }).expect(204);
    expect((await feed()).items).toHaveLength(0);
    await t.api().delete(`/api/v1/safety/mute/${ana.id}`).set(me.auth).expect(204);
    expect((await feed()).items).toHaveLength(2);
    await t.api().get('/api/v1/feed?cursor=nonsense').set(me.auth).expect(400);
  });

  it('with include=daily, mixes in daily puzzle results from friends and from you, newest first', async () => {
    const today = localDay(0);
    const seed = dailySeed('math', today);
    const answers = generateMathSprint('medium', seed).slice(0, 20).map((q, i) => [q.answer, (i + 1) * 2000]);
    await t.api().post('/api/v1/games/math/solves').set(ana.auth).send({ level: 'medium', daily: today, seed, answers }).expect(201);
    await t.api().post('/api/v1/games/math/solves').set(me.auth).send({ level: 'medium', daily: today, seed, answers: answers.slice(0, 18) }).expect(201);
    await t.api().post('/api/v1/games/math/solves').set(stranger.auth).send({ level: 'medium', daily: today, seed, answers }).expect(201);

    // Builds that do not ask for dailies never see them.
    expect((await feed()).items.every((i: { kind?: string }) => i.kind !== 'daily')).toBe(true);

    const all = await feed('?include=daily');
    const dailies = all.items.filter((i: { kind: string }) => i.kind === 'daily');
    expect(dailies.map((i: { player: { userId: string } }) => i.player.userId).sort()).toEqual([ana.id, me.id].sort()); // not the stranger
    expect(dailies.find((i: { me: boolean }) => i.me).daily).toMatchObject({ gameKey: 'math', name: 'Math Sprint', date: today, score: 18, ranked: true });
    expect(all.items.filter((i: { kind: string }) => i.kind === 'activity')).toHaveLength(2);
    // Newest first across both kinds: the dailies were just played, the runs days ago.
    expect(all.items[0].kind).toBe('daily');

    // One cursor pages through both kinds without gaps or repeats.
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await feed(`?include=daily&limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      seen.push(...page.items.map((i: { id: string }) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(all.items.map((i: { id: string }) => i.id));
  });

  it("shows a friend's WOD movements and lifts exercise by exercise, without per-set effort", async () => {
    await log(t, ana, {
      typeKey: 'wod',
      startedAt: new Date(Date.now() - 60 * 60_000).toISOString(),
      durationSec: 20 * 60,
      metrics: {
        label: 'Cindy', rounds: 12, rpe: 8,
        wod: { format: 'amrap', division: 'scaled', extraReps: 4, scalingNote: 'banded pull-ups' },
        sets: [
          { exerciseKey: 'pull_up', reps: 5, weightKg: 0, rpe: 9 },
          { exerciseKey: 'air_squat', reps: 15, weightKg: 0 },
          { exerciseKey: 'pull_up', reps: 5, weightKg: 0 },
          { exerciseKey: 'back_squat', reps: 10, weightKg: 0, isWarmup: true },
        ],
      },
    });
    const wod = (await feed()).items.find((i: { activity: { typeKey: string } }) => i.activity.typeKey === 'wod');
    expect(wod.activity.stats).toMatchObject({ label: 'Cindy', rounds: 12, sets: 3 });
    expect(wod.activity.exercises).toEqual([
      { exerciseKey: 'pull_up', sets: [{ reps: 5, weightKg: 0, holdSec: null }, { reps: 5, weightKg: 0, holdSec: null }] },
      { exerciseKey: 'air_squat', sets: [{ reps: 15, weightKg: 0, holdSec: null }] },
    ]);
    expect(JSON.stringify(wod.activity.exercises)).not.toContain('rpe');
    // The score is shared; effort and the note on what was changed are not.
    expect(wod.activity.wod).toEqual({ format: 'amrap', division: 'scaled', extraReps: 4 });
    expect(wod.activity.stats.rpe).toBeNull();
    expect(JSON.stringify(wod)).not.toContain('banded');
  });

  it('shares only sport, date and duration on "summary", and lets the owner preview it', async () => {
    const wod = (await feed()).items.find((i: { activity: { typeKey: string } }) => i.activity.typeKey === 'wod');
    const path = `/api/v1/players/${ana.id}/activities/${wod.id}`;
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicSessionDetails: false, publicActivityRoutes: true }).expect(200);
    for (const seen of [(await t.api().get(path).set(me.auth).expect(200)).body, (await t.api().get(`${path}?as=friend`).set(ana.auth).expect(200)).body]) {
      expect(seen).toMatchObject({ photo: null, route: null, heatmap: null });
      expect(seen.activity).toMatchObject({ typeKey: 'wod', durationSec: 20 * 60, exercises: [] });
      expect(seen.activity.stats).toMatchObject({ label: null, rounds: null, sets: null });
      expect(seen.activity).not.toHaveProperty('wod');
    }
    // The owner's own view, without the preview, is unchanged.
    expect((await t.api().get(path).set(ana.auth).expect(200)).body.activity.exercises).toHaveLength(2);
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicSessionDetails: true, publicActivityRoutes: false }).expect(200);
  });

  it('keeps "summary" to the summary on the profile, in guild feeds and for photos', async () => {
    const wod = (await feed()).items.find((i: { activity: { typeKey: string } }) => i.activity.typeKey === 'wod');
    const photoId = (await t.api().post(`/api/v1/activities/${wod.id}/photos`).set(ana.auth).send({ mimeType: 'image/jpeg', data: fakeJpeg({}).toString('base64') }).expect(201)).body.photo.photoId as string;
    const guildId = (await t.api().post('/api/v1/guilds').set(me.auth).send({ name: 'Summary Club', tag: 'SUMM', focus: ['general'] }).expect(201)).body.guild.id;
    await t.api().post(`/api/v1/guilds/${guildId}/join`).set(ana.auth).send({}).expect(201);
    await t.api().get(`/api/v1/activities/photos/${photoId}`).set(me.auth).expect(200);

    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicSessionDetails: false }).expect(200);
    await t.api().get(`/api/v1/activities/photos/${photoId}`).set(me.auth).expect(404);
    const profile = (await t.api().get(`/api/v1/players/${ana.id}`).set(me.auth).expect(200)).body.publicSummary;
    expect(profile.photos).toBeNull();
    const onProfile = profile.recentActivities.find((r: { id: string }) => r.id === wod.id);
    const inGuild = (await t.api().get(`/api/v1/guilds/${guildId}/feed`).set(me.auth).expect(200)).body.items.find((i: { id: string }) => i.id === wod.id);
    for (const seen of [onProfile, inGuild]) expect(seen.activity).toMatchObject({ durationSec: 20 * 60, exercises: [], stats: { label: null, sets: null } });
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicSessionDetails: true }).expect(200);
    await t.api().delete(`/api/v1/activities/${wod.id}/photos/${photoId}`).set(ana.auth).expect((r) => expect(r.status).toBeLessThan(300));
  });

  it("opens a friend's session without a photo in full, and only for friends who share it", async () => {
    const wod = (await feed()).items.find((i: { activity: { typeKey: string } }) => i.activity.typeKey === 'wod');
    const path = `/api/v1/players/${ana.id}/activities/${wod.id}`;
    const detail = (await t.api().get(path).set(me.auth).expect(200)).body;
    expect(detail).toMatchObject({ id: wod.id, player: { userId: ana.id }, photo: null, route: null });
    expect(detail.activity.exercises.map((e: { exerciseKey: string }) => e.exerciseKey)).toEqual(['pull_up', 'air_squat']);
    expect(detail.activity.stats.avgHeartRate).toBeNull();

    // Not a friend, the wrong owner, or a friend who keeps activities private: all look missing.
    await t.api().get(path).set(stranger.auth).expect(404);
    await t.api().get(`/api/v1/players/${bruno.id}/activities/${wod.id}`).set(me.auth).expect(404);
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicRecentActivities: false }).expect(200);
    await t.api().get(path).set(me.auth).expect(404);
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicRecentActivities: true }).expect(200);
  });
});
