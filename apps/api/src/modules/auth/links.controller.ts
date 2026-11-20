import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../../common/auth.js';
import { AppLinks, LINK_ACTIONS, type LinkAction } from '../../common/app-links.js';
import { AuthService } from './auth.service.js';

const TOKEN = /^[A-Za-z0-9_-]{20,256}$/;

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const COPY: Record<LinkAction, { title: string; body: string; open: string }> = {
  'verify-email': { title: 'Verify your email', body: 'Opening the app to confirm your email address.', open: 'Open the app' },
  'reset-password': { title: 'Reset your password', body: 'Opening the app so you can choose a new password.', open: 'Open the app' },
  'coach-invite': { title: 'Coach invitation', body: 'Opening the app so you can review the invitation.', open: 'Open the app' },
};

/**
 * The https pages email links point to. GET never changes anything, so mail
 * scanners that prefetch links cannot use up a token; it only hands the token to
 * the app. Email verification can also be finished here, with an explicit POST,
 * for people reading their email on a computer.
 */
@Controller('links')
export class LinksController {
  constructor(
    private readonly links: AppLinks,
    private readonly auth: AuthService,
  ) {}

  @Public()
  @Get(':action')
  open(@Param('action') action: string, @Query('token') token: string | undefined, @Res() res: Response): void {
    if (!LINK_ACTIONS.includes(action as LinkAction) || !token || !TOKEN.test(token)) {
      this.page(res, 404, 'Link not valid', '<p>This link is incomplete or not valid. Open the most recent email we sent you, or request a new one from the app.</p>');
      return;
    }
    const a = action as LinkAction;
    const app = escapeHtml(this.links.appLink(a, token));
    const copy = COPY[a];
    const verifyHere = a === 'verify-email'
      ? `<form method="post" action="verify-email"><input type="hidden" name="token" value="${escapeHtml(token)}"><button type="submit" class="secondary">Verify here instead</button></form>`
      : '';
    const desktop = a === 'reset-password'
      ? '<p class="small">Reading this on a computer? Open the email on the phone where the app is installed and tap the link there.</p>'
      : '';
    this.page(
      res,
      200,
      copy.title,
      `<p>${escapeHtml(copy.body)}</p>
<a class="button" href="${app}">${escapeHtml(copy.open)}</a>
${verifyHere}
<p class="small">If nothing happens, make sure ${escapeHtml(this.links.product)} is installed and up to date, then tap the button.</p>
${desktop}`,
      app,
    );
  }

  /** Finish email verification in the browser. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('verify-email')
  async verifyHere(@Body() body: { token?: unknown }, @Res() res: Response): Promise<void> {
    const token = typeof body?.token === 'string' ? body.token : '';
    try {
      if (!TOKEN.test(token)) throw new Error('invalid');
      await this.auth.verifyEmail(token);
      this.page(res, 200, 'Email verified', `<p>Your email is verified. You can go back to ${escapeHtml(this.links.product)}.</p>`);
    } catch {
      this.page(res, 400, 'Link expired', '<p>This verification link is invalid or has expired. Request a new one from the app.</p>');
    }
  }

  private page(res: Response, status: number, title: string, body: string, openUrl?: string): void {
    const product = escapeHtml(this.links.product);
    res
      .status(status)
      .set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' })
      .type('html')
      .send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${openUrl ? `<meta http-equiv="refresh" content="0;url=${openUrl}">` : ''}
<title>${escapeHtml(title)} · ${product}</title>
<style>
  :root { color-scheme: light dark; --bg: #F4F0E9; --card: #FBF9F5; --text: #2B2A27; --muted: #6E6A63; --gold: #A87945; }
  @media (prefers-color-scheme: dark) { :root { --bg: #15130F; --card: #1E1B17; --text: #EEE8DE; --muted: #B3AB9E; --gold: #C99A62; } }
  body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
  main { max-width: 440px; margin: 0 auto; padding: 48px 16px; }
  .card { background: var(--card); border-radius: 14px; padding: 28px 24px; }
  .brand { font-size: 12px; letter-spacing: 2px; text-transform: uppercase; color: var(--gold); font-weight: 700; }
  h1 { font-size: 22px; margin: 8px 0 12px; }
  .button, button { display: block; width: 100%; box-sizing: border-box; text-align: center; padding: 13px 16px; margin-top: 16px; border-radius: 10px; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
  .button { background: var(--gold); color: #fff; border: 0; }
  button.secondary { background: transparent; color: var(--gold); border: 1px solid var(--gold); }
  .small { font-size: 13px; color: var(--muted); margin-top: 16px; }
</style>
</head>
<body><main><div class="card">
<div class="brand">${product}</div>
<h1>${escapeHtml(title)}</h1>
${body}
</div></main></body>
</html>`);
  }
}
