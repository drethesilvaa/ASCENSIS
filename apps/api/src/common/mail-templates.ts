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
  heading: string;
  /** Recipient's display name, if known. */
  name?: string | null;
  paragraphs: string[];
  /** Button. Security notices have none: they ask the person to act in the app. */
  action?: { label: string; url: string };
  /** For example "This link expires in 1 hour." */
  expiry?: string;
  /** Why they got it, and what to do if it was not them. */
  footnote: string;
  product: string;
  /** Recipient's language; English when unknown. */
  lang?: Lang;
}

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const COLORS = { bg: '#F5F3F7', card: '#FCFBFD', text: '#1B1A24', muted: '#5E586C', faint: '#5E586C', gold: '#7E5A1C', line: '#DAD4E2' };
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function renderEmail(content: EmailContent): RenderedEmail {
  if (content.action && !/^https:\/\/|^http:\/\/localhost/.test(content.action.url)) throw new Error('Email links must be http(s) so mail clients keep them.');
  const lang = content.lang ?? 'en';
  const t = (text: string) => trFor(lang, text);
  const c = {
    ...content,
    subject: t(content.subject),
    preheader: t(content.preheader),
    heading: t(content.heading),
    paragraphs: content.paragraphs.map(t),
    action: content.action && { ...content.action, label: t(content.action.label) },
    expiry: content.expiry && t(content.expiry),
    footnote: t(content.footnote),
  };
  const greeting = t(c.name?.trim() ? `Hi ${c.name.trim()},` : 'Hi,');
  const fallback = t('If the button does not work, copy this link into your browser:');
  const e = escapeHtml;
  const url = c.action ? e(c.action.url) : '';

  const html = `<!doctype html>
<html lang="${lang === 'pt' ? 'pt-PT' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${e(c.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.bg};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:${COLORS.card};border-radius:14px;">
<tr><td style="padding:32px 28px 8px;font-family:${FONT};font-size:13px;letter-spacing:2px;text-transform:uppercase;color:${COLORS.gold};font-weight:700;">${e(c.product)}</td></tr>
<tr><td style="padding:8px 28px 0;font-family:${FONT};font-size:22px;line-height:28px;color:${COLORS.text};font-weight:700;">${e(c.heading)}</td></tr>
<tr><td style="padding:16px 28px 0;font-family:${FONT};font-size:15px;line-height:22px;color:${COLORS.text};">${e(greeting)}</td></tr>
${c.paragraphs.map((p) => `<tr><td style="padding:12px 28px 0;font-family:${FONT};font-size:15px;line-height:22px;color:${COLORS.text};">${e(p)}</td></tr>`).join('\n')}
${c.action ? `<tr><td style="padding:24px 28px 0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:10px;background:${COLORS.gold};">
<a href="${url}" target="_blank" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;">${e(c.action.label)}</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:16px 28px 0;font-family:${FONT};font-size:13px;line-height:19px;color:${COLORS.muted};">${e(c.expiry ?? "")}</td></tr>
<tr><td style="padding:12px 28px 0;font-family:${FONT};font-size:13px;line-height:19px;color:${COLORS.muted};">${e(fallback)}<br><a href="${url}" target="_blank" style="color:${COLORS.gold};word-break:break-all;">${url}</a></td></tr>
` : ''}<tr><td style="padding:24px 28px 0;"><div style="border-top:1px solid ${COLORS.line};font-size:0;line-height:0;">&nbsp;</div></td></tr>
<tr><td style="padding:16px 28px 28px;font-family:${FONT};font-size:12px;line-height:18px;color:${COLORS.faint};">${e(c.footnote)}</td></tr>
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
    ...(c.action ? [`${c.action.label}: ${c.action.url}`, ''] : []),
    ...(c.expiry ? [c.expiry, ''] : []),
    '--',
    c.footnote,
    c.product,
  ].join('\n');

  return { subject: c.subject, html, text };
}

export function verifyEmailMessage(p: { product: string; name?: string | null; url: string; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    subject: `Verify your ${p.product} email`,
    preheader: 'Confirm your email address to finish setting up your account.',
    heading: 'Confirm your email',
    name: p.name,
    paragraphs: [`Welcome to ${p.product}. Confirm this is your email address so you can recover your account if you ever lose access.`],
    action: { label: 'Verify email', url: p.url },
    expiry: 'This link expires in 24 hours.',
    footnote: `You are receiving this because an ${p.product} account was created with this address. If that was not you, you can ignore this email.`,
  });
}

export function resetPasswordMessage(p: { product: string; name?: string | null; url: string; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    subject: `Reset your ${p.product} password`,
    preheader: 'Choose a new password for your account.',
    heading: 'Reset your password',
    name: p.name,
    paragraphs: ['We received a request to reset your password. Open the link on the phone where the app is installed and choose a new one.'],
    action: { label: 'Reset password', url: p.url },
    expiry: 'This link expires in 1 hour and can be used once.',
    footnote: 'If you did not ask to reset your password, you can ignore this email. Your password stays the same.',
  });
}

export function coachInviteMessage(p: { product: string; name?: string | null; coachName: string; discipline: string; url: string; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    subject: `${p.coachName} invited you to be your ${p.discipline} coach`,
    preheader: 'Accept to let your coach attest your results.',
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
export function newSignInMessage(p: { product: string; name?: string | null; platform?: string; at: Date; lang?: Lang }): RenderedEmail {
  const device = p.platform ? PLATFORMS[p.platform] : undefined;
  return renderEmail({
    lang: p.lang,
    product: p.product,
    subject: `New sign-in to your ${p.product} account`,
    preheader: 'If this was you, there is nothing to do.',
    heading: 'New sign-in',
    name: p.name,
    paragraphs: [
      'Your account was just signed in to with your password.',
      ...(device ? [`Device: ${device}`] : []),
      `When: ${when(p.at)}`,
      'If this was you, there is nothing to do. If it was not, reset your password from the sign-in screen now. That signs out every device.',
    ],
    footnote: `You receive this security notice for every new sign-in to your ${p.product} account.`,
  });
}

export function passwordChangedMessage(p: { product: string; name?: string | null; at: Date; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    subject: `Your ${p.product} password was changed`,
    preheader: 'Every device was signed out.',
    heading: 'Your password was changed',
    name: p.name,
    paragraphs: [
      `When: ${when(p.at)}`,
      'Every device was signed out, so sign in again with the new password.',
      'If you did not do this, reset your password from the sign-in screen now.',
    ],
    footnote: `You receive this security notice whenever the password of your ${p.product} account changes.`,
  });
}

export function failedSignInsMessage(p: { product: string; name?: string | null; at: Date; lang?: Lang }): RenderedEmail {
  return renderEmail({
    lang: p.lang,
    product: p.product,
    subject: `Several wrong passwords on your ${p.product} account`,
    preheader: 'Sign-in is paused for a few minutes.',
    heading: 'Someone tried to sign in',
    name: p.name,
    paragraphs: [
      `When: ${when(p.at)}`,
      'Several wrong passwords were entered for your account, so we paused sign-in for a few minutes. Your account is safe and nobody got in.',
      'If it was you, wait a few minutes or reset your password. If it was not, consider a longer password that you do not use anywhere else.',
    ],
    footnote: `You receive this security notice at most once a day, when your ${p.product} account sees several wrong passwords in a row.`,
  });
}
