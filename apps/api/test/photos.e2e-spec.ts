import { fakeJpeg } from './fixtures/jpeg.js';
import { createAthlete, createTestApp, overview, resetData, type Athlete, type TestApp } from './helpers.js';

describe('profile photos', () => {
  let t: TestApp;
  let ana: Athlete;
  let bruno: Athlete;
  const upload = (who: Athlete, body: Record<string, unknown>) => t.api().put('/api/v1/me/photo').set(who.auth).send(body);

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana');
    bruno = await createAthlete(t, 'Bruno');
    await t.api().post('/api/v1/friends/requests').set(ana.auth).send({ userId: bruno.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(bruno.auth).expect(200);
  });
  afterAll(() => t.close());

  it('uploads, strips location metadata, and serves the photo publicly by its random id', async () => {
    const jpeg = fakeJpeg({ exif: true });
    const res = await upload(ana, { mimeType: 'image/jpeg', data: jpeg.toString('base64') }).expect(200);
    expect(res.body).toMatchObject({ width: 512, height: 384 });
    expect(res.body.photoUrl).toMatch(/^\/photos\/[0-9a-f-]{36}$/);

    const me = (await t.api().get('/api/v1/me').set(ana.auth).expect(200)).body;
    expect(me.photoUrl).toBe(res.body.photoUrl);

    const served = await t.api().get(`/api/v1${res.body.photoUrl}`).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
    expect(served.headers['content-type']).toBe('image/jpeg');
    expect(served.headers['cache-control']).toContain('immutable');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    const body = served.body as Buffer;
    expect(body.includes(Buffer.from('GPSLatitude'))).toBe(false);
    expect(body.length).toBeLessThan(jpeg.length);
  });

  it('shows the photo on player cards seen by friends', async () => {
    const mine = (await t.api().get('/api/v1/me').set(ana.auth).expect(200)).body.photoUrl;
    const friends = (await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.friends;
    expect(friends[0].player.photoUrl).toBe(mine);
    const card = (await t.api().get(`/api/v1/players/${ana.id}`).set(bruno.auth).expect(200)).body;
    expect(card.player.photoUrl).toBe(mine);
    const brunoCard = (await t.api().get('/api/v1/friends').set(ana.auth).expect(200)).body.friends[0].player;
    expect(brunoCard.photoUrl).toBeNull();
  });

  it('shows the photo in player search only to friends', async () => {
    const stranger = await createAthlete(t, 'Searcher');
    const name = (await overview(t, ana)).character.name as string;
    const search = async (who: Athlete) => ((await t.api().get('/api/v1/players/search').query({ q: name }).set(who.auth).expect(200)).body.players as { userId: string; photoUrl: string | null }[]).find((p) => p.userId === ana.id);
    const mine = (await t.api().get('/api/v1/me').set(ana.auth).expect(200)).body.photoUrl;
    expect(mine).toBeTruthy();
    // A stranger sees the default portrait; a friend sees the photo.
    expect((await search(stranger))?.photoUrl).toBeNull();
    expect((await search(bruno))?.photoUrl).toBe(mine);
  });

  it('keeps the photo hidden while a friend request is pending, either way', async () => {
    const asker = await createAthlete(t, 'Asker');
    const mine = (await t.api().get('/api/v1/me').set(ana.auth).expect(200)).body.photoUrl;
    expect(mine).toBeTruthy();
    await t.api().post('/api/v1/friends/requests').set(asker.auth).send({ userId: ana.id }).expect(201);
    // The one who sent the request: their outgoing list and Ana's profile show the portrait.
    const outgoing = (await t.api().get('/api/v1/friends').set(asker.auth).expect(200)).body.outgoing;
    expect(outgoing[0].player.userId).toBe(ana.id);
    expect(outgoing[0].player.photoUrl).toBeNull();
    expect((await t.api().get(`/api/v1/players/${ana.id}`).set(asker.auth).expect(200)).body.player.photoUrl).toBeNull();
    // Ana still sees her own photo on her profile.
    expect((await t.api().get(`/api/v1/players/${ana.id}`).set(ana.auth).expect(200)).body.player.photoUrl).toBe(mine);
    // Once accepted, the photo shows.
    const incoming = (await t.api().get('/api/v1/friends').set(ana.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming.find((r: { player: { userId: string } }) => r.player.userId === asker.id).id}/accept`).set(ana.auth).expect(200);
    const friends = (await t.api().get('/api/v1/friends').set(asker.auth).expect(200)).body.friends;
    expect(friends.find((r: { player: { userId: string } }) => r.player.userId === ana.id).player.photoUrl).toBe(mine);
    expect((await t.api().get(`/api/v1/players/${ana.id}`).set(asker.auth).expect(200)).body.player.photoUrl).toBe(mine);
  });

  it('replacing a photo retires the old URL; removing it clears it everywhere', async () => {
    const first = (await t.api().get('/api/v1/me').set(ana.auth).expect(200)).body.photoUrl;
    const second = (await upload(ana, { mimeType: 'image/jpeg', data: fakeJpeg().toString('base64') }).expect(200)).body.photoUrl;
    expect(second).not.toBe(first);
    await t.api().get(`/api/v1${first}`).expect(404);
    await t.api().get(`/api/v1${second}`).expect(200);
    expect(await t.prisma.profilePhoto.count({ where: { userId: ana.id } })).toBe(1);

    await t.api().delete('/api/v1/me/photo').set(ana.auth).expect(204);
    await t.api().get(`/api/v1${second}`).expect(404);
    expect((await t.api().get('/api/v1/me').set(ana.auth).expect(200)).body.photoUrl).toBeNull();
    await t.api().delete('/api/v1/me/photo').set(ana.auth).expect(204);
  });

  it('rejects anything that is not a reasonable JPEG, and requires sign-in to upload', async () => {
    await t.api().put('/api/v1/me/photo').send({ mimeType: 'image/jpeg', data: fakeJpeg().toString('base64') }).expect(401);
    await upload(ana, { mimeType: 'image/png', data: fakeJpeg().toString('base64') }).expect(400);
    await upload(ana, { mimeType: 'image/jpeg', data: 'not base64!' }).expect(400);
    await upload(ana, { mimeType: 'image/jpeg', data: Buffer.from('GIF89a-hello-world').toString('base64') }).expect(400);
    await upload(ana, { mimeType: 'image/jpeg', data: fakeJpeg({ width: 20, height: 20 }).toString('base64') }).expect(400);
    await upload(ana, { mimeType: 'image/jpeg', data: Buffer.alloc(800 * 1024, 0xab).toString('base64') }).expect((r) => expect([400, 413]).toContain(r.status));
    await t.api().get('/api/v1/photos/not-a-uuid').expect(400);
    expect(await t.prisma.profilePhoto.count({ where: { userId: ana.id } })).toBe(0);
  });

  it('is included in the data export and deleted with the account', async () => {
    await upload(bruno, { mimeType: 'image/jpeg', data: fakeJpeg().toString('base64') }).expect(200);
    const exported = (await t.api().get('/api/v1/me/export').set(bruno.auth).expect(200)).body;
    expect(exported.photo).toMatchObject({ mimeType: 'image/jpeg' });
    expect(Buffer.from(exported.photo.base64, 'base64').subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))).toBe(true);
    await t.api().delete('/api/v1/me').set(bruno.auth).send({ password: bruno.password }).expect(204);
    expect(await t.prisma.profilePhoto.count({ where: { userId: bruno.id } })).toBe(0);
  });
});
