import { createAthlete, createTestApp, grantPlan, type Athlete, type TestApp } from './helpers.js';

describe('organisations', () => {
  let t: TestApp;
  let owner: Athlete;
  let member: Athlete;

  beforeAll(async () => {
    t = await createTestApp();
    owner = await grantPlan(t, await createAthlete(t, 'OrganisationOwner'), ['organisations']);
    member = await createAthlete(t, 'OrganisationMember');
  });
  afterAll(() => t.close());

  it('creates an organisation, launches a template, and exposes anonymous totals to members', async () => {
    const organisation = (await t.api().post('/api/v1/organisations').set(owner.auth).send({ name: 'North Star Club' }).expect(201)).body.organisation;
    const invitation = (await t.api().post(`/api/v1/organisations/${organisation.id}/members`).set(owner.auth).send({ userId: member.id }).expect(201)).body;
    await t.api().post(`/api/v1/organisations/${organisation.id}/members`).set(owner.auth).send({ userId: member.id }).expect(409);
    const pending = (await t.api().get('/api/v1/organisations/invitations').set(member.auth).expect(200)).body;
    expect(pending).toHaveLength(1);
    await t.api().post(`/api/v1/organisations/invitations/${invitation.id}/accept`).set(member.auth).expect(201);
    expect((await t.api().get('/api/v1/organisations/invitations').set(member.auth).expect(200)).body).toHaveLength(0);
    const template = (await t.api().post(`/api/v1/organisations/${organisation.id}/templates`).set(owner.auth).send({ title: 'Three active days', objective: { kind: 'active_days', target: 3 }, rewardXp: 30 }).expect(201)).body;
    const startsOn = new Date().toISOString().slice(0, 10);
    const challenge = (await t.api().post(`/api/v1/organisations/${organisation.id}/templates/${template.id}/launch`).set(owner.auth).send({ startsOn, durationDays: 30 }).expect(201)).body;
    expect(challenge).toMatchObject({ organisationId: organisation.id, scope: 'organisation', title: 'Three active days' });
    const totals = (await t.api().get(`/api/v1/organisations/${organisation.id}/totals`).set(member.auth).expect(200)).body;
    expect(totals).toMatchObject({ members: 2, challenges: 1, participants: 0, totalProgress: 0, anonymous: true });
  });

  it('only organisers can export the roster', async () => {
    const organisation = (await t.api().get('/api/v1/organisations/mine').set(owner.auth).expect(200)).body[0].organisation;
    await t.api().get(`/api/v1/organisations/${organisation.id}/roster.csv`).set(member.auth).expect(403);
    const roster = await t.api().get(`/api/v1/organisations/${organisation.id}/roster.csv`).set(owner.auth).expect(200);
    expect(roster.headers['content-type']).toContain('text/csv');
    expect(roster.text).toContain('user_id,display_name,role,joined_at');
    expect(roster.text).not.toContain(owner.email);
  });

  it('shows an organisation to its members, and lets members leave and organisers retire templates', async () => {
    const organisation = (await t.api().get('/api/v1/organisations/mine').set(owner.auth).expect(200)).body[0].organisation;
    const outsider = await createAthlete(t, 'Outsider');
    await t.api().get(`/api/v1/organisations/${organisation.id}`).set(outsider.auth).expect(404);

    const asOwner = (await t.api().get(`/api/v1/organisations/${organisation.id}`).set(owner.auth).expect(200)).body;
    expect(asOwner).toMatchObject({ myRole: 'organiser', isOwner: true, canManage: true });
    expect(asOwner.members).toHaveLength(2);
    expect(asOwner.members[0].player.name).toBeTruthy();
    expect(JSON.stringify(asOwner)).not.toContain(member.email);
    expect(asOwner.challenges[0]).toMatchObject({ title: 'Three active days', participants: 0 });

    const asMember = (await t.api().get(`/api/v1/organisations/${organisation.id}`).set(member.auth).expect(200)).body;
    expect(asMember).toMatchObject({ myRole: 'member', canManage: false, invitations: [] });

    await t.api().delete(`/api/v1/organisations/${organisation.id}/templates/${asOwner.templates[0].id}`).set(member.auth).expect(403);
    await t.api().delete(`/api/v1/organisations/${organisation.id}/templates/${asOwner.templates[0].id}`).set(owner.auth).expect(204);
    await t.api().delete(`/api/v1/organisations/${organisation.id}/members/${owner.id}`).set(owner.auth).expect(409);
    await t.api().delete(`/api/v1/organisations/${organisation.id}/members/${member.id}`).set(member.auth).expect(204);
    await t.api().get(`/api/v1/organisations/${organisation.id}`).set(member.auth).expect(404);
  });
});
