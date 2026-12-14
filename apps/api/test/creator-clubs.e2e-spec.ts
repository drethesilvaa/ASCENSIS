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

    // An address nobody has proved is theirs gets no club.
    await t.prisma.user.update({ where: { id: creator.id }, data: { emailVerifiedAt: null } });
    await t.api().post(`/api/v1/admin/creators/${creatorId}/club`).set(admin.auth).send({ email: creator.email }).expect(409);
    await t.prisma.user.update({ where: { id: creator.id }, data: { emailVerifiedAt: new Date() } });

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

  const onboard = (a: Athlete, birthYear: number) => t.api().post('/api/v1/me/onboarding').set(a.auth).send({ birthYear, disciplines: [] }).expect((res) => expect(res.status, JSON.stringify(res.body)).toBe(201));
  const memberships = (userId: string) => t.prisma.organisationMember.count({ where: { userId, organisationId: clubId } });

  it('gives the creator character names, never account names', async () => {
    const fan = await createAthlete(t, 'Roster Realname');
    // The test above turned the code off.
    await t.api().patch(`/api/v1/admin/creators/${creatorId}`).set(admin.auth).send({ active: true }).expect(200);
    await t.prisma.character.update({ where: { userId: fan.id }, data: { name: 'Shadowfox' } });
    await t.api().post('/api/v1/organisations/join').set(fan.auth).send({ code: 'RITA' }).expect(200);
    const roster = (await t.api().get(`/api/v1/organisations/${clubId}/roster.csv`).set(creator.auth).expect(200)).text;
    expect(roster).toContain('Shadowfox');
    expect(roster).not.toContain('Roster Realname');
  });

  it('hides members from each other in club challenges, but not from the creator', async () => {
    const [one, two, shown] = [await createAthlete(t, 'Hidden One'), await createAthlete(t, 'Hidden Two'), await createAthlete(t, 'Shown Three')];
    for (const a of [one, two]) await t.api().post('/api/v1/organisations/join').set(a.auth).send({ code: 'RITA' }).expect(200);
    await t.api().post('/api/v1/organisations/join').set(shown.auth).send({ code: 'RITA', showOnLeaderboard: true }).expect(200);
    const today = new Date().toISOString().slice(0, 10);
    const challenge = await t.prisma.challenge.create({ data: { scope: 'organisation', title: 'Club week', objective: { kind: 'activity_count', target: 3 }, creatorId: creator.id, organisationId: clubId, startsOn: today, endsOn: '2999-01-01', rewardXp: 0 } });
    for (const a of [one, two, shown]) await t.api().post(`/api/v1/challenges/${challenge.id}/join`).set(a.auth).expect(200);

    type Row = { isMe: boolean; hidden: boolean; player: { userId: string; name: string } };
    const seen = (await t.api().get(`/api/v1/challenges/${challenge.id}`).set(one.auth).expect(200)).body.standings as Row[];
    expect(seen).toHaveLength(3);
    expect(seen.filter((s) => s.hidden).map((s) => s.player.name)).toEqual(['Club member']);
    expect(JSON.stringify(seen)).not.toContain(two.id);
    expect(seen.map((s) => s.player.userId)).toEqual(expect.arrayContaining([one.id, shown.id]));

    const asCreator = (await t.api().get(`/api/v1/challenges/${challenge.id}`).set(creator.auth).expect(200)).body.standings as Row[];
    expect(asCreator.map((s) => s.player.userId)).toEqual(expect.arrayContaining([one.id, two.id, shown.id]));
  });

  it('removes a member on a block, from either side', async () => {
    for (const fanBlocks of [false, true]) {
      const fan = await createAthlete(t, fanBlocks ? 'Blocking Fan' : 'Blocked Fan');
      await t.api().post('/api/v1/organisations/join').set(fan.auth).send({ code: 'RITA' }).expect(200);
      const [from, to] = fanBlocks ? [fan, creator] : [creator, fan];
      await t.api().post('/api/v1/safety/block').set(from.auth).send({ userId: to.id }).expect(204);
      expect(await memberships(fan.id)).toBe(0);
      await t.api().get(`/api/v1/organisations/${clubId}/posts`).set(fan.auth).expect(404);
    }
  });

  it('takes a minor out of a club that hides from minors once their age is known', async () => {
    const year = new Date().getUTCFullYear();
    await t.prisma.profile.update({ where: { userId: creator.id }, data: { birthYear: year - 30, hideFromMinors: true } });
    const minor = await signUpWith('Minor', { referralCode: 'RITA', joinCreatorClub: true });
    const adult = await signUpWith('Adult', { referralCode: 'RITA', joinCreatorClub: true });
    await onboard(minor, year - 14);
    await onboard(adult, year - 25);
    expect(await memberships(minor.id)).toBe(0);
    expect(await memberships(adult.id)).toBe(1);
    await t.prisma.profile.update({ where: { userId: creator.id }, data: { hideFromMinors: false } });
  });
});
