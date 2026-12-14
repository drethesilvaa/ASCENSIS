import { coachInviteMessage, failedPasswordChecksMessage, failedSignInsMessage, newSignInMessage, passwordChangedMessage, renderEmail, resetPasswordMessage, verifyEmailMessage } from './mail-templates.js';
import { assertHasBody } from './mail.service.js';

const URL = 'https://api.example/api/v1/links/reset-password?token=abc_DEF-123456789012345';

describe('email templates', () => {
  const all = [
    verifyEmailMessage({ product: 'Ascensis', name: 'Ana', url: URL }),
    resetPasswordMessage({ product: 'Ascensis', name: null, url: URL }),
    coachInviteMessage({ product: 'Ascensis', name: 'Ana', coachName: 'Bruno', discipline: 'Running', url: URL }),
  ];

  it('always has a subject, an HTML body and a plain-text body with the https link', () => {
    for (const m of all) {
      expect(() => assertHasBody({ to: 'a@example.test', ...m })).not.toThrow();
      expect(m.html).toContain(`href="${URL}"`);
      expect(m.text).toContain(URL);
      // The link is also written out, for clients that drop buttons.
      expect(m.html.split(URL).length - 1).toBeGreaterThanOrEqual(3);
      expect(m.text).toMatch(/expires/);
      expect(m.html).not.toMatch(/ascensis:\/\//);
    }
  });

  it('greets by name when known', () => {
    expect(all[0]!.text).toContain('Hi Ana,');
    expect(all[1]!.text).toContain('Hi,');
    expect(all[1]!.subject).toBe('Reset your Ascensis password');
    expect(all[2]!.subject).toBe('Bruno invited you to be your Running coach');
  });

  it('escapes names and refuses app-scheme links', () => {
    const m = verifyEmailMessage({ product: 'Ascensis', name: '<img src=x onerror=alert(1)>', url: URL });
    expect(m.html).not.toContain('<img');
    expect(m.html).toContain('&lt;img');
    expect(() => verifyEmailMessage({ product: 'Ascensis', name: 'Ana', url: 'ascensis:///verify-email?token=x' })).toThrow(/http/);
  });

  it('a message without a body is never sent', () => {
    expect(() => assertHasBody({ to: 'a@example.test', subject: 'Hi', text: '', html: '<p>x</p>' })).toThrow();
    expect(() => renderEmail({ product: 'A', subject: 'S', preheader: '', heading: 'H', paragraphs: [], action: { label: 'Go', url: URL }, expiry: '', footnote: '' })).not.toThrow();
  });
});

describe('email look', () => {
  const LOGO = 'https://api.example/api/v1/brand/email-logo.png';
  const at = new Date('2026-12-08T14:02:00Z');

  it('shows the emblem when given an https address, and the wordmark alone without one', () => {
    expect(verifyEmailMessage({ product: 'Ascensis', logoUrl: LOGO, name: 'Ana', url: URL }).html).toContain(`<img src="${LOGO}"`);
    expect(verifyEmailMessage({ product: 'Ascensis', name: 'Ana', url: URL }).html).not.toContain('<img');
    expect(verifyEmailMessage({ product: 'Ascensis', logoUrl: 'javascript:alert(1)', name: 'Ana', url: URL }).html).not.toContain('<img');
  });

  it('puts security details in a panel and in the plain text, translated', () => {
    const en = newSignInMessage({ product: 'Ascensis', name: 'Ana', platform: 'ios', at });
    expect(en.html).toContain('Security notice');
    expect(en.text).toContain('When: 2026-12-08 14:02 UTC');
    expect(en.text).toContain('Device: iPhone or iPad');
    const pt = passwordChangedMessage({ product: 'Ascensis', name: 'Ana', at, lang: 'pt' });
    expect(pt.html).toContain('Aviso de segurança');
    expect(pt.text).toContain('Quando: 2026-12-08 14:02 UTC');
  });

  it('is declared dark so mail clients do not recolour it', () => {
    expect(failedSignInsMessage({ product: 'Ascensis', at }).html).toContain('<meta name="color-scheme" content="dark">');
  });
});

it('writes the signed-in password warning in Portuguese too', () => {
  const mail = failedPasswordChecksMessage({ product: 'Ascensis', at: new Date(), lang: 'pt' });
  expect(mail.text).toContain('Alguém com sessão iniciada na tua conta');
  expect(mail.text).toContain('repõe já a palavra-passe');
  expect(mail.text).not.toContain('Someone signed in');
});
