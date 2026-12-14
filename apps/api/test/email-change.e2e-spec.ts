import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MailService } from '../src/common/mail.service.js';
import { createTestApp, registerAthlete, resetData, type Athlete, type TestApp } from './helpers.js';

describe('changing the sign-in email', () => {
  let t: TestApp;
  let sent: { to: string; text: string }[];

  beforeAll(async () => {
    t = await createTestApp();
    vi.spyOn(t.app.get(MailService), 'send').mockImplementation(async (mail) => {
      sent.push(mail);
      return true;
    });
  });
  afterAll(async () => t.close());
  beforeEach(async () => {
    await resetData(t.prisma);
    sent = [];
  });

  const request = (a: Athlete, newEmail: string, currentPassword = a.password) => t.api().post('/api/v1/auth/change-email').set(a.auth).send({ newEmail, currentPassword });
  const tokenFor = async (to: string, action: 'confirm' | 'undo'): Promise<string> => {
    const pattern = new RegExp(`links/email-change/${action}\\?token=([A-Za-z0-9_-]+)`);
    await vi.waitFor(() => expect(sent.some((m) => m.to === to && pattern.test(m.text))).toBe(true));
    return pattern.exec(sent.filter((m) => m.to === to && pattern.test(m.text)).at(-1)!.text)![1]!;
  };
  const press = (action: 'confirm' | 'undo', token: string) => t.api().post(`/api/v1/links/email-change/${action}`).type('form').send({ token });
  const login = (email: string, password: string) => t.api().post('/api/v1/auth/login').send({ email, password });
  const emailOf = async (id: string) => (await t.prisma.user.findUniqueOrThrow({ where: { id } })).email;

  it('needs the current password and a free, different address', async () => {
    const a = await registerAthlete(t, 'Ana');
    const b = await registerAthlete(t, 'Bea');
    const wrong = await request(a, 'new@example.test', 'not-the-password').expect(400);
    expect(wrong.body.code).toBe('CURRENT_PASSWORD_INCORRECT');
    await request(a, a.email).expect(400);
    await request(a, b.email).expect(409);
    await t.api().post('/api/v1/auth/change-email').send({ newEmail: 'new@example.test', currentPassword: a.password }).expect(401);
  });

  it('changes nothing until the new address confirms, then signs every device out', async () => {
    const a = await registerAthlete(t, 'Ana');
    expect((await request(a, 'New@Example.test').expect(200)).body.sent).toBe(true);
    const token = await tokenFor('new@example.test', 'confirm');
    await tokenFor(a.email, 'undo');
    expect((await t.api().get('/api/v1/auth/change-email').set(a.auth).expect(200)).body.newEmail).toBe('new@example.test');
    // Opening the link, as a mail scanner would, changes nothing.
    await t.api().get(`/api/v1/links/email-change/confirm?token=${token}`).expect(200);
    expect(await emailOf(a.id)).toBe(a.email);

    await press('confirm', token).expect(200);
    expect(await emailOf(a.id)).toBe('new@example.test');
    await press('confirm', token).expect(400);
    await t.api().post('/api/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(401);
    await login(a.email, a.password).expect(401);
    await login('new@example.test', a.password).expect(200);
  });

  it('lets the old address undo the change, locking the password', async () => {
    const a = await registerAthlete(t, 'Ana');
    await request(a, 'thief@example.test').expect(200);
    await press('confirm', await tokenFor('thief@example.test', 'confirm')).expect(200);
    await vi.waitFor(() => expect(sent.filter((m) => m.to === a.email && m.text.includes('email-change/undo')).length).toBe(2));
    const undo = await tokenFor(a.email, 'undo');
    // Nobody can take the address while it can still be taken back.
    await t.api().post('/api/v1/auth/register').send({ email: a.email, password: 'another-long-password', displayName: 'Squatter' }).expect(409);

    await press('undo', undo).expect(200);
    expect(await emailOf(a.id)).toBe(a.email);
    await login('thief@example.test', a.password).expect(401);
    await login(a.email, a.password).expect(401);
    await vi.waitFor(() => expect(sent.some((m) => m.to === a.email && m.text.includes('reset-password'))).toBe(true));
    await press('undo', undo).expect(400);
  });

  it('cancels a waiting change from the old address or the app', async () => {
    const a = await registerAthlete(t, 'Ana');
    await request(a, 'one@example.test').expect(200);
    const first = await tokenFor('one@example.test', 'confirm');
    await t.api().delete('/api/v1/auth/change-email').set(a.auth).expect(204);
    await press('confirm', first).expect(400);

    await request(a, 'two@example.test').expect(200);
    const second = await tokenFor('two@example.test', 'confirm');
    await press('undo', await tokenFor(a.email, 'undo')).expect(200);
    await press('confirm', second).expect(400);
    expect(await emailOf(a.id)).toBe(a.email);
  });

  it('voids a waiting change when the password changes', async () => {
    const a = await registerAthlete(t, 'Ana');
    await request(a, 'new@example.test').expect(200);
    const token = await tokenFor('new@example.test', 'confirm');
    await t.api().post('/api/v1/auth/change-password').set(a.auth).send({ currentPassword: a.password, newPassword: 'a-different-long-password' }).expect(204);
    await press('confirm', token).expect(400);
  });

  it('pauses password guessing through change-password', async () => {
    const a = await registerAthlete(t, 'Ana');
    const change = (currentPassword: string) => t.api().post('/api/v1/auth/change-password').set(a.auth).send({ currentPassword, newPassword: 'a-different-long-password' });
    for (let i = 0; i < 5; i++) expect((await change('not-the-password').expect(400)).body.code).toBe('CURRENT_PASSWORD_INCORRECT');
    expect((await change(a.password).expect(429)).body.code).toBe('LOGIN_THROTTLED');
  });

  it('warns the owner once about wrong passwords from a signed-in session', async () => {
    const a = await registerAthlete(t, 'Ana');
    await t.prisma.user.update({ where: { id: a.id }, data: { emailVerifiedAt: new Date() } });
    sent = [];
    // Both paths add to the same count, so the fifth failure warns whichever it comes from.
    for (let i = 0; i < 3; i++) await request(a, 'new@example.test', 'not-the-password').expect(400);
    for (let i = 0; i < 2; i++) await t.api().post('/api/v1/auth/change-password').set(a.auth).send({ currentPassword: 'not-the-password', newPassword: 'a-different-long-password' }).expect(400);
    await vi.waitFor(() => expect(sent.filter((m) => m.to === a.email)).toHaveLength(1));
    expect(sent[0]!.text).toContain('while trying to change your password or email');
    expect(sent[0]!.text).not.toContain('nobody got in');
  });

  it('expires the confirm link and limits requests', async () => {
    const a = await registerAthlete(t, 'Ana');
    await request(a, 'new@example.test').expect(200);
    const token = await tokenFor('new@example.test', 'confirm');
    await t.prisma.emailChange.update({ where: { confirmTokenHash: createHash('sha256').update(token).digest('hex') }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await press('confirm', token).expect(400);
    await request(a, 'b@example.test').expect(200);
    await request(a, 'c@example.test').expect(200);
    await request(a, 'd@example.test').expect(429);
  });

  it('gives a never-verified old address no way back in', async () => {
    const a = await registerAthlete(t, 'Ana');
    await t.prisma.user.update({ where: { id: a.id }, data: { emailVerifiedAt: null, emailVerificationRequired: false } });
    sent = [];
    await request(a, 'new@example.test').expect(200);
    await press('confirm', await tokenFor('new@example.test', 'confirm')).expect(200);
    expect(sent.filter((m) => m.to === a.email)).toHaveLength(0);
  });
});
