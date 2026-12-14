/**
 * Transactional email templates.
 *
 * Every message is rendered twice from the same content: a simple, table-based
 * HTML version (inline styles only, so Gmail and Outlook keep it) and a plain
 * text version. Each one has a heading, a greeting, a button whose link is also
 * written out in full, how long the link lasts, and a line for people who did
 * not ask for the email. Every value is escaped. Content is written in English
 * and rendered in the recipient's language (`lang`).
 */
import { type Lang, trFor } from './i18n.js';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailContent {
  subject: string;
  /** Short line mail clients show next to the subject. */
  preheader: string;
  /** Small gold label above the heading: what kind of message this is. */
  eyebrow?: string;
  heading: string;
  /** Recipient's display name, if known. */
  name?: string | null;
  paragraphs: string[];
  /** Facts shown as a panel of label / value rows, e.g. when and on what device. Values are translated too. */
  details?: { label: string; value: string }[];
  /** Button. Security notices have none: they ask the person to act in the app. */
  action?: { label: string; url: string };
  /** For example "This link expires in 1 hour." */
  expiry?: string;
  /** Why they got it, and what to do if it was not them. */
  footnote: string;
  product: string;
  /** Absolute https address of the emblem (AppLinks.emailLogoUrl). Without it the header is the wordmark alone. */
  logoUrl?: string;
  /** Recipient's language; English when unknown. */
  lang?: Lang;
}

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Ascensis night palette (apps/mobile/src/theme, dark): the logo's own ground,
 * ring gold as the one accent. Every text colour meets WCAG AA on the card.
 * The design is dark on purpose, so it is declared dark-only and mail clients
 * that recolour light emails in dark mode leave it alone.
 */
const C = {
  ground: '#07090E',
  card: '#15141D',
  raised: '#1E1C28',
  line: '#2A2735',
  text: '#EEEAF2',
  muted: '#B1A9BD',
  faint: '#8A8398',
  gold: '#F2C97F',
  onGold: '#0B0D14',
};
const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
/** Keeps the start of the body out of the inbox preview after the preheader. */
const PREHEADER_PAD = '&#847;&zwnj;&nbsp;'.repeat(60);

const isWebUrl = (url: string) => /^https:\/\/|^http:\/\/localhost/.test(url);

export function renderEmail(content: EmailContent): RenderedEmail {
  if (content.action && !isWebUrl(content.action.url)) throw new Error('Email links must be http(s) so mail clients keep them.');
  const lang = content.lang ?? 'en';
  const t = (text: string) => trFor(lang, text);
  const c = {
    ...content,
    subject: t(content.subject),
    preheader: t(content.preheader),
    eyebrow: content.eyebrow && t(content.eyebrow),
    heading: t(content.heading),
    paragraphs: content.paragraphs.map(t),
    details: (content.details ?? []).map((d) => ({ label: t(d.label), value: t(d.value) })),
    action: content.action && { ...content.action, label: t(content.action.label) },
    expiry: content.expiry && t(content.expiry),
    footnote: t(content.footnote),
  };
  const greeting = t(c.name?.trim() ? `Hi ${c.name.trim()},` : 'Hi,');
  const fallback = t('If the button does not work, copy this link into your browser:');
  const e = escapeHtml;
  const url = c.action ? e(c.action.url) : '';
  const logo = c.logoUrl && isWebUrl(c.logoUrl) ? e(c.logoUrl) : '';
  const pad = 'padding-left:32px;padding-right:32px;';
  const cell = (style: string, html: string) => `<tr><td class="px" style="${pad}${style}">${html}</td></tr>`;

  const details = c.details.length
    ? cell('padding-top:20px;', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.raised};border-radius:12px;">
${c.details.map((d, i) => `<tr><td style="padding:${i ? '0' : '14px'} 16px ${i === c.details.length - 1 ? '14px' : '10px'};font-family:${FONT};font-size:13px;line-height:18px;color:${C.faint};white-space:nowrap;" valign="top">${e(d.label)}</td><td style="padding:${i ? '0' : '14px'} 16px ${i === c.details.length - 1 ? '14px' : '10px'} 0;font-family:${FONT};font-size:14px;line-height:18px;color:${C.text};font-weight:600;font-variant-numeric:tabular-nums;" align="right" valign="top">${e(d.value)}</td></tr>`).join('\n')}
</table>`)
    : '';

  const action = c.action
    ? cell('padding-top:28px;', `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:12px;background:${C.gold};" bgcolor="${C.gold}">
<a href="${url}" target="_blank" style="display:inline-block;padding:15px 30px;font-family:${FONT};font-size:15px;line-height:18px;font-weight:700;letter-spacing:0.2px;color:${C.onGold};text-decoration:none;border-radius:12px;">${e(c.action.label)}</a>
</td></tr></table>`) +
      (c.expiry ? '\n' + cell(`padding-top:16px;font-family:${FONT};font-size:13px;line-height:19px;color:${C.muted};`, e(c.expiry)) : '') +
      '\n' + cell(`padding-top:16px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint};`, `${e(fallback)}<br><a href="${url}" target="_blank" style="color:${C.gold};word-break:break-all;text-decoration:underline;">${url}</a>`)
    : '';

  const html = `<!doctype html>
<html lang="${lang === 'pt' ? 'pt-PT' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${e(c.subject)}</title>
<style>
:root { color-scheme: dark; supported-color-schemes: dark; }
@media (max-width: 480px) { .px { padding-left: 22px !important; padding-right: 22px !important; } .h1 { font-size: 23px !important; line-height: 29px !important; } }
</style>
</head>
<body style="margin:0;padding:0;background:${C.ground};" bgcolor="${C.ground}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${e(c.preheader)}${PREHEADER_PAD}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.ground};" bgcolor="${C.ground}">
<tr><td align="center" style="padding:40px 12px 48px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td align="center" style="padding:0 0 24px;">
${logo ? `<img src="${logo}" width="56" height="56" alt="" style="display:block;width:56px;height:56px;border:0;outline:none;margin:0 auto 14px;">\n` : ''}<div style="font-family:${FONT};font-size:13px;line-height:16px;letter-spacing:5px;text-transform:uppercase;font-weight:700;color:${C.text};padding-left:5px;">${e(c.product)}</div>
</td></tr>
<tr><td style="background:${C.card};border-radius:20px;" bgcolor="${C.card}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${cell('padding-top:36px;', `<div style="width:32px;height:3px;line-height:3px;font-size:0;background:${C.gold};border-radius:2px;">&nbsp;</div>`)}
${c.eyebrow ? cell(`padding-top:16px;font-family:${FONT};font-size:11px;line-height:14px;letter-spacing:1.6px;text-transform:uppercase;font-weight:600;color:${C.gold};`, e(c.eyebrow)) : ''}
${cell(`padding-top:${c.eyebrow ? '8' : '16'}px;font-family:${FONT};font-size:26px;line-height:32px;letter-spacing:-0.4px;font-weight:700;color:${C.text};`, `<span class="h1">${e(c.heading)}</span>`)}
${cell(`padding-top:20px;font-family:${FONT};font-size:15px;line-height:24px;color:${C.text};`, e(greeting))}
${c.paragraphs.map((p) => cell(`padding-top:12px;font-family:${FONT};font-size:15px;line-height:24px;color:${C.muted};`, e(p))).join('\n')}
${details}
${action}
${cell('padding-top:28px;', `<div style="border-top:1px solid ${C.line};font-size:0;line-height:0;">&nbsp;</div>`)}
${cell(`padding-top:12px;padding-bottom:32px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint};`, e(c.footnote))}
</table>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    c.heading,
    '',
    greeting,
    '',
    ...c.paragraphs.flatMap((p) => [p, '']),
    ...(c.details.length ? [...c.details.map((d) => `${d.label}: ${d.value}`), ''] : []),
    ...(c.action ? [`${c.action.label}: ${c.action.url}`, ''] : []),
    ...(c.expiry ? [c.expiry, ''] : []),
    '--',
    c.footnote,
    c.product,
  ].join('\n');

  return { subject: c.subject, html, text };
}

export function verifyEmailMessage(p: { product: string; logoUrl?: string; name?: string | null; url: string; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `Verify your ${p.product} email`,
    preheader: 'Confirm your email address to finish setting up your account.',
    eyebrow: 'Account',
    heading: 'Confirm your email',
    name: p.name,
    paragraphs: [`Welcome to ${p.product}. Confirm this is your email address so you can recover your account if you ever lose access.`],
    action: { label: 'Verify email', url: p.url },
    expiry: 'This link expires in 24 hours.',
    footnote: `You are receiving this because an ${p.product} account was created with this address. If that was not you, you can ignore this email.`,
  });
}

export function resetPasswordMessage(p: { product: string; logoUrl?: string; name?: string | null; url: string; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `Reset your ${p.product} password`,
    preheader: 'Choose a new password for your account.',
    eyebrow: 'Account',
    heading: 'Reset your password',
    name: p.name,
    paragraphs: ['We received a request to reset your password. Open the link on the phone where the app is installed and choose a new one.'],
    action: { label: 'Reset password', url: p.url },
    expiry: 'This link expires in 1 hour and can be used once.',
    footnote: 'If you did not ask to reset your password, you can ignore this email. Your password stays the same.',
  });
}

export function coachInviteMessage(p: { product: string; logoUrl?: string; name?: string | null; coachName: string; discipline: string; url: string; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `${p.coachName} invited you to be your ${p.discipline} coach`,
    preheader: 'Accept to let your coach attest your results.',
    eyebrow: 'Coach',
    heading: 'You have a coach invitation',
    name: p.name,
    paragraphs: [`${p.coachName} wants to be your ${p.discipline} coach in ${p.product}. Once you accept, they can attest results you record.`],
    action: { label: 'Review invitation', url: p.url },
    expiry: 'This invitation expires in 7 days.',
    footnote: 'If you do not know this coach, ignore this email and nothing will change.',
  });
}

const PLATFORMS: Record<string, string> = { ios: 'iPhone or iPad', android: 'Android', web: 'Web browser' };

/** "8 Dec 2026, 14:02 UTC": the same in both languages, so it needs no translation. */
const when = (at: Date): string => `${at.toISOString().slice(0, 10)} ${at.toISOString().slice(11, 16)} UTC`;

/** Sent after every sign-in with a password. Sessions last weeks, so this is rare for the owner. */
export function newSignInMessage(p: { product: string; logoUrl?: string; name?: string | null; platform?: string; at: Date; lang?: Lang }): RenderedEmail {
  const device = p.platform ? PLATFORMS[p.platform] : undefined;
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `New sign-in to your ${p.product} account`,
    preheader: 'If this was you, there is nothing to do.',
    eyebrow: 'Security notice',
    heading: 'New sign-in',
    name: p.name,
    paragraphs: [
      'Your account was just signed in to with your password.',
      'If this was you, there is nothing to do. If it was not, reset your password from the sign-in screen now. That signs out every device.',
    ],
    details: [{ label: 'When', value: when(p.at) }, ...(device ? [{ label: 'Device', value: device }] : [])],
    footnote: `You receive this security notice for every new sign-in to your ${p.product} account.`,
  });
}

export function passwordChangedMessage(p: { product: string; logoUrl?: string; name?: string | null; at: Date; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `Your ${p.product} password was changed`,
    preheader: 'Every device was signed out.',
    eyebrow: 'Security notice',
    heading: 'Your password was changed',
    name: p.name,
    details: [{ label: 'When', value: when(p.at) }],
    paragraphs: [
      'Every device was signed out, so sign in again with the new password.',
      'If you did not do this, reset your password from the sign-in screen now.',
    ],
    footnote: `You receive this security notice whenever the password of your ${p.product} account changes.`,
  });
}

export function failedSignInsMessage(p: { product: string; logoUrl?: string; name?: string | null; at: Date; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `Several wrong passwords on your ${p.product} account`,
    preheader: 'Sign-in is paused for a few minutes.',
    eyebrow: 'Security notice',
    heading: 'Someone tried to sign in',
    name: p.name,
    details: [{ label: 'When', value: when(p.at) }],
    paragraphs: [
      'Several wrong passwords were entered for your account, so we paused sign-in for a few minutes. Your account is safe and nobody got in.',
      'If it was you, wait a few minutes or reset your password. If it was not, consider a longer password that you do not use anywhere else.',
    ],
    footnote: `You receive this security notice at most once a day, when your ${p.product} account sees several wrong passwords in a row.`,
  });
}

/** As above, for guesses from a session that is already signed in, so it cannot say nobody got in. */
export function failedPasswordChecksMessage(p: { product: string; logoUrl?: string; name?: string | null; at: Date; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `Several wrong passwords on your ${p.product} account`,
    preheader: 'Someone signed in to your account tried your password.',
    eyebrow: 'Security notice',
    heading: 'Wrong password while signed in',
    name: p.name,
    details: [{ label: 'When', value: when(p.at) }],
    paragraphs: [
      'Someone signed in to your account entered the wrong password several times while trying to change your password or email. We paused further attempts for a few minutes.',
      'If it was you, wait a few minutes. If it was not, reset your password from the sign-in screen now. That signs out every device.',
    ],
    footnote: `You receive this security notice at most once a day, when your ${p.product} account sees several wrong passwords in a row.`,
  });
}

/** To the new address: nothing changes until the button on that page is pressed. */
export function confirmNewEmailMessage(p: { product: string; logoUrl?: string; name?: string | null; url: string; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `Confirm your new ${p.product} email`,
    preheader: 'Your email changes only after you confirm.',
    eyebrow: 'Account',
    heading: 'Confirm your new email',
    name: p.name,
    paragraphs: [`Confirm that you want to sign in to ${p.product} with this address. Until you do, nothing changes.`],
    action: { label: 'Confirm new email', url: p.url },
    expiry: 'This link expires in 1 hour and can be used once.',
    footnote: 'If you did not ask for this, you can ignore this email.',
  });
}

/** To the old address, as soon as a change is asked for. */
export function emailChangeRequestedMessage(p: { product: string; logoUrl?: string; name?: string | null; newEmail: string; url: string; at: Date; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `Email change requested for your ${p.product} account`,
    preheader: 'If this was you, there is nothing to do here.',
    eyebrow: 'Security notice',
    heading: 'Email change requested',
    name: p.name,
    paragraphs: [
      'Someone signed in to your account asked to change its email and entered your password.',
      'If this was you, confirm from the email sent to the new address. If it was not, stop it with the button below.',
    ],
    details: [{ label: 'New email', value: p.newEmail }, { label: 'When', value: when(p.at) }],
    action: { label: 'This was not me', url: p.url },
    footnote: `You receive this security notice whenever an email change is requested for your ${p.product} account.`,
  });
}

/** To the old address, after the change: the last place the owner can still be reached. */
export function emailChangedMessage(p: { product: string; logoUrl?: string; name?: string | null; newEmail: string; url: string; at: Date; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    logoUrl: p.logoUrl,
    subject: `Your ${p.product} email was changed`,
    preheader: 'You can undo this for 72 hours.',
    eyebrow: 'Security notice',
    heading: 'Your email was changed',
    name: p.name,
    paragraphs: [
      'Your account now signs in with a different email, and every device was signed out.',
      'If you did this, there is nothing to do. If you did not, undo it with the button below.',
    ],
    details: [{ label: 'New email', value: p.newEmail }, { label: 'When', value: when(p.at) }],
    action: { label: 'This was not me', url: p.url },
    expiry: 'You can undo this for 72 hours.',
    footnote: `You receive this security notice whenever the email of your ${p.product} account changes.`,
  });
}
