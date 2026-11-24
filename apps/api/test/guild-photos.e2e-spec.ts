import { fakeJpeg } from './fixtures/jpeg.js';
import { createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

describe('guild photos', () => {
  let t: TestApp;
  let lead: Athlete;
  let officer: Athlete;
  let member: Athlete;
  let outsider: Athlete;
  let guildId: string;
  const photo = () => ({ mimeType: 'image/jpeg', data: fakeJpeg({ exif: true }).toString('base64') });
  const upload = (who: Athlete, body: Record<string, unknown> = photo()) => t.api().put(`/api/v1/guilds/${guildId}/photo`).set(who.auth).send(body);
  const detail = async (who: Athlete) => (await t.api().get(`/api/v1/guilds/${guildId}`).set(who.auth).expect(200)).body.guild;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    lead = await createAthlete(t, 'Lead');
    officer = await createAthlete(t, 'Officer');
    member = await createAthlete(t, 'Member');
    outsider = await createAthlete(t, 'Outsider');
    guildId = (await t.api().post('/api/v1/guilds').set(lead.auth).send({ name: 'Photo Club', tag: 'PIC' }).expect(201)).body.guild.id;
    for (const who of [officer, member]) await t.api().post(`/api/v1/guilds/${guildId}/join`).set(who.auth).send({}).expect(201);
    await t.api().post(`/api/v1/guilds/${guildId}/members/${officer.id}/role`).set(lead.auth).send({ role: 'officer' }).expect(201);
  });
  afterAll(() => t.close());

  it('starts without a photo', async () => {
    expect((await detail(lead)).photoUrl).toBeNull();
  });

  it('lets the leader upload one, strips metadata, and shows it to everyone', async () => {
    const res = await upload(lead).expect(200);
    expect(res.body.photoUrl).toMatch(/^\/guild-photos\/[0-9a-f-]{36}$/);
    expect((await detail(outsider)).photoUrl).toBe(res.body.photoUrl);
    const listed = (await t.api().get('/api/v1/guilds').set(outsider.auth).expect(200)).body.guilds.find((g: { id: string }) => g.id === guildId);
    expect(listed.photoUrl).toBe(res.body.photoUrl);

    const served = await t.api().get(`/api/v1${res.body.photoUrl}`).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
    expect(served.headers['content-type']).toBe('image/jpeg');
    expect((served.body as Buffer).includes(Buffer.from('GPSLatitude'))).toBe(false);
  });

  it('lets an officer replace it, retiring the old URL', async () => {
    const before = (await detail(lead)).photoUrl;
    const after = (await upload(officer).expect(200)).body.photoUrl;
    expect(after).not.toBe(before);
    await t.api().get(`/api/v1${before}`).expect(404);
    expect(await t.prisma.guildPhoto.count({ where: { guildId } })).toBe(1);
  });

  it('refuses members, outsiders and bad files', async () => {
    await upload(member).expect(403);
    await upload(outsider).expect(404);
    await t.api().delete(`/api/v1/guilds/${guildId}/photo`).set(member.auth).expect(403);
    await upload(lead, { mimeType: 'image/png', data: fakeJpeg().toString('base64') }).expect(400);
    await upload(lead, { mimeType: 'image/jpeg', data: Buffer.from('GIF89a-hello-world').toString('base64') }).expect(400);
  });

  it('removing it brings the sigil back', async () => {
    const url = (await detail(lead)).photoUrl;
    await t.api().delete(`/api/v1/guilds/${guildId}/photo`).set(officer.auth).expect(204);
    await t.api().get(`/api/v1${url}`).expect(404);
    expect((await detail(lead)).photoUrl).toBeNull();
  });
});
