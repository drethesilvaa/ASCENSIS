import { createAthlete, createTestApp, log, registerAthlete, run, type TestApp } from './helpers.js';

describe('stickers: earned by training, pinned to the profile', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('five days of running earn the running sticker; a sticker not earned cannot be pinned', async () => {
    const a = await createAthlete(t, 'Sticky');
    const before = await t.api().get('/api/v1/me/stickers').set(a.auth).expect(200);
    expect(before.body.owned).toEqual([]);
    expect(before.body.progress.sport_running).toEqual({ current: 0, target: 5 });

    for (let day = 0; day < 4; day++) await log(t, a, run(day, 5, 30));
    expect((await t.api().get('/api/v1/me/stickers').set(a.auth).expect(200)).body.owned).toEqual([]);
    await log(t, a, run(4, 5, 30));
    const after = await t.api().get('/api/v1/me/stickers').set(a.auth).expect(200);
    expect(after.body.owned).toEqual(['sport_running']);
    expect(after.body.progress.sport_running).toBeUndefined();
    expect(after.body.progress.sport_bjj_blue).toEqual({ current: 0, target: 10 });
    expect(after.body.pinned).toBeNull();

    await t.api().put('/api/v1/me/stickers/pin').set(a.auth).send({ id: 'sport_bjj' }).expect(403);
    await t.api().put('/api/v1/me/stickers/pin').set(a.auth).send({ id: 'not a sticker' }).expect(400);
  });

  it('pins and unpins; others see it on the card unless recognition is private', async () => {
    const a = await createAthlete(t, 'Pinner');
    const b = await createAthlete(t, 'Viewer');
    for (let day = 0; day < 5; day++) await log(t, a, run(day, 5, 30));

    await t.api().put('/api/v1/me/stickers/pin').set(a.auth).send({ id: 'sport_running' }).expect(200);
    expect((await t.api().get('/api/v1/me/stickers').set(a.auth).expect(200)).body.pinned).toBe('sport_running');
    const card = async () => (await t.api().get(`/api/v1/players/${a.id}`).set(b.auth).expect(200)).body.player.pinnedSticker;
    expect(await card()).toBe('sport_running');

    await t.prisma.profile.update({ where: { userId: a.id }, data: { publicRecognition: false } });
    expect(await card()).toBeNull();
    await t.prisma.profile.update({ where: { userId: a.id }, data: { publicRecognition: true } });

    // A stored pin that is no longer earned (a rule change) is not shown, even before a recalculation.
    await t.prisma.character.update({ where: { userId: a.id }, data: { pinnedSticker: 'sport_bjj_black' } });
    expect(await card()).toBeNull();

    await t.api().put('/api/v1/me/stickers/pin').set(a.auth).send({ id: null }).expect(200);
    expect(await card()).toBeNull();
  });

  it('only friends see the sticker book, and not when recognition is private', async () => {
    const a = await createAthlete(t, 'Booker');
    const b = await createAthlete(t, 'Peeker');
    const book = (status: number) => t.api().get(`/api/v1/players/${a.id}/stickers`).set(b.auth).expect(status);
    await book(404);

    await t.prisma.friendship.create({ data: { requesterId: a.id, addresseeId: b.id, status: 'accepted' } });
    expect((await book(200)).body).toEqual({ visible: true, owned: [], pinned: null });

    await t.prisma.profile.update({ where: { userId: a.id }, data: { publicRecognition: false } });
    expect((await book(200)).body).toEqual({ visible: false });
  });

  it('deleting one of the five runs takes the sticker back and unpins it', async () => {
    const a = await createAthlete(t, 'Undo');
    for (let day = 1; day < 5; day++) await log(t, a, run(day, 5, 30));
    const res = await log(t, a, run(0, 5, 30));
    await t.api().put('/api/v1/me/stickers/pin').set(a.auth).send({ id: 'sport_running' }).expect(200);

    await t.api().delete(`/api/v1/activities/${res.activity.id}`).set(a.auth).expect(200);
    const after = await t.api().get('/api/v1/me/stickers').set(a.auth).expect(200);
    expect(after.body.owned).toEqual([]);
    expect(after.body.pinned).toBeNull();
    expect((await t.prisma.character.findUnique({ where: { userId: a.id }, select: { pinnedSticker: true } }))?.pinnedSticker).toBeNull();
  });

  it('pinning before a character exists answers 404, not 500', async () => {
    const a = await registerAthlete(t, 'Nochar');
    await t.api().put('/api/v1/me/stickers/pin').set(a.auth).send({ id: null }).expect(404);
  });
});
