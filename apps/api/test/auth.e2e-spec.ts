import { createHash } from 'node:crypto';
import { createTestApp, registerAthlete, registerUnverified, resetData, type TestApp } from './helpers.js';

describe('authentication', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(() => t.close());

  it('registers, normalises the email and never returns the password hash', async () => {
    const res = await t.api().post('/api/v1/auth/register').send({ email: '  Mixed.Case@Example.TEST ', password: 'a-long-enough-password', displayName: 'Ysolde' }).expect(201);
    expect(res.body.verificationEmailSent).toBe(false);
    expect(res.body.user).toMatchObject({ email: 'mixed.case@example.test', role: 'USER', onboarded: false, hasCharacter: false, emailVerified: false });
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
    const stored = await t.prisma.user.findUniqueOrThrow({ where: { email: 'mixed.case@example.test' } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await t.prisma.emailVerificationToken.count({ where: { userId: stored.id, consumedAt: null } })).toBe(1);
  });

  it('creates reset requests without revealing whether an email exists', async () => {
    const a = await registerAthlete(t, 'Reset');
    await t.api().post('/api/v1/auth/request-password-reset').send({ email: a.email }).expect(204);
    await t.api().post('/api/v1/auth/request-password-reset').send({ email: 'unknown@example.test' }).expect(204);
    // The token is issued off the response path, so wait for it.
    await vi.waitFor(async () => expect(await t.prisma.passwordResetToken.count({ where: { userId: a.id, consumedAt: null } })).toBe(1));
    await t.api().post('/api/v1/auth/reset-password').send({ token: 'invalid-reset-token-that-is-long-enough', password: 'another-long-password' }).expect(401);
  });

  it('rejects invalid verification tokens and supports a resend', async () => {
    const a = await registerUnverified(t, 'Verify');
    await t.api().post('/api/v1/auth/verify-email').send({ token: 'invalid-verification-token-that-is-long-enough' }).expect(401);
    const before = await t.prisma.emailVerificationToken.count({ where: { userId: a.id } });
    // Email delivery is off in tests, so the app is told the email did not go out.
    const resent = await t.api().post('/api/v1/auth/resend-verification').set(a.auth).expect(200);
    expect(resent.body).toEqual({ sent: false, alreadyVerified: false });
    expect(await t.prisma.emailVerificationToken.count({ where: { userId: a.id } })).toBe(before + 1);
  });

  it('serves https link pages that open the app, and can verify an email in the browser', async () => {
    const a = await registerUnverified(t, 'Links');
    const token = 'link-page-token-that-is-long-enough_123';
    await t.prisma.emailVerificationToken.create({ data: { userId: a.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 60_000) } });

    // Opening the page never uses the token up (mail scanners prefetch links).
    const page = await t.api().get(`/api/v1/links/verify-email?token=${token}`).expect(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.text).toContain(`ascensis://verify-email?token=${token}`);
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: a.id } })).emailVerifiedAt).toBeNull();

    const done = await t.api().post('/api/v1/links/verify-email').type('form').send({ token }).expect(200);
    expect(done.text).toContain('Your email is verified');
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: a.id } })).emailVerifiedAt).not.toBeNull();
    // Opening the same link again (the page auto-opens the app, then the person taps too) still says verified.
    expect((await t.api().post('/api/v1/links/verify-email').type('form').send({ token }).expect(200)).text).toContain('Your email is verified');
    await t.api().post('/api/v1/auth/verify-email').send({ token }).expect(204);

    const reset = await t.api().get(`/api/v1/links/reset-password?token=${token}`).expect(200);
    expect(reset.text).toContain(`ascensis://reset-password?token=${token}`);
    await t.api().get('/api/v1/links/somewhere-else?token=' + token).expect(404);
    await t.api().get('/api/v1/links/reset-password?token=%3Cscript%3E').expect(404);
  });

  it('serves the email emblem to anyone, loadable from webmail', async () => {
    const logo = await t.api().get('/api/v1/brand/email-logo.png').expect(200);
    expect(logo.headers['content-type']).toBe('image/png');
    expect(logo.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect((logo.body as Buffer).subarray(1, 4).toString()).toBe('PNG');
  });

  it('rejects weak passwords, bad emails and duplicate accounts', async () => {
    const weak = await t.api().post('/api/v1/auth/register').send({ email: 'weak@example.test', password: 'short', displayName: 'Weak' }).expect(400);
    expect(weak.body.issues.map((i: { field: string }) => i.field)).toContain('password');
    await t.api().post('/api/v1/auth/register').send({ email: 'not-an-email', password: 'a-long-enough-password', displayName: 'Bad' }).expect(400);
    await t.api().post('/api/v1/auth/register').send({ email: 'MIXED.case@example.test', password: 'a-long-enough-password', displayName: 'Dup' }).expect(409);
  });

  it('cannot self-assign a role at registration', async () => {
    const res = await t.api().post('/api/v1/auth/register').send({ email: 'sneaky@example.test', password: 'a-long-enough-password', displayName: 'Sneaky', role: 'ADMIN' }).expect(201);
    expect(res.body.user.role).toBe('USER');
  });

  it('signs in with the right password and gives the same error for a wrong password or unknown email', async () => {
    const a = await registerAthlete(t, 'Login');
    await t.api().post('/api/v1/auth/login').send({ email: a.email, password: a.password }).expect(200);
    const wrong = await t.api().post('/api/v1/auth/login').send({ email: a.email, password: 'not-the-password' }).expect(401);
    const unknown = await t.api().post('/api/v1/auth/login').send({ email: 'nobody@example.test', password: 'not-the-password' }).expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });

  it('requires a valid access token on protected routes', async () => {
    await t.api().get('/api/v1/me').expect(401);
    await t.api().get('/api/v1/me').set('Authorization', 'Bearer not-a-token').expect(401);
    const a = await registerAthlete(t, 'Token');
    // A refresh token is not an access token.
    await t.api().get('/api/v1/me').set('Authorization', `Bearer ${a.refreshToken}`).expect(401);
    const me = await t.api().get('/api/v1/me').set(a.auth).expect(200);
    expect(me.body.id).toBe(a.id);
  });

  it('leaves public routes open', async () => {
    await t.api().get('/api/v1/health').expect(200);
    const catalog = await t.api().get('/api/v1/catalog').expect(200);
    expect(catalog.body.ranks).toHaveLength(10);
  });

  it('rotates refresh tokens and revokes the whole session when a used token is replayed', async () => {
    const a = await registerAthlete(t, 'Rotate');
    const first = await t.api().post('/api/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(200);
    expect(first.body.refreshToken).not.toBe(a.refreshToken);

    // Replaying the original (already rotated) token is treated as theft…
    await t.api().post('/api/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(401);
    // …and the token issued from it stops working too.
    await t.api().post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401);
  });

  it('gives only one of several simultaneous refreshes a new session', async () => {
    const a = await registerAthlete(t, 'Racer');
    const results = await Promise.all([1, 2, 3].map(() => t.api().post('/api/v1/auth/refresh').send({ refreshToken: a.refreshToken })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 401, 401]);
    const winner = results.find((r) => r.status === 200)!.body.refreshToken;
    await t.api().post('/api/v1/auth/refresh').send({ refreshToken: winner }).expect(200);
  });

  it('signs out by revoking the refresh token', async () => {
    const a = await registerAthlete(t, 'Logout');
    await t.api().post('/api/v1/auth/logout').send({ refreshToken: a.refreshToken }).expect(204);
    await t.api().post('/api/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(401);
  });

  it('changing the password requires the current one and ends other sessions', async () => {
    const a = await registerAthlete(t, 'Change');
    await t.api().post('/api/v1/auth/change-password').set(a.auth).send({ currentPassword: 'wrong-password-here', newPassword: 'another-long-password' }).expect(400);
    await t.api().post('/api/v1/auth/change-password').set(a.auth).send({ currentPassword: a.password, newPassword: 'another-long-password' }).expect(204);
    await t.api().post('/api/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(401);
    await t.api().post('/api/v1/auth/login').send({ email: a.email, password: a.password }).expect(401);
    await t.api().post('/api/v1/auth/login').send({ email: a.email, password: 'another-long-password' }).expect(200);
  });

  it('stores refresh tokens hashed', async () => {
    const a = await registerUnverified(t, 'Hashed');
    const rows = await t.prisma.refreshToken.findMany({ where: { userId: a.id } });
    expect(rows).toHaveLength(1);
    expect(a.refreshToken).not.toContain(rows[0]!.tokenHash);
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('deleting an account requires the password and removes everything', async () => {
    const a = await registerAthlete(t, 'Gone');
    await t.api().delete('/api/v1/me').set(a.auth).send({ password: 'wrong-password-here' }).expect(401);
    await t.api().delete('/api/v1/me').set(a.auth).send({ password: a.password }).expect(204);
    expect(await t.prisma.user.findUnique({ where: { id: a.id } })).toBeNull();
    expect(await t.prisma.profile.findUnique({ where: { userId: a.id } })).toBeNull();
    await t.api().post('/api/v1/auth/login').send({ email: a.email, password: a.password }).expect(401);
  });

  describe('email verification gate', () => {
    it('keeps a new, unverified account out of everything but verification', async () => {
      const u = await registerUnverified(t, 'Gated');
      const blocked = await t.api().get('/api/v1/me').set(u.auth).expect(403);
      expect(blocked.body.code).toBe('EMAIL_NOT_VERIFIED');
      const session = await t.api().get('/api/v1/auth/session').set(u.auth).expect(200);
      expect(session.body).toMatchObject({ emailVerified: false, mustVerifyEmail: true });
      await t.api().post('/api/v1/auth/resend-verification').set(u.auth).expect(200);
      // Signing in again does not get around it.
      const login = await t.api().post('/api/v1/auth/login').send({ email: u.email, password: u.password }).expect(200);
      expect(login.body.user.mustVerifyEmail).toBe(true);
      await t.api().get('/api/v1/me').set({ Authorization: `Bearer ${login.body.accessToken}` }).expect(403);
    });

    it('lets the account in after verifying, at the next token refresh', async () => {
      const u = await registerUnverified(t, 'Verifies');
      const raw = 'a-verification-token-long-enough-for-the-schema';
      await t.prisma.emailVerificationToken.create({ data: { userId: u.id, tokenHash: createHash('sha256').update(raw).digest('hex'), expiresAt: new Date(Date.now() + 60_000) } });
      await t.api().post('/api/v1/auth/verify-email').send({ token: raw }).expect(204);
      const refreshed = await t.api().post('/api/v1/auth/refresh').send({ refreshToken: u.refreshToken }).expect(200);
      expect(refreshed.body.user).toMatchObject({ emailVerified: true, mustVerifyEmail: false });
      await t.api().get('/api/v1/me').set({ Authorization: `Bearer ${refreshed.body.accessToken}` }).expect(200);
    });

    it('does not lock out accounts created before the rule', async () => {
      const u = await registerUnverified(t, 'Legacy');
      await t.prisma.user.update({ where: { id: u.id }, data: { emailVerificationRequired: false } });
      const login = await t.api().post('/api/v1/auth/login').send({ email: u.email, password: u.password }).expect(200);
      expect(login.body.user).toMatchObject({ emailVerified: false, mustVerifyEmail: false });
      await t.api().get('/api/v1/me').set({ Authorization: `Bearer ${login.body.accessToken}` }).expect(200);
    });
  });

  it('pauses sign-in for an email from one IP after 5 wrong passwords, without locking the owner out elsewhere', async () => {
    const a = await registerAthlete(t, 'Stuffed');
    // `trust proxy` is 1 hop, so X-Forwarded-For stands in for different clients.
    const login = (email: string, password: string, ip: string) => t.api().post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({ email, password });

    // A correct password before the pause resets that IP's count.
    for (let i = 0; i < 4; i++) await login(a.email, 'wrong-password-123', '203.0.113.1').expect(401);
    await login(a.email, a.password, '203.0.113.1').expect(200);
    expect(await t.prisma.loginThrottle.count({ where: { key: `203.0.113.1 ${a.email}` } })).toBe(0);

    for (let i = 0; i < 5; i++) await login(a.email, 'wrong-password-123', '203.0.113.2').expect(401);
    // Paused for that IP: even the right password is refused, at once, with a time to come back.
    const paused = await login(a.email, a.password, '203.0.113.2').expect(429);
    expect(paused.body.code).toBe('LOGIN_THROTTLED');
    expect(Number(paused.headers['retry-after'])).toBeGreaterThan(0);
    // The owner, from anywhere else, still gets in.
    await login(a.email, a.password, '198.51.100.7').expect(200);
    // The owner was told (5 failures in a streak, from any IP).
    expect((await t.prisma.loginThrottle.findUniqueOrThrow({ where: { key: a.email } })).alertedAt).not.toBeNull();

    // Unknown emails get the same answers, so the pause does not reveal which emails have accounts.
    const ghost = `ghost-${Date.now()}@example.test`;
    for (let i = 0; i < 5; i++) await login(ghost, 'wrong-password-123', '203.0.113.3').expect(401);
    expect((await login(ghost, 'wrong-password-123', '203.0.113.3').expect(429)).body.code).toBe('LOGIN_THROTTLED');
  });

  it('pauses an email everywhere after 50 wrong passwords spread over many IPs, and a reset clears it', async () => {
    const a = await registerAthlete(t, 'Sprayed');
    const login = (password: string, ip: string) => t.api().post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({ email: a.email, password });
    for (let i = 0; i < 50; i++) await login('wrong-password-123', `192.0.2.${i + 1}`).expect(401);
    expect((await login(a.password, '198.51.100.9').expect(429)).body.code).toBe('LOGIN_THROTTLED');

    // A password reset ends every pause for the email.
    const token = 'reset-token-for-throttle-test-long-enough';
    await t.prisma.passwordResetToken.create({ data: { userId: a.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 60_000) } });
    await t.api().post('/api/v1/auth/reset-password').send({ token, password: 'a-brand-new-password' }).expect(204);
    expect(await t.prisma.loginThrottle.count({ where: { email: a.email } })).toBe(0);
    await login('a-brand-new-password', '198.51.100.9').expect(200);
  });

  it('caps verification emails at 3 an hour per account', async () => {
    const a = await registerUnverified(t, 'Capped');
    // Sign-up sent the first; two more are allowed.
    for (let i = 0; i < 2; i++) expect((await t.api().post('/api/v1/auth/resend-verification').set(a.auth).expect(200)).body.limited).toBeUndefined();
    const capped = await t.api().post('/api/v1/auth/resend-verification').set(a.auth).expect(200);
    expect(capped.body).toMatchObject({ sent: false, alreadyVerified: false, limited: true });
    expect(await t.prisma.emailVerificationToken.count({ where: { userId: a.id } })).toBe(3);
  });

  it('caps password reset emails at 3 an hour per account', async () => {
    const a = await registerAthlete(t, 'ResetCap');
    // Requests are spaced out because the token is created off the response path.
    for (let i = 0; i < 5; i++) {
      await t.api().post('/api/v1/auth/request-password-reset').send({ email: a.email }).expect(204);
      await new Promise((r) => setTimeout(r, 150));
    }
    await vi.waitFor(async () => expect(await t.prisma.passwordResetToken.count({ where: { userId: a.id } })).toBe(3));
    await new Promise((r) => setTimeout(r, 300));
    expect(await t.prisma.passwordResetToken.count({ where: { userId: a.id } })).toBe(3);
  });
});
