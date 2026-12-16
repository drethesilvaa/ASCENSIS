import { ago, createAthlete, createTestApp, grantPlan, log, resetData, type Athlete, type TestApp } from './helpers.js';

describe('brazilian jiu-jitsu sessions', () => {
  let t: TestApp;
  let ana: Athlete;
  let rui: Athlete;
  let stranger: Athlete;

  const befriend = async (a: Athlete, b: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(a.auth).send({ userId: b.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(b.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(b.auth).expect(200);
  };
  const bjj = (days: number, minutes: number, details: Record<string, unknown>, hoursBeforeNow = 3) => ({ typeKey: 'bjj', startedAt: ago(days, hoursBeforeNow), durationSec: minutes * 60, metrics: { bjj: details } });

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana', { disciplines: [{ key: 'bjj', isPrimary: true }] });
    rui = await createAthlete(t, 'Rui', { disciplines: [{ key: 'bjj', isPrimary: true }] });
    stranger = await createAthlete(t, 'Mallory');
    await befriend(ana, rui);
    await t.api().post('/api/v1/milestones').set(ana.auth).send({ disciplineKey: 'bjj', kind: 'belt', key: 'blue', stripes: 2, achievedAt: ago(200) }).expect(201);
  });
  afterAll(() => t.close());

  it('stores rolls with the belt worn that day and links partners only when they are friends', async () => {
    const logged = await log(t, ana, {
      ...bjj(1, 90, {
        gi: 'gi', kind: 'class', technique: 'Knee cut pass',
        rolls: [
          { partnerUserId: rui.id, partnerName: 'Rui', partnerBelt: 'purple', subs: [], taps: ['kimura'] },
          { partnerUserId: stranger.id, partnerName: 'Mallory', partnerBelt: 'white', subs: ['armbar', 'rear_naked_choke'] },
        ],
        belt: { stepKey: 'black', stripes: 6 },
      }),
      tagUserIds: [rui.id],
    });
    const stored = (await t.api().get(`/api/v1/activities/${logged.activity.id}`).set(ana.auth).expect(200)).body.metrics.bjj;
    expect(stored.belt).toEqual({ stepKey: 'blue', stripes: 2 });
    expect(stored.rolls[0].partnerUserId).toBe(rui.id);
    expect(stored.rolls[1].partnerUserId).toBeNull();
  });

  it('shows friends counts and belt colours, never who tapped whom', async () => {
    const feed = (await t.api().get('/api/v1/feed').set(rui.auth).expect(200)).body.items;
    const item = feed.find((i: { activity: { typeKey: string } }) => i.activity.typeKey === 'bjj');
    expect(item.activity.bjj).toMatchObject({ gi: 'gi', rolls: 2, subs: 2, taps: 1, favourite: 'armbar', belt: { stepKey: 'blue', stripes: 2 } });
    expect(item.activity.bjj.strip).toEqual([{ outcome: 'loss', belt: 'purple' }, { outcome: 'win', belt: 'white' }]);
    expect(JSON.stringify(item.activity)).not.toMatch(/Mallory|Rui|kimura/);
  });

  it('a tagged friend gets the class, not the rolls', async () => {
    const [tag] = (await t.api().get('/api/v1/activity-tags').set(rui.auth).expect(200)).body.items;
    const copy = (await t.api().post(`/api/v1/activity-tags/${tag.id}/accept`).set(rui.auth).expect(200)).body.activity;
    expect(copy.metrics.bjj).toMatchObject({ gi: 'gi', kind: 'class', technique: 'Knee cut pass', belt: null });
    expect(copy.metrics.bjj.rolls).toBeUndefined();
  });

  it('counts sessions and rolls two friends shared, for friends only', async () => {
    await log(t, rui, bjj(5, 60, { gi: 'nogi', rolls: [{ partnerUserId: ana.id, partnerName: 'Ana', subs: ['triangle'] }] }));
    const together = (await t.api().get(`/api/v1/bjj/together/${rui.id}`).set(ana.auth).expect(200)).body;
    expect(together).toMatchObject({ sessions: 2, rolls: 2 });
    await t.api().get(`/api/v1/bjj/together/${ana.id}`).set(stranger.auth).expect(404);
  });

  it('shows a friend the game in counts and finishes, never partners or what caught them', async () => {
    const seen = (await t.api().get(`/api/v1/bjj/players/${ana.id}`).set(rui.auth).expect(200)).body;
    expect(seen.shared).toBe(true);
    expect(seen.game).toMatchObject({ sessions: 1, rolls: 2, subs: 2 });
    expect(seen.game.favourites[0].key).toBe('armbar');
    expect(seen.belt).toEqual({ stepKey: 'blue', stripes: 2 });
    expect(JSON.stringify(seen)).not.toMatch(/Mallory|Rui|kimura|caught|partner|taps/);
    await t.api().get(`/api/v1/bjj/players/${ana.id}`).set(stranger.auth).expect(404);

    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicActivitySummary: false }).expect(200);
    expect((await t.api().get(`/api/v1/bjj/players/${ana.id}`).set(rui.auth).expect(200)).body).toEqual({ shared: false, game: null, belt: null });
    // Your own view is never hidden from you.
    expect((await t.api().get(`/api/v1/bjj/players/${ana.id}`).set(ana.auth).expect(200)).body.shared).toBe(true);
    await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ publicActivitySummary: true }).expect(200);
  });

  it('adds rolls to a session a watch recorded, without touching its time', async () => {
    const sync = {
      provider: 'apple_health',
      grantedScopes: ['workouts'],
      workouts: [{ externalId: 'hk-bjj-1', typeKey: 'bjj', startedAt: ago(2, 4), durationSec: 75 * 60, metrics: { avgHeartRate: 140 }, sourceApp: 'Workout', sourceDevice: 'Watch' }],
    };
    await t.api().post('/api/v1/integrations/health/sync').set(ana.auth).send(sync).expect(201);
    const imported = await t.prisma.activity.findFirstOrThrow({ where: { userId: ana.id, externalId: 'hk-bjj-1' } });
    expect((imported.metrics as { bjj?: { belt?: unknown } }).bjj?.belt).toEqual({ stepKey: 'blue', stripes: 2 });

    let summary = (await t.api().get('/api/v1/bjj/summary').set(ana.auth).expect(200)).body;
    expect(summary.waitingForRolls.map((w: { id: string }) => w.id)).toContain(imported.id);

    await t.api().patch(`/api/v1/activities/${imported.id}`).set(ana.auth).send({ metrics: { bjj: { rolls: [{}] } } }).expect(409);
    await t.api().put(`/api/v1/activities/${imported.id}/bjj`).set(ana.auth).send({ bjj: { gi: 'nogi', rolls: [{ partnerName: 'Coach', subs: ['heel_hook'] }] } }).expect(200);
    const after = await t.prisma.activity.findUniqueOrThrow({ where: { id: imported.id } });
    expect(after.durationSec).toBe(75 * 60);
    expect(after.metrics).toMatchObject({ avgHeartRate: 140, rounds: 1, bjj: { gi: 'nogi', belt: { stepKey: 'blue', stripes: 2 } } });
    await t.api().put(`/api/v1/activities/${imported.id}/bjj`).set(rui.auth).send({ bjj: { rolls: [] } }).expect(404);

    summary = (await t.api().get('/api/v1/bjj/summary').set(ana.auth).expect(200)).body;
    expect(summary).toMatchObject({ sessions: 2, rolls: 3, subs: 3, taps: 1 });
    expect(summary.areas.finish).toMatchObject({ elbow: 1, neck: 1, knee: 1 });
    expect(summary.partners.find((p: { name: string }) => p.name === 'Rui')).toMatchObject({ rolls: 1, taps: 1, player: expect.objectContaining({ userId: rui.id }) });
  });

  it('recaps the class with friends from the same club, and nobody else', async () => {
    await grantPlan(t, ana, ['organisations']);
    const club = (await t.api().post('/api/v1/organisations').set(ana.auth).send({ name: 'Gracie Porto' }).expect(201)).body.organisation;
    for (const who of [rui, stranger]) {
      const invitation = (await t.api().post(`/api/v1/organisations/${club.id}/members`).set(ana.auth).send({ userId: who.id }).expect(201)).body;
      await t.api().post(`/api/v1/organisations/invitations/${invitation.id}/accept`).set(who.auth).expect(201);
    }
    const mine = await log(t, ana, bjj(0, 60, { gi: 'gi', technique: 'Spider guard', rolls: [{}, {}] }, 2), 201);
    await log(t, rui, { ...bjj(0, 60, { gi: 'gi', technique: 'Spider guard sweeps', rolls: [{ subs: ['omoplata'] }] }, 2.5) });
    await log(t, stranger, bjj(0, 60, { gi: 'gi' }, 2));
    const { recap } = (await t.api().get(`/api/v1/bjj/class/${mine.activity.id}`).set(ana.auth).expect(200)).body;
    expect(recap.organisation.name).toBe('Gracie Porto');
    expect(recap.attendees.map((a: { player: { userId: string } }) => a.player.userId)).toEqual([rui.id]);
    expect(recap).toMatchObject({ techniques: ['Spider guard', 'Spider guard sweeps'], rolls: 3 });
    await t.api().get(`/api/v1/bjj/class/${mine.activity.id}`).set(rui.auth).expect(404);

    // Sharing only a summary keeps rolls, belt and technique out of the recap.
    await t.api().patch('/api/v1/me/profile').set(rui.auth).send({ publicSessionDetails: false }).expect(200);
    expect((await t.api().get(`/api/v1/bjj/class/${mine.activity.id}`).set(ana.auth).expect(200)).body.recap).toBeNull();
  });
});
