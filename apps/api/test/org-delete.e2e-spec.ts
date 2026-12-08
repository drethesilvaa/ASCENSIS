import { createAthlete, createTestApp, grantPlan, makeAdmin, type Athlete, type TestApp } from './helpers.js';

describe('deleting organisations and pausing them globally', () => {
  let t: TestApp;
  let admin: Athlete;
  let owner: Athlete;
  let member: Athlete;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await makeAdmin(t, 'Org Staff');
    owner = await createAthlete(t, 'Org Owner');
    member = await createAthlete(t, 'Org Member');
    await grantPlan(t, owner, ['organisations']);
  });
  afterAll(() => t.close());

  const create = async (name: string) => (await t.api().post('/api/v1/organisations').set(owner.auth).send({ name }).expect(201)).body.organisation.id as string;

  it('lets only the owner delete, and removes its members', async () => {
    const id = await create('Doomed Club');
    await t.prisma.organisationMember.create({ data: { organisationId: id, userId: member.id, role: 'member' } });
    await t.api().delete(`/api/v1/organisations/${id}`).set(member.auth).expect(403);
    const stranger = await createAthlete(t, 'Stranger');
    await t.api().delete(`/api/v1/organisations/${id}`).set(stranger.auth).expect(404);
    await t.api().delete(`/api/v1/organisations/${id}`).set(owner.auth).expect(204);
    expect(await t.prisma.organisation.count({ where: { id } })).toBe(0);
    expect(await t.prisma.organisationMember.count({ where: { organisationId: id } })).toBe(0);
    await t.api().delete(`/api/v1/organisations/${id}`).set(owner.auth).expect(404);
  });

  it('lets staff list and delete any organisation, and nobody else', async () => {
    const id = await create('Staff Target');
    await t.api().get('/api/v1/staff/organisations').set(owner.auth).expect(403);
    await t.api().delete(`/api/v1/staff/organisations/${id}`).set(owner.auth).expect(403);
    const list = (await t.api().get('/api/v1/staff/organisations?q=staff%20target').set(admin.auth).expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id, name: 'Staff Target', members: 1 });
    await t.api().delete(`/api/v1/staff/organisations/${id}`).set(admin.auth).expect(204);
    await t.api().delete(`/api/v1/staff/organisations/${id}`).set(admin.auth).expect(404);
  });

  it('pauses organisations and coaching for athletes but not staff', async () => {
    for (const key of ['organisations', 'coach']) await t.api().put(`/api/v1/admin/features/${key}`).set(admin.auth).send({ enabled: false }).expect(200);
    await t.api().get('/api/v1/organisations/mine').set(owner.auth).expect(503);
    await t.api().get('/api/v1/organisations/mine').set(admin.auth).expect(200);
    for (const key of ['organisations', 'coach']) await t.api().put(`/api/v1/admin/features/${key}`).set(admin.auth).send({ enabled: true }).expect(200);
    await t.api().get('/api/v1/organisations/mine').set(owner.auth).expect(200);
  });
});
