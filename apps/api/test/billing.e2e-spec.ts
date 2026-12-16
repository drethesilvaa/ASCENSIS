import { EntitlementsService } from '../src/modules/billing/entitlements.service.js';
import { createAthlete, createTestApp, makeAdmin, type TestApp } from './helpers.js';

describe('paid features', () => {
  let t: TestApp;
  let enforce: (on: boolean) => void;
  let enforcePro: (on: boolean) => void;
  beforeAll(async () => {
    t = await createTestApp();
    const service = t.app.get(EntitlementsService);
    let on = false;
    let proOn = false;
    vi.spyOn(service, 'enforced', 'get').mockImplementation(() => on);
    vi.spyOn(service, 'proEnforced', 'get').mockImplementation(() => proOn);
    enforce = (value) => { on = value; };
    enforcePro = (value) => { proOn = value; };
  });
  afterEach(() => { enforce(false); enforcePro(false); });
  afterAll(() => t.close());

  it('keeps Coach and new organisations to admins and free grants while the plans are not on sale', async () => {
    const ana = await createAthlete(t, 'Beta');
    const athlete = await createAthlete(t, 'BetaClient');
    const me = (await t.api().get('/api/v1/me/entitlements').set(ana.auth).expect(200)).body;
    expect(me).toMatchObject({ enforced: false, features: { coach: { active: false, source: null, comingSoon: true }, organisations: { active: false, source: null, comingSoon: true } } });
    expect(me.features.challenges).toBeUndefined();
    const blocked = (await t.api().post('/api/v1/organisations').set(ana.auth).send({ name: 'Beta Club' }).expect(402)).body;
    expect(blocked).toMatchObject({ code: 'subscription_required', feature: 'organisations', comingSoon: true });
    await t.api().post('/api/v1/coach/attestations/invite').set(ana.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(402);

    const admin = await makeAdmin(t, 'BetaStaff');
    const staff = (await t.api().get('/api/v1/me/entitlements').set(admin.auth).expect(200)).body;
    expect(staff.features.coach).toMatchObject({ active: true, source: 'staff', comingSoon: false });
    await t.api().post('/api/v1/organisations').set(admin.auth).send({ name: 'Staff Club' }).expect(201);

    // A creator or partner given free access gets in, and keeps their organisation working.
    await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: ana.id, features: ['coach', 'organisations'], note: 'creator' }).expect(201);
    const club = (await t.api().post('/api/v1/organisations').set(ana.auth).send({ name: 'Creator Club' }).expect(201)).body.organisation;
    await t.api().post('/api/v1/coach/attestations/invite').set(ana.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(201);
    // Organisations that already exist keep working even if the grant goes away before the plans are on sale.
    await t.api().delete(`/api/v1/admin/entitlements/comp/${ana.id}/organisations`).set(admin.auth).expect(200);
    await t.api().post(`/api/v1/organisations/${club.id}/members`).set(ana.auth).send({ userId: athlete.id }).expect(201);
  });

  it('keeps challenges with the app: creating one never needs a subscription', async () => {
    enforce(true);
    const ana = await createAthlete(t, 'Challenger');
    // Reaches validation, so no paywall stands in the way.
    await t.api().post('/api/v1/challenges').set(ana.auth).send({}).expect(400);
  });

  it('needs an entitlement for Coach once enforced, and staff can grant and revoke free access', async () => {
    enforce(true);
    const ana = await createAthlete(t, 'Payer');
    const athlete = await createAthlete(t, 'Client');
    const admin = await makeAdmin(t, 'Billing');

    const blocked = (await t.api().post('/api/v1/coach/attestations/invite').set(ana.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(402)).body;
    expect(blocked).toMatchObject({ code: 'subscription_required', feature: 'coach' });
    // Free side stays free: the athlete can still see their coaching.
    await t.api().get('/api/v1/coach/attestations').set(athlete.auth).expect(200);

    await t.api().post('/api/v1/admin/entitlements/comp').set(ana.auth).send({ userId: ana.id, features: ['coach'] }).expect(403);
    await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: ana.id, features: ['challenges'] }).expect(400);
    const granted = (await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: ana.id, features: ['coach'], note: 'tester' }).expect(201)).body;
    expect(granted.features.coach).toMatchObject({ active: true, source: 'comp' });
    expect(granted.features.organisations.active).toBe(false);
    await t.api().post('/api/v1/coach/attestations/invite').set(ana.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(201);

    // Expired grants do not count.
    await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: ana.id, features: ['organisations'], expiresAt: new Date(Date.now() - 60_000).toISOString() }).expect(201);
    await t.api().post('/api/v1/organisations').set(ana.auth).send({ name: 'Expired Club' }).expect(402);

    await t.api().delete(`/api/v1/admin/entitlements/comp/${ana.id}/coach`).set(admin.auth).expect(200);
    await t.api().get('/api/v1/coach/clients').set(ana.auth).expect(402);
    // Admins are never gated.
    await t.api().get('/api/v1/coach/clients').set(admin.auth).expect(200);
  });

  it('charges the organisation owner, never its members or co-organisers', async () => {
    const owner = await createAthlete(t, 'Owner');
    const coOrganiser = await createAthlete(t, 'Helper');
    const member = await createAthlete(t, 'Member');
    const admin = await makeAdmin(t, 'Billing Two');
    await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: owner.id, features: ['organisations'] }).expect(201);

    enforce(true);
    await t.api().post('/api/v1/organisations').set(member.auth).send({ name: 'No Plan Club' }).expect(402);
    const org = (await t.api().post('/api/v1/organisations').set(owner.auth).send({ name: 'Paid Club' }).expect(201)).body.organisation;
    // Members join and use it for free.
    await t.prisma.organisationMember.createMany({ data: [{ organisationId: org.id, userId: coOrganiser.id, role: 'organiser' }, { organisationId: org.id, userId: member.id, role: 'member' }] });
    await t.api().get(`/api/v1/organisations/${org.id}`).set(member.auth).expect(200);
    // A co-organiser runs it on the owner's plan.
    await t.api().get(`/api/v1/organisations/${org.id}/roster.csv`).set(coOrganiser.auth).expect(200);

    // When the owner's plan lapses, organiser tools stop for everyone; the organisation itself stays.
    await t.api().delete(`/api/v1/admin/entitlements/comp/${owner.id}/organisations`).set(admin.auth).expect(200);
    const lapsed = (await t.api().get(`/api/v1/organisations/${org.id}/roster.csv`).set(coOrganiser.auth).expect(402)).body;
    expect(lapsed).toMatchObject({ code: 'subscription_required', feature: 'organisations' });
    await t.api().get(`/api/v1/organisations/${org.id}/roster.csv`).set(owner.auth).expect(402);
    await t.api().get(`/api/v1/organisations/${org.id}`).set(member.auth).expect(200);
  });

  describe('Pro', () => {
    const pro = async (auth: Record<string, string>) => (await t.api().get('/api/v1/me/entitlements').set(auth).expect(200)).body;
    const store = (userId: string, expiresAt: Date | null) =>
      t.prisma.entitlement.upsert({
        where: { userId_feature_source: { userId, feature: 'pro', source: 'store' } },
        create: { userId, feature: 'pro', source: 'store', expiresAt, reference: expiresAt ? 'ascensis.pro.yearly' : 'ascensis.pro.lifetime' },
        update: { expiresAt },
      });

    it('is open to everyone with no limits while PRO_ENFORCED is off', async () => {
      const ana = await createAthlete(t, 'ProOpen');
      const me = await pro(ana.auth);
      expect(me).toMatchObject({ proEnforced: false, freeLimits: null, features: { pro: { active: true, source: 'open', comingSoon: false, lifetime: false } } });
    });

    it('needs a purchase, a grant or a plan once enforced, and shows the free limits', async () => {
      enforcePro(true);
      const ana = await createAthlete(t, 'ProFree');
      const me = await pro(ana.auth);
      expect(me.features.pro).toMatchObject({ active: false, source: null });
      expect(me.freeLimits).toMatchObject({ historyDays: 60, activeRivalries: 2, progressPhotos: 10 });

      await store(ana.id, new Date(Date.now() + 86_400_000));
      expect((await pro(ana.auth)).features.pro).toMatchObject({ active: true, source: 'store', lifetime: false, storeSubscription: true });

      // An ended subscription no longer counts.
      await store(ana.id, new Date(Date.now() - 60_000));
      expect((await pro(ana.auth)).features.pro.active).toBe(false);
    });

    it('treats Lifetime as never ending, ahead of an ended subscription and a comp grant', async () => {
      enforcePro(true);
      const ana = await createAthlete(t, 'ProLifetime');
      const admin = await makeAdmin(t, 'ProStaff');
      await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: ana.id, features: ['pro'], expiresAt: new Date(Date.now() + 86_400_000).toISOString(), note: 'tester' }).expect(201);
      await store(ana.id, null);
      const me = (await pro(ana.auth)).features.pro;
      expect(me).toMatchObject({ active: true, source: 'store', expiresAt: null, lifetime: true, storeSubscription: false });
      // The comp grant expiring changes nothing.
      await t.prisma.entitlement.updateMany({ where: { userId: ana.id, feature: 'pro', source: 'comp' }, data: { expiresAt: new Date(Date.now() - 60_000) } });
      expect((await pro(ana.auth)).features.pro).toMatchObject({ active: true, lifetime: true });
    });

    it('comes with a Coach or Organisations plan, but not to organisation members', async () => {
      enforcePro(true);
      const coach = await createAthlete(t, 'ProCoach');
      const owner = await createAthlete(t, 'ProOwner');
      const member = await createAthlete(t, 'ProMember');
      const admin = await makeAdmin(t, 'ProStaff2');
      await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: coach.id, features: ['coach'] }).expect(201);
      await t.api().post('/api/v1/admin/entitlements/comp').set(admin.auth).send({ userId: owner.id, features: ['organisations'] }).expect(201);
      expect((await pro(coach.auth)).features.pro).toMatchObject({ active: true, source: 'plan' });
      expect((await pro(owner.auth)).features.pro).toMatchObject({ active: true, source: 'plan' });
      const org = (await t.api().post('/api/v1/organisations').set(owner.auth).send({ name: 'Pro Club' }).expect(201)).body.organisation;
      await t.prisma.organisationMember.create({ data: { organisationId: org.id, userId: member.id, role: 'member' } });
      expect((await pro(member.auth)).features.pro.active).toBe(false);
    });

    it('shows the Founder\'s Lifetime end only while the offer runs', async () => {
      const service = t.app.get(EntitlementsService);
      const until = new Date(Date.now() + 30 * 86_400_000).toISOString();
      const spy = vi.spyOn(service, 'founderLifetimeUntil', 'get').mockReturnValue(until);
      const ana = await createAthlete(t, 'ProFounder');
      expect((await pro(ana.auth)).founderLifetimeUntil).toBe(until);
      spy.mockRestore();
    });
  });
});
