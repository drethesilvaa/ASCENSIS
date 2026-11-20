import { coachInviteMessage, renderEmail, resetPasswordMessage, verifyEmailMessage } from './mail-templates.js';
import { assertHasBody } from './mail.service.js';

const URL = 'https://api.example/api/v1/links/reset-password?token=abc_DEF-123456789012345';

describe('email templates', () => {
  const all = [
    verifyEmailMessage({ product: 'Ascensis', name: 'Ana', url: URL }),
    resetPasswordMessage({ product: 'Ascensis Reality', name: null, url: URL }),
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
    expect(all[1]!.subject).toBe('Reset your Ascensis Reality password');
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
