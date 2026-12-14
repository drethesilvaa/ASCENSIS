import { Body, Controller, Get, HttpCode, Post, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AppLinks } from '../../common/app-links.js';
import { Public } from '../../common/auth.js';
import { escapeHtml, sendHtmlPage } from '../../common/html-page.js';
import { type Lang, requestLang, trFor } from '../../common/i18n.js';
import { EmailChangeService } from './email-change.service.js';

const TOKEN = /^[A-Za-z0-9_-]{20,256}$/;
const LIMIT = { default: { limit: 10, ttl: 60_000 } };

type Action = 'confirm' | 'undo';

const COPY: Record<Action, { title: string; body: string; button: string; doneTitle: string; done: string; danger?: boolean }> = {
  confirm: {
    title: 'Confirm your new email',
    body: 'Your account will sign in with this address from now on, and every device will be signed out.',
    button: 'Confirm new email',
    doneTitle: 'Email changed',
    done: 'Sign in to the app with your new email and your usual password.',
  },
  undo: {
    title: 'Was this not you?',
    body: 'This keeps your account on your old email, signs out every device and locks your password. We will email you a link to choose a new one.',
    button: 'Secure my account',
    doneTitle: 'Your account is secured',
    done: 'Your old email is back on the account. Open the reset email we just sent to choose a new password.',
    danger: true,
  },
};

/**
 * Where the email-change links land. Everything happens in the browser, so it works on any
 * device and with any app version. GET only shows a button (mail scanners open links); the
 * change is made by the POST behind it.
 */
@Controller('links/email-change')
export class EmailChangeLinksController {
  constructor(
    private readonly changes: EmailChangeService,
    private readonly links: AppLinks,
  ) {}

  @Public()
  @Throttle(LIMIT)
  @Get('confirm')
  showConfirm(@Req() req: Request, @Query('token') token: unknown, @Res() res: Response): Promise<void> {
    return this.show('confirm', req, token, res);
  }

  @Public()
  @Throttle(LIMIT)
  @HttpCode(200)
  @Post('confirm')
  confirm(@Req() req: Request, @Body() body: { token?: unknown }, @Res() res: Response): Promise<void> {
    return this.apply('confirm', req, body?.token, res);
  }

  @Public()
  @Throttle(LIMIT)
  @Get('undo')
  showUndo(@Req() req: Request, @Query('token') token: unknown, @Res() res: Response): Promise<void> {
    return this.show('undo', req, token, res);
  }

  @Public()
  @Throttle(LIMIT)
  @HttpCode(200)
  @Post('undo')
  undo(@Req() req: Request, @Body() body: { token?: unknown }, @Res() res: Response): Promise<void> {
    return this.apply('undo', req, body?.token, res);
  }

  private async show(action: Action, req: Request, token: unknown, res: Response): Promise<void> {
    const lang = requestLang(req);
    const valid = typeof token === 'string' && TOKEN.test(token) && (await (action === 'confirm' ? this.changes.canConfirm(token) : this.changes.canUndo(token)));
    if (!valid) return this.invalid(res, 404, lang);
    const copy = COPY[action];
    this.page(res, 200, lang, copy.title, `<p>${escapeHtml(trFor(lang, copy.body))}</p>
<form method="post" action="${action}${lang === 'pt' ? '?lang=pt' : ''}"><input type="hidden" name="token" value="${escapeHtml(token as string)}"><button type="submit" class="button${copy.danger ? ' danger' : ''}">${escapeHtml(trFor(lang, copy.button))}</button></form>`);
  }

  private async apply(action: Action, req: Request, token: unknown, res: Response): Promise<void> {
    const lang = requestLang(req);
    const ok = typeof token === 'string' && TOKEN.test(token) && (await (action === 'confirm' ? this.changes.confirm(token) : this.changes.undo(token)));
    if (!ok) return this.invalid(res, 400, lang);
    this.page(res, 200, lang, COPY[action].doneTitle, `<p>${escapeHtml(trFor(lang, COPY[action].done))}</p>`);
  }

  private invalid(res: Response, status: number, lang: Lang): void {
    this.page(res, status, lang, 'Link not valid', `<p>${escapeHtml(trFor(lang, 'This link has expired or was already used.'))}</p>`);
  }

  private page(res: Response, status: number, lang: Lang, title: string, body: string): void {
    const product = this.links.product;
    sendHtmlPage(res, status, { title: trFor(lang, title), brand: product, product, lang, body });
  }
}
