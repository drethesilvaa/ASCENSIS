import { createAthlete, createTestApp, makeAdmin, type Athlete, type TestApp } from './helpers.js';

describe('creator clubs', () => {
  let t: TestApp;
  let admin: Athlete;
  let creator: Athlete;
  let creatorId: string;
  let clubId: string;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await makeAdmin(t, 'Club Staff');
    creator = await createAthlete(t, 'Creator Rita');
    creatorId = (await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: 'RITA', name: 'Rita Runs' }).expect(201)).body.id;
  });
  afterAll(() => t.close());

  /** Sign up with a code, then verify and sign in, the way a real follower would. */
  const signUpWith = async (name: string, body: Record<string, unknown>): Promise<Athlete> => {
    const email = `${name.toLowerCase()}-${Date.now()}@example.test`;
    const password = 'a-long-enough-password';
    const res = await t.api().post('/api/v1/auth/register').send({ email, password, displayName: name, ...body }).expect(201);
    await t.prisma.user.update({ where: { id: res.body.user.id }, data: { emailVerifiedAt: new Date() } });
    const login = await t.api().post('/api/v1/auth/login').send({ email, password }).expect(200);
    return { id: login.body.user.id, email, password, token: login.body.accessToken, refreshToken: login.body.refreshToken, auth: { Authorization: `Bearer ${login.body.accessToken}` } };
  };

  it('lets staff give a creator one club, owned by their account, with the plan included', async () => {
    const athlete = await createAthlete(t, 'Not Staff');
    await t.api().post(`/api/v1/admin/creators/${creatorId}/club`).set(athlete.auth).send({ userId: athlete.id }).expect(403);
    await t.api().post(`/api/v1/admin/creators/${creatorId}/club`).set(admin.auth).send({ userId: '00000000-0000-4000-8000-000000000000' }).expect(404);

    const club = (await t.api().post(`/api/v1/admin/creators/${creatorId}/club`).set(admin.auth).send({ userId: creator.id }).expect(201)).body;
    expect(club).toMatchObject({ name: "Rita Runs's club", kind: 'creator', ownerId: creator.id, influencerId: creatorId });
    clubId = club.id;
    await t.api().post(`/api/v1/admin/creators/${creatorId}/club`).set(admin.auth).send({ userId: creator.id }).expect(409);
    expect(await t.prisma.entitlement.count({ where: { userId: creator.id, feature: 'organisations', source: 'comp', expiresAt: null } })).toBe(1);

    const check = (await t.api().get('/api/v1/creators/codes/rita').expect(200)).body;
    expect(check).toMatchObject({ valid: true, club: { name: "Rita Runs's club" } });
    const list = (await t.api().get('/api/v1/admin/creators').set(admin.auth).expect(200)).body.find((c: { code: string }) => c.code === 'RITA');
    expect(list.club).toMatchObject({ id: clubId, _count: { members: 1 } });
  });

  it('joins the club at sign-up only when the follower ticks it', async () => {
    const ticked = await signUpWith('Ticked', { referralCode: 'RITA', joinCreatorClub: true });
    const unticked = await signUpWith('Unticked', { referralCode: 'RITA' });
    expect((await t.api().get('/api/v1/organisations/mine').set(ticked.auth).expect(200)).body.map((m: { organisationId: string }) => m.organisationId)).toEqual([clubId]);
    expect((await t.api().get('/api/v1/organisations/mine').set(unticked.auth).expect(200)).body).toEqual([]);

    // The app can still offer the club later to someone who signed up with the code.
    const referral = (await t.api().get('/api/v1/me/referral').set(unticked.auth).expect(200)).body;
    expect(referral.club).toMatchObject({ id: clubId, member: false });
    await t.api().post('/api/v1/organisations/join').set(unticked.auth).send({ code: 'rita' }).expect(200);
    expect((await t.api().get('/api/v1/me/referral').set(unticked.auth).expect(200)).body.club.member).toBe(true);

    // Both signed up with the code, so both are founding members.
    const asTicked = (await t.api().get(`/api/v1/organisations/${clubId}`).set(ticked.auth).expect(200)).body;
    expect(asTicked).toMatchObject({ foundingMember: true, creator: { code: 'RITA' }, membersHidden: true });
  });

  it('lets anyone join with the code, at any time and alongside other clubs, and keeps members private from each other', async () => {
    const fan = await createAthlete(t, 'Older Fan');
    await t.prisma.user.update({ where: { id: fan.id }, data: { createdAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } });
    await t.api().post('/api/v1/organisations/join').set(fan.auth).send({ code: 'NOBODY' }).expect(404);
    const joined = (await t.api().post('/api/v1/organisations/join').set(fan.auth).send({ code: ' rita ' }).expect(200)).body;
    expect(joined).toMatchObject({ organisationId: clubId, role: 'member', organisation: { id: clubId } });
    await t.api().post('/api/v1/organisations/join').set(fan.auth).send({ code: 'RITA' }).expect(200); // joining twice is harmless

    // A second creator's club, in addition to the first.
    const other = await createAthlete(t, 'Creator Bea');
    const beaId = (await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: 'BEA', name: 'Bea Lifts' }).expect(201)).body.id;
    // Staff can name the creator's account by its email.
    await t.api().post(`/api/v1/admin/creators/${beaId}/club`).set(admin.auth).send({ email: 'nobody@example.test' }).expect(404);
    await t.api().post(`/api/v1/admin/creators/${beaId}/club`).set(admin.auth).send({ email: other.email, userId: other.id }).expect(400);
    const bea = (await t.api().post(`/api/v1/admin/creators/${beaId}/club`).set(admin.auth).send({ email: other.email.toUpperCase() }).expect(201)).body;
    expect(bea).toMatchObject({ ownerId: other.id, ownerName: 'Creator Bea' });
    await t.api().post('/api/v1/organisations/join').set(fan.auth).send({ code: 'BEA' }).expect(200);
    expect((await t.api().get('/api/v1/organisations/mine').set(fan.auth).expect(200)).body).toHaveLength(2);

    // Members see the organisers only; the creator sees everyone, with who is founding.
    const asFan = (await t.api().get(`/api/v1/organisations/${clubId}`).set(fan.auth).expect(200)).body;
    expect(asFan).toMatchObject({ foundingMember: false, membersHidden: true, canManage: false });
    expect(asFan.members.map((m: { userId: string }) => m.userId)).toEqual([creator.id]);
    const asCreator = (await t.api().get(`/api/v1/organisations/${clubId}`).set(creator.auth).expect(200)).body;
    expect(asCreator).toMatchObject({ membersHidden: false, canManage: true });
    expect(asCreator.members).toHaveLength(4);
    expect(asCreator.members.filter((m: { founding: boolean }) => m.founding)).toHaveLength(2);
    expect(JSON.stringify(asCreator)).not.toContain(fan.email);

    // Members-only challenges reach club members.
    const template = (await t.api().post(`/api/v1/organisations/${clubId}/templates`).set(creator.auth).send({ title: 'Rita week', objective: { kind: 'active_days', target: 3 } }).expect(201)).body;
    const startsOn = new Date().toISOString().slice(0, 10);
    const challenge = (await t.api().post(`/api/v1/organisations/${clubId}/templates/${template.id}/launch`).set(creator.auth).send({ startsOn, durationDays: 7 }).expect(201)).body;
    const outsider = await createAthlete(t, 'Outsider');
    await t.api().post(`/api/v1/challenges/${challenge.id}/join`).set(outsider.auth).expect(404);
    await t.api().post(`/api/v1/challenges/${challenge.id}/join`).set(fan.auth).expect((res) => expect(res.status).toBeLessThan(300));
  });

  it('refuses people the creator blocked, and closes when the code is turned off', async () => {
    const blocked = await createAthlete(t, 'Blocked Fan');
    await t.api().post('/api/v1/safety/block').set(creator.auth).send({ userId: blocked.id }).expect((res) => expect(res.status).toBeLessThan(300));
    await t.api().post('/api/v1/organisations/join').set(blocked.auth).send({ code: 'RITA' }).expect(404);

    await t.api().patch(`/api/v1/admin/creators/${creatorId}`).set(admin.auth).send({ active: false }).expect(200);
    const late = await createAthlete(t, 'Late Fan');
    await t.api().post('/api/v1/organisations/join').set(late.auth).send({ code: 'RITA' }).expect(404);
    // Existing members keep their club.
    expect((await t.api().get(`/api/v1/organisations/${clubId}`).set(creator.auth).expect(200)).body.creator.active).toBe(false);
  });
});
