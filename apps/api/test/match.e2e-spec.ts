import { ago, createAthlete, createTestApp, log, resetData, type Athlete, type TestApp } from './helpers.js';

describe('match results and heart-rate series', () => {
  let t: TestApp;
  let ana: Athlete;
  let rui: Athlete;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana');
    rui = await createAthlete(t, 'Rui');
  });
  afterAll(() => t.close());

  const watchSession = async (athlete: Athlete, externalId: string, typeKey: string, extra: Record<string, unknown> = {}, daysAgo = 1) => {
    await t.api().post('/api/v1/integrations/health/sync').set(athlete.auth).send({
      provider: 'health_connect',
      grantedScopes: ['ExerciseSession'],
      workouts: [{ externalId, typeKey, startedAt: ago(daysAgo, 3), durationSec: 50 * 60, metrics: { avgHeartRate: 150, ...extra }, sourceApp: 'com.ascensis.app', sourceDevice: 'Watch' }],
    }).expect(201);
    return t.prisma.activity.findFirstOrThrow({ where: { userId: athlete.id, externalId } });
  };

  it('adds a result to a session a watch recorded, taking the result from the score', async () => {
    const imported = await watchSession(ana, 'hc-football-1', 'football');
    await t.api().put(`/api/v1/activities/${imported.id}/match`).set(ana.auth).send({ match: { scoreFor: 3, scoreAgainst: 3, opponent: ' Rivals ' } }).expect(200);
    const after = await t.prisma.activity.findUniqueOrThrow({ where: { id: imported.id } });
    expect(after.durationSec).toBe(50 * 60);
    expect(after.metrics).toMatchObject({ avgHeartRate: 150, match: { result: 'draw', scoreFor: 3, scoreAgainst: 3, opponent: 'Rivals' } });
    await t.api().put(`/api/v1/activities/${imported.id}/match`).set(ana.auth).send({ match: null }).expect(200);
    expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: imported.id } })).metrics).not.toHaveProperty('match');
  });

  it('refuses results that cannot happen, other sports and other people', async () => {
    const football = await watchSession(ana, 'hc-football-2', 'football');
    await t.api().put(`/api/v1/activities/${football.id}/match`).set(ana.auth).send({ match: { result: 'loss', scoreFor: 2, scoreAgainst: 0 } }).expect(400);
    const tennis = await watchSession(ana, 'hc-tennis-1', 'tennis');
    await t.api().put(`/api/v1/activities/${tennis.id}/match`).set(ana.auth).send({ match: { result: 'draw' } }).expect(400);
    const run = await watchSession(ana, 'hc-run-1', 'running');
    await t.api().put(`/api/v1/activities/${run.id}/match`).set(ana.auth).send({ match: { result: 'win' } }).expect(409);
    await t.api().put(`/api/v1/activities/${football.id}/match`).set(rui.auth).send({ match: { result: 'win' } }).expect(404);
  });

  it('keeps a logged match result when the session is edited without it', async () => {
    const logged = await log(t, ana, { typeKey: 'basketball', startedAt: ago(2, 3), durationSec: 40 * 60, metrics: { match: { result: 'win', scoreFor: 60, scoreAgainst: 50 } } });
    await t.api().patch(`/api/v1/activities/${logged.activity.id}`).set(ana.auth).send({ metrics: { avgHeartRate: 140 } }).expect(200);
    expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: logged.activity.id } })).metrics).toMatchObject({ avgHeartRate: 140, match: { result: 'win' } });
    // Clearing it through the form says so explicitly.
    await t.api().patch(`/api/v1/activities/${logged.activity.id}`).set(ana.auth).send({ metrics: { avgHeartRate: 140, match: null } }).expect(200);
    const cleared = (await t.prisma.activity.findUniqueOrThrow({ where: { id: logged.activity.id } })).metrics as { match?: unknown };
    expect(cleared.match ?? null).toBeNull();
    await log(t, ana, { typeKey: 'running', startedAt: ago(3, 3), durationSec: 30 * 60, metrics: { distanceKm: 5, match: { result: 'win' } } }, 400);
  });

  it('adds up the record of a sport from the results on its sessions', async () => {
    const first = await watchSession(rui, 'hc-rec-1', 'football', {}, 6);
    const second = await watchSession(rui, 'hc-rec-2', 'football', {}, 5);
    await watchSession(rui, 'hc-rec-3', 'football', {}, 4);
    await t.api().put(`/api/v1/activities/${first.id}/match`).set(rui.auth).send({ match: { scoreFor: 2, scoreAgainst: 1 } }).expect(200);
    await t.api().put(`/api/v1/activities/${second.id}/match`).set(rui.auth).send({ match: { result: 'loss' } }).expect(200);
    const { record } = (await t.api().get('/api/v1/disciplines/football/record').set(rui.auth).expect(200)).body;
    expect(record).toMatchObject({ played: 2, wins: 1, losses: 1, draws: 0, withoutResult: 1, scored: { matches: 1, for: 2, against: 1 } });
    expect((await t.api().get('/api/v1/disciplines/running/record').set(rui.auth).expect(200)).body).toEqual({ record: null });
  });

  it('shows a friend the result and score only when the athlete opts in, never the opponent or heart rate', async () => {
    const friend = await createAthlete(t, 'Mia');
    await t.api().post('/api/v1/friends/requests').set(friend.auth).send({ userId: ana.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(ana.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(ana.auth).expect(200);

    const session = await watchSession(ana, 'hc-share-1', 'football', {}, 8);
    await t.api().put(`/api/v1/activities/${session.id}/match`).set(ana.auth).send({ match: { scoreFor: 4, scoreAgainst: 2, opponent: 'Secret FC' } }).expect(200);
    const view = async () => (await t.api().get(`/api/v1/players/${ana.id}/activities/${session.id}`).set(friend.auth).expect(200)).body;
    const feedItem = async () => (await t.api().get('/api/v1/feed').set(friend.auth).expect(200)).body.items.find((i: { id: string }) => i.id === session.id);

    // On for new accounts; turning it off hides the result.
    expect((await t.api().get('/api/v1/me').set(ana.auth).expect(200)).body.profile.publicMatchResults).toBe(true);
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicMatchResults: false }).expect(200);
    expect((await view()).activity.match).toBeUndefined();
    expect((await feedItem()).activity.match).toBeUndefined();

    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicMatchResults: true }).expect(200);
    expect((await view()).activity.match).toEqual({ result: 'win', scoreFor: 4, scoreAgainst: 2 });
    expect((await feedItem()).activity.match).toEqual({ result: 'win', scoreFor: 4, scoreAgainst: 2 });
    expect(JSON.stringify(await view())).not.toMatch(/Secret FC|avgHeartRate":150|hrSeries/);

    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicMatchResults: false }).expect(200);
    expect((await view()).activity.match).toBeUndefined();
  });

  it('stores set scores, keeps them through an older app’s save, and shares them with the splits and grade', async () => {
    const pal = await createAthlete(t, 'Ines');
    await t.api().post('/api/v1/friends/requests').set(pal.auth).send({ userId: rui.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(rui.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming.at(-1).id}/accept`).set(rui.auth).expect(200);
    const tennis = await watchSession(rui, 'hc-sets-1', 'tennis', {}, 12);
    const put = (match: unknown) => t.api().put(`/api/v1/activities/${tennis.id}/match`).set(rui.auth).send({ match }).expect(200);
    const stored = async () => ((await t.prisma.activity.findUniqueOrThrow({ where: { id: tennis.id } })).metrics as { match?: { sets?: unknown; scoreFor?: number } }).match;
    await put({ sets: [[6, 4], [6, 3]] });
    expect(await stored()).toMatchObject({ scoreFor: 2, sets: [[6, 4], [6, 3]] });
    // An older build saves the same score without knowing about sets.
    await put({ scoreFor: 2, scoreAgainst: 0 });
    expect((await stored())?.sets).toEqual([[6, 4], [6, 3]]);
    const run = await log(t, rui, { typeKey: 'running', startedAt: ago(13, 2), durationSec: 1800, metrics: { distanceKm: 5, splitsSecPerKm: [360, 355, 350, 365, 370] } });
    const climb = await log(t, rui, { typeKey: 'climbing', startedAt: ago(14, 2), durationSec: 3600, metrics: { grade: '6b+' } });
    const view = async (id: string) => (await t.api().get(`/api/v1/players/${rui.id}/activities/${id}`).set(pal.auth).expect(200)).body;
    expect((await view(tennis.id)).activity.match.sets).toEqual([[6, 4], [6, 3]]);
    expect((await view(run.activity.id)).splits).toEqual([360, 355, 350, 365, 370]);
    expect((await view(climb.activity.id)).activity.stats.grade).toBe('6b+');
    await t.api().patch('/api/v1/me/profile').set(rui.auth).send({ publicSessionDetails: false }).expect(200);
    expect((await view(run.activity.id)).splits).toBeNull();
    expect((await view(climb.activity.id)).activity.stats.grade).toBeNull();
    expect((await view(tennis.id)).activity.match).toBeUndefined();
  });

  it('stores the heart-rate series of an import and fills it in on a later read', async () => {
    const series = [[0, 100], [600, 140], [1200, 165], [1800, 150]];
    const first = await watchSession(ana, 'hc-hr-1', 'football');
    expect((first.metrics as { hrSeries?: unknown }).hrSeries).toBeUndefined();
    await watchSession(ana, 'hc-hr-1', 'football', { hrSeries: series });
    const filled = await t.prisma.activity.findUniqueOrThrow({ where: { id: first.id } });
    expect((filled.metrics as { hrSeries?: unknown }).hrSeries).toEqual(series);
  });

  it('fills distance, climb and the heat map into an import that lacked them, and keeps them private', async () => {
    const heatmap = { cellM: 5, lat: 38.7, lng: -9.1, cells: [[0, 0, 90], [1, 0, 40]] };
    const first = await watchSession(ana, 'hc-heat-1', 'football', {}, 10);
    await watchSession(ana, 'hc-heat-1', 'football', { distanceKm: 8.4, elevationGainM: 32, heatmap }, 10);
    const filled = await t.prisma.activity.findUniqueOrThrow({ where: { id: first.id } });
    expect(filled.metrics).toMatchObject({ distanceKm: 8.4, elevationGainM: 32, heatmap });
    // A later read never replaces what is stored.
    await watchSession(ana, 'hc-heat-1', 'football', { distanceKm: 9.9, heatmap: { ...heatmap, cellM: 10 } }, 10);
    expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: first.id } })).metrics).toMatchObject({ distanceKm: 8.4, heatmap: { cellM: 5 } });

    const mia = await createAthlete(t, 'Eva');
    await t.api().post('/api/v1/friends/requests').set(mia.auth).send({ userId: ana.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(ana.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(ana.auth).expect(200);
    const seen = (await t.api().get(`/api/v1/players/${ana.id}/activities/${first.id}`).set(mia.auth).expect(200)).body;
    // Off by default; with route maps shared, the area of play and the pitch size are shown, never heart rate.
    expect(seen.heatmap).toBeNull();
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicActivityRoutes: true }).expect(200);
    const shared = (await t.api().get(`/api/v1/players/${ana.id}/activities/${first.id}`).set(mia.auth).expect(200)).body;
    expect(shared.heatmap).toMatchObject({ cellM: 5, cells: [[0, 0, 90], [1, 0, 40]] });
    expect(shared.activity.stats).toMatchObject({ distanceKm: 8.4, elevationGainM: 32, avgHeartRate: null });
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicActivityRoutes: false }).expect(200);
    const feed = (await t.api().get('/api/v1/feed').set(mia.auth).expect(200)).body;
    expect(JSON.stringify(feed)).not.toContain('heatmap');
  });

  it('remembers which football layout was played', async () => {
    const football = await watchSession(ana, 'hc-pitch-1', 'football', {}, 12);
    const put = (athlete: Athlete, id: string, format: unknown) => t.api().put(`/api/v1/activities/${id}/pitch`).set(athlete.auth).send({ format });
    await put(ana, football.id, 7).expect(200);
    expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: football.id } })).metrics).toMatchObject({ pitchFormat: 7, avgHeartRate: 150 });
    await put(ana, football.id, null).expect(200);
    expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: football.id } })).metrics).not.toHaveProperty('pitchFormat');
    await put(ana, football.id, 9).expect(400);
    await put(rui, football.id, 5).expect(404);
    const rugby = await watchSession(ana, 'hc-pitch-2', 'rugby', {}, 13);
    await put(ana, rugby.id, 5).expect(409);
  });
});
