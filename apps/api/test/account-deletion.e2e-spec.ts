import { createTestApp, registerAthlete, resetData, type TestApp } from './helpers.js';

describe('public account deletion page', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(() => t.close());

  it('explains the steps and what is deleted and kept, without signing in', async () => {
    const res = await t.api().get('/api/v1/account-deletion').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Delete account');
    expect(res.text).toContain('What is deleted');
    expect(res.text).toContain('id="some-data"');
    expect(res.text).toContain('What is kept');
    expect(res.text).toContain('<form method="post"');
  });

  it('refuses a wrong password or a missing confirmation and keeps the account', async () => {
    const a = await registerAthlete(t, 'Keeper');
    const wrong = await t.api().post('/api/v1/account-deletion').type('form').send({ email: a.email, password: 'not-the-password', confirm: 'yes' }).expect(401);
    expect(wrong.text).toContain('Email or password is incorrect.');
    await t.api().post('/api/v1/account-deletion').type('form').send({ email: a.email, password: a.password }).expect(400);
    await t.api().post('/api/v1/account-deletion').type('form').send({ email: 'nobody@example.test', password: a.password, confirm: 'yes' }).expect(401);
    expect(await t.prisma.user.count({ where: { id: a.id } })).toBe(1);
  });

  it('deletes the account with the email and password', async () => {
    const a = await registerAthlete(t, 'Leaver');
    const res = await t.api().post('/api/v1/account-deletion').type('form').send({ email: `  ${a.email.toUpperCase()} `, password: a.password, confirm: 'yes' }).expect(200);
    expect(res.text).toContain('Your account has been deleted');
    expect(await t.prisma.user.count({ where: { id: a.id } })).toBe(0);
    await t.api().post('/api/v1/auth/login').send({ email: a.email, password: a.password }).expect(401);
  });
});

describe('public privacy policy', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('is served without signing in and links to account deletion', async () => {
    const res = await t.api().get('/api/v1/privacy').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Privacy policy');
    expect(res.text).toContain('Health data');
    expect(res.text).toContain('href="account-deletion"');
  });
});

describe('public terms of use', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('is served without signing in and links to the privacy policy', async () => {
    const res = await t.api().get('/api/v1/terms').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Terms of use');
    expect(res.text).toContain('href="privacy"');
    const privacy = await t.api().get('/api/v1/privacy').expect(200);
    expect(privacy.text).toContain('href="terms"');
  });
});

describe('public support page', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('is served without signing in and links to privacy, terms and account deletion', async () => {
    const res = await t.api().get('/api/v1/support').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Contact us');
    for (const href of ['privacy', 'terms', 'account-deletion']) expect(res.text).toContain(`href="${href}"`);
  });
});
