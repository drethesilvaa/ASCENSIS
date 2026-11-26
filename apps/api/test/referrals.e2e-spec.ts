import { createHash } from 'node:crypto';
import { createTestApp, makeAdmin, registerAthlete, resetData, type TestApp } from './helpers.js';

describe('creator codes', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(() => t.close());

  const signUp = (email: string, referralCode?: string) =>
    t.api().post('/api/v1/auth/register').send({ email, password: 'a-long-enough-password', displayName: 'Follower', referralCode });

  it('counts sign-ups with a creator code and shows them on the private report', async () => {
    const admin = await makeAdmin(t, 'Staff');
    const created = await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: ' maria ', name: 'Maria Runs' }).expect(201);
    expect(created.body).toMatchObject({ code: 'MARIA', name: 'Maria Runs', active: true });
    const reportPath = new URL(created.body.reportUrl).pathname;
    expect(await t.prisma.influencer.count({ where: { reportTokenHash: reportPath.split('/').pop() } })).toBe(0); // stored hashed

    await t.api().get('/api/v1/creators/codes/maria').expect(200).expect(({ body }) => expect(body).toEqual({ valid: true, code: 'MARIA', name: 'Maria Runs', club: null }));
    await t.api().get('/api/v1/creators/codes/nobody').expect(200).expect(({ body }) => expect(body.valid).toBe(false));

    const follower = await signUp('follower1@example.test', 'Maria').expect(201);
    await signUp('follower2@example.test', 'MARIA').expect(201);
    await signUp('organic@example.test').expect(201);
    await signUp('blank@example.test', '').expect(201);
    const typo = await signUp('typo@example.test', 'MARIAA').expect(400);
    expect(typo.body.code).toBe('REFERRAL_CODE_NOT_FOUND');
    expect(await t.prisma.user.count({ where: { email: 'typo@example.test' } })).toBe(0);

    // What verifying the email records on the referral (the full flow is tested below).
    await t.prisma.referral.updateMany({ where: { userId: follower.body.user.id }, data: { verifiedAt: new Date() } });
    const list = await t.api().get('/api/v1/admin/creators').set(admin.auth).expect(200);
    expect(list.body[0].stats).toMatchObject({ signups: 2, signupsLast30Days: 2, verified: 1, payingNow: 0 });
    expect(list.body[0].stats.weekly).toHaveLength(8);
    expect(list.body[0].stats.weekly.at(-1).signups).toBe(2);

    const page = await t.api().get(reportPath).expect(200);
    expect(page.text).toContain('Maria Runs');
    expect(page.text).not.toContain('follower1@example.test');
    expect(page.headers['cache-control']).toBe('no-store');
    await t.api().get('/api/v1/creators/report/not-a-real-token-but-long-enough').expect(404);

    // A new link replaces the old one.
    const rotated = await t.api().post(`/api/v1/admin/creators/${created.body.id}/report-link`).set(admin.auth).expect(200);
    await t.api().get(reportPath).expect(404);
    await t.api().get(new URL(rotated.body.reportUrl).pathname).expect(200);

    // A turned-off code is refused for new sign-ups, and past ones still count.
    await t.api().patch(`/api/v1/admin/creators/${created.body.id}`).set(admin.auth).send({ active: false }).expect(200);
    await signUp('late@example.test', 'MARIA').expect(400);
    const after = await t.api().get('/api/v1/admin/creators').set(admin.auth).expect(200);
    expect(after.body[0].stats.signups).toBe(2);
  });

  it('lets an account add a code once, within the first week', async () => {
    const admin = await makeAdmin(t, 'Staff Two');
    await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: 'JOAO', name: 'Joao Lifts' }).expect(201);
    await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: 'joao', name: 'Duplicate' }).expect(409);

    const a = await registerAthlete(t, 'Late Adder');
    await t.api().get('/api/v1/me/referral').set(a.auth).expect(200).expect(({ body }) => expect(body).toMatchObject({ code: null, canAdd: true }));
    await t.api().post('/api/v1/me/referral').set(a.auth).send({ code: 'nope' }).expect(400);
    await t.api().post('/api/v1/me/referral').set(a.auth).send({ code: 'joao' }).expect(201);
    await t.api().post('/api/v1/me/referral').set(a.auth).send({ code: 'JOAO' }).expect(409);
    await t.api().get('/api/v1/me/referral').set(a.auth).expect(200).expect(({ body }) => expect(body).toMatchObject({ code: 'JOAO', canAdd: false }));

    const old = await registerAthlete(t, 'Old Account');
    await t.prisma.user.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) } });
    await t.api().post('/api/v1/me/referral').set(old.auth).send({ code: 'JOAO' }).expect(403);
  });

  it('keeps the credit when a referred account is deleted, including what they paid', async () => {
    const admin = await makeAdmin(t, 'Staff Three');
    const creator = await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: 'ANA', name: 'Ana Swims' }).expect(201);
    const stats = async () => (await t.api().get('/api/v1/admin/creators').set(admin.auth).expect(200)).body.find((c: { code: string }) => c.code === 'ANA').stats;

    const payer = await signUp('payer@example.test', 'ANA').expect(201);
    const userId = payer.body.user.id as string;
    // Verify through the real flow: the milestone is written on the referral as it happens.
    const raw = 'a-verification-token-for-the-payer-account';
    await t.prisma.emailVerificationToken.create({ data: { userId, tokenHash: createHash('sha256').update(raw).digest('hex'), expiresAt: new Date(Date.now() + 60_000) } });
    await t.api().post('/api/v1/auth/verify-email').send({ token: raw }).expect(204);
    // A store purchase (what the purchase webhook will record).
    await t.prisma.entitlement.create({ data: { userId, feature: 'coach', source: 'store', expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) } });
    await t.prisma.referral.updateMany({ where: { userId }, data: { firstPaidAt: new Date() } });
    expect(await stats()).toMatchObject({ signups: 1, verified: 1, paidEver: 1, payingNow: 1, deleted: 0 });

    const login = await t.api().post('/api/v1/auth/login').send({ email: 'payer@example.test', password: 'a-long-enough-password' }).expect(200);
    await t.api().delete('/api/v1/me').set({ Authorization: `Bearer ${login.body.accessToken}` }).send({ password: 'a-long-enough-password' }).expect(204);

    expect(await t.prisma.user.findUnique({ where: { id: userId } })).toBeNull();
    const row = await t.prisma.referral.findFirstOrThrow({ where: { influencerId: creator.body.id } });
    expect(row).toMatchObject({ userId: null, accountDeletedAt: expect.any(Date), verifiedAt: expect.any(Date), firstPaidAt: expect.any(Date) });
    // Still a sign-up and a paying customer for the creator; no longer a live subscriber.
    expect(await stats()).toMatchObject({ signups: 1, verified: 1, paidEver: 1, payingNow: 0, deleted: 1 });
  });

  it('counts an account as payable 30 days after setup, once, unless it was deleted first', async () => {
    const admin = await makeAdmin(t, 'Staff Payable');
    const creator = (await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: 'PAY', name: 'Pay Check' }).expect(201)).body;
    const stats = async () => (await t.api().get('/api/v1/admin/creators').set(admin.auth).expect(200)).body.find((c: { code: string }) => c.code === 'PAY').stats;
    const DAY = 24 * 60 * 60 * 1000;
    const ago = (days: number) => new Date(Date.now() - days * DAY);
    const ids: string[] = [];
    for (const email of ['kept@example.test', 'recent@example.test', 'throwaway@example.test', 'never@example.test']) ids.push((await signUp(email, 'PAY').expect(201)).body.user.id);
    const [kept, recent, throwaway] = ids;
    await t.prisma.referral.updateMany({ where: { userId: kept }, data: { setUpAt: ago(45) } });
    await t.prisma.referral.updateMany({ where: { userId: recent }, data: { setUpAt: ago(10) } });
    // Set up, then deleted 5 days later: never payable.
    await t.prisma.referral.updateMany({ where: { userId: throwaway }, data: { setUpAt: ago(45), accountDeletedAt: ago(40) } });

    const s = await stats();
    expect(s.payable).toHaveLength(6);
    expect(s.payable[0].month).toBe(new Date().toISOString().slice(0, 7));
    const dueMonth = new Date(ago(45).getTime() + 30 * DAY).toISOString().slice(0, 7);
    expect(s.payable.find((m: { month: string }) => m.month === dueMonth).count).toBe(1);
    expect(s.payable.reduce((n: number, m: { count: number }) => n + m.count, 0)).toBe(1);
    expect(s.payableOnHold).toBe(1);

    const page = await t.api().get(new URL(creator.reportUrl).pathname).expect(200);
    expect(page.text).toContain('Counted for payout');
    // Portuguese by browser language or by ?lang=pt (the page links to the other language).
    const pt = await t.api().get(new URL(creator.reportUrl).pathname).set('Accept-Language', 'pt-PT,pt;q=0.9').expect(200);
    expect(pt.text).toContain('<html lang="pt-PT">');
    expect(pt.text).toContain('Contam para pagamento');
    expect(pt.text).toContain('href="?lang=en"');
    const byQuery = await t.api().get(`${new URL(creator.reportUrl).pathname}?lang=pt`).expect(200);
    expect(byQuery.text).toContain('Registos por semana');
    const missing = await t.api().get('/api/v1/creators/report/not-a-real-token-but-long-enough?lang=pt').expect(404);
    expect(missing.text).toContain('Relatório não encontrado');
  });

  it('sends store-link taps to the right store with the creator tag, and counts them', async () => {
    const admin = await makeAdmin(t, 'Staff Four');
    const creator = (await t.api().post('/api/v1/admin/creators').set(admin.auth).send({ code: 'LEO', name: 'Leo Rides' }).expect(201)).body;
    const path = new URL(creator.storeLink).pathname;
    expect(path).toBe('/api/v1/r/leo');

    const android = await t.api().get(path).set('User-Agent', 'Mozilla/5.0 (Linux; Android 14; Pixel 8)').expect(302);
    const play = new URL(String(android.headers.location));
    expect(play.host).toBe('play.google.com');
    expect(new URLSearchParams(play.searchParams.get('referrer') ?? '').get('utm_campaign')).toBe('LEO');

    // No App Store ID configured in tests: iPhones get the page with the code to enter.
    const iphone = await t.api().get(path).set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)').expect(200);
    expect(iphone.text).toContain('LEO');
    // A link preview (not counted as a tap), in Portuguese.
    const iphonePt = await t.api().get(path).set('User-Agent', 'WhatsApp/2.24 iPhone').set('Accept-Language', 'pt-PT').expect(200);
    expect(iphonePt.text).toContain('introduz o código de criador <b>LEO</b>');
    await t.api().get(path).set('User-Agent', 'WhatsApp/2.24 A').expect(200);
    await t.api().get('/api/v1/r/unknown').set('User-Agent', 'Mozilla/5.0 (Linux; Android 14)').expect(302);

    const stats = (await t.api().get('/api/v1/admin/creators').set(admin.auth).expect(200)).body.find((c: { code: string }) => c.code === 'LEO');
    expect(stats.storeLink).toBe(creator.storeLink);
    expect(stats.stats.linkTaps).toEqual({ ios: 0, android: 1, web: 1 });
  });

  it('keeps creator management to staff', async () => {
    const a = await registerAthlete(t, 'Regular');
    await t.api().get('/api/v1/admin/creators').set(a.auth).expect(403);
    await t.api().post('/api/v1/admin/creators').set(a.auth).send({ code: 'SNEAKY', name: 'Sneaky' }).expect(403);
  });
});
