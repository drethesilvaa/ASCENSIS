import { EntitlementsService } from '../src/modules/billing/entitlements.service.js';
import { createAthlete, createTestApp, type TestApp } from './helpers.js';

const SECRET = 'Bearer test-revenuecat-webhook-secret';
const DAY = 86_400_000;

describe('RevenueCat subscriptions', () => {
  let t: TestApp;
  /** What the fake RevenueCat API answers, per App User ID. */
  let subscribers: Record<string, Record<string, { expires_date: string | null; grace_period_expires_date?: string | null; product_identifier: string }>>;
  let lookups: string[];

  beforeAll(async () => {
    t = await createTestApp();
    vi.spyOn(t.app.get(EntitlementsService), 'enforced', 'get').mockReturnValue(true);
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith('https://revenuecat.example.test/')) return realFetch(input, init);
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sk_test_revenuecat_secret_key');
      const id = decodeURIComponent(url.split('/subscribers/')[1] ?? '');
      lookups.push(id);
      return new Response(JSON.stringify({ subscriber: { entitlements: subscribers[id] ?? {} } }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
  });
  beforeEach(() => { subscribers = {}; lookups = []; });
  afterAll(async () => { vi.restoreAllMocks(); await t.close(); });

  const hook = (event: Record<string, unknown>, auth = SECRET) =>
    t.api().post('/api/v1/billing/revenuecat/webhook').set('Authorization', auth).send({ api_version: '1.0', event });

  it('rejects webhooks without the shared secret', async () => {
    await t.api().post('/api/v1/billing/revenuecat/webhook').send({ event: { type: 'TEST' } }).expect(401);
    await hook({ type: 'TEST' }, 'Bearer wrong').expect(401);
    await hook({ type: 'TEST' }).expect(200);
    expect(lookups).toEqual([]);
  });

  it('grants a purchase, keeps it through a cancellation and ends it on a refund', async () => {
    const coach = await createAthlete(t, 'Subscriber');
    const athlete = await createAthlete(t, 'Coached');
    const inAMonth = new Date(Date.now() + 30 * DAY).toISOString();

    await t.api().get('/api/v1/coach/clients').set(coach.auth).expect(402);

    subscribers[coach.id] = { coach: { expires_date: inAMonth, product_identifier: 'ascensis.coach.monthly' } };
    await hook({ id: 'e1', type: 'INITIAL_PURCHASE', app_user_id: coach.id, period_type: 'TRIAL' }).expect(200);
    const me = (await t.api().get('/api/v1/me/entitlements').set(coach.auth).expect(200)).body;
    expect(me.features.coach).toMatchObject({ active: true, source: 'store', expiresAt: inAMonth });
    expect(me.features.organisations.active).toBe(false);
    await t.api().get('/api/v1/coach/clients').set(coach.auth).expect(200);
    await t.api().post('/api/v1/coach/attestations/invite').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'running' }).expect(201);

    // Cancelling keeps access until the period ends: RevenueCat still reports the entitlement.
    await hook({ id: 'e2', type: 'CANCELLATION', app_user_id: coach.id }).expect(200);
    await t.api().get('/api/v1/coach/clients').set(coach.auth).expect(200);

    // Refunded: RevenueCat drops the entitlement, so access ends now.
    subscribers[coach.id] = {};
    await hook({ id: 'e3', type: 'CANCELLATION', app_user_id: coach.id }).expect(200);
    await t.api().get('/api/v1/coach/clients').set(coach.auth).expect(402);
  });

  it('keeps access during a billing grace period', async () => {
    const owner = await createAthlete(t, 'Grace');
    subscribers[owner.id] = { organisations: { expires_date: new Date(Date.now() - DAY).toISOString(), grace_period_expires_date: new Date(Date.now() + 6 * DAY).toISOString(), product_identifier: 'ascensis.organisations.monthly' } };
    await hook({ id: 'e4', type: 'BILLING_ISSUE', app_user_id: owner.id }).expect(200);
    await t.api().post('/api/v1/organisations').set(owner.auth).send({ name: 'Grace Club' }).expect(201);
  });

  it('lets the app refresh right after a purchase, before the webhook', async () => {
    const owner = await createAthlete(t, 'Buyer');
    await t.api().post('/api/v1/organisations').set(owner.auth).send({ name: 'Too Early' }).expect(402);
    subscribers[owner.id] = { organisations: { expires_date: new Date(Date.now() + 365 * DAY).toISOString(), product_identifier: 'ascensis.organisations.yearly' } };
    const refreshed = (await t.api().post('/api/v1/me/entitlements/refresh').set(owner.auth).expect(200)).body;
    expect(refreshed.features.organisations).toMatchObject({ active: true, source: 'store' });
    expect(lookups).toEqual([owner.id]);
    await t.api().post('/api/v1/organisations').set(owner.auth).send({ name: 'Paid Club' }).expect(201);
  });

  it('moves access on a transfer and ignores ids that are not accounts', async () => {
    const from = await createAthlete(t, 'Old');
    const to = await createAthlete(t, 'New');
    subscribers[from.id] = { coach: { expires_date: new Date(Date.now() + 30 * DAY).toISOString(), product_identifier: 'ascensis.coach.monthly' } };
    await hook({ id: 'e5', type: 'INITIAL_PURCHASE', app_user_id: from.id, period_type: 'NORMAL' }).expect(200);

    subscribers[to.id] = subscribers[from.id] ?? {};
    subscribers[from.id] = {};
    await hook({ id: 'e6', type: 'TRANSFER', transferred_from: [from.id, '$RCAnonymousID:abc'], transferred_to: [to.id] }).expect(200);
    expect(lookups).not.toContain('$RCAnonymousID:abc');
    await t.api().get('/api/v1/coach/clients').set(from.auth).expect(402);
    await t.api().get('/api/v1/coach/clients').set(to.auth).expect(200);
  });

  it("counts a creator's follower as paid only when money moves, not at a free trial", async () => {
    const signUp = await t.api().post('/api/v1/auth/register').send({ email: `rc-${Date.now()}@example.test`, password: 'a-long-enough-password', displayName: 'Follower' }).expect(201);
    const userId: string = signUp.body.user.id;
    const influencer = await t.prisma.influencer.create({ data: { code: `RC${Date.now().toString(36).toUpperCase()}`.slice(0, 12), name: 'Creator', reportTokenHash: `rc-test-${Date.now()}` } });
    await t.prisma.referral.create({ data: { userId, influencerId: influencer.id, accountCreatedAt: new Date() } });
    subscribers[userId] = { coach: { expires_date: new Date(Date.now() + 7 * DAY).toISOString(), product_identifier: 'ascensis.coach.monthly' } };

    await hook({ id: 'e7', type: 'INITIAL_PURCHASE', app_user_id: userId, period_type: 'TRIAL' }).expect(200);
    expect((await t.prisma.referral.findFirstOrThrow({ where: { userId } })).firstPaidAt).toBeNull();
    await hook({ id: 'e8', type: 'RENEWAL', app_user_id: userId, period_type: 'NORMAL' }).expect(200);
    expect((await t.prisma.referral.findFirstOrThrow({ where: { userId } })).firstPaidAt).not.toBeNull();
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: userId } })).firstPaidAt).not.toBeNull();
  });

  it('a code added during a free trial is not a payment; one added after paying is', async () => {
    const code = `LATE${Date.now().toString(36).toUpperCase()}`.slice(0, 12);
    await t.prisma.influencer.create({ data: { code, name: 'Creator', reportTokenHash: `late-test-${Date.now()}` } });
    for (const [name, period, paid] of [['Trialist', 'TRIAL', false], ['Payer', 'NORMAL', true]] as const) {
      const a = await createAthlete(t, name);
      subscribers[a.id] = { coach: { expires_date: new Date(Date.now() + 7 * DAY).toISOString(), product_identifier: 'ascensis.coach.monthly' } };
      await hook({ id: `late-${name}`, type: 'INITIAL_PURCHASE', app_user_id: a.id, period_type: period }).expect(200);
      await t.api().post('/api/v1/me/referral').set(a.auth).send({ code }).expect(201);
      expect(!!(await t.prisma.referral.findFirstOrThrow({ where: { userId: a.id } })).firstPaidAt).toBe(paid);
    }
  });
});
