import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { verify } from '@node-rs/argon2';
import type { Request, Response } from 'express';
import { AppLinks } from '../../common/app-links.js';
import { Public } from '../../common/auth.js';
import { escapeHtml, sendHtmlPage } from '../../common/html-page.js';
import { PhotoStorage } from '../../common/photo-storage.js';
import { PrismaService } from '../../common/prisma.service.js';
import { type Lang, requestLang } from '../../common/i18n.js';
import type { Env } from '../../config/env.js';
import { accountDeletedPt, accountDeletionPt } from './pages.pt.js';
import { email as emailSchema } from '../auth/auth.schemas.js';
import { DUMMY_HASH } from '../auth/auth.service.js';
import { deleteAccount } from './delete-account.js';

type Form = { email?: unknown; password?: unknown; confirm?: unknown };

/**
 * The public account deletion page (the link in the Google Play and App Store listings).
 * It explains how to delete an account in the app, what is deleted and what is kept,
 * and lets someone without the app delete their account with their email and password.
 */
@Controller('account-deletion')
export class AccountDeletionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly links: AppLinks,
    private readonly config: ConfigService<Env, true>,
    private readonly storage: PhotoStorage,
  ) {}

  @Public()
  @Get()
  show(@Req() req: Request, @Res() res: Response): void {
    this.render(res, 200, {}, requestLang(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post()
  async submit(@Req() req: Request, @Body() body: Form, @Res() res: Response): Promise<void> {
    const lang = requestLang(req);
    const pt = lang === 'pt';
    const parsed = emailSchema.safeParse(body?.email);
    const password = typeof body?.password === 'string' ? body.password : '';
    const typedEmail = typeof body?.email === 'string' ? body.email.slice(0, 254) : '';
    if (body?.confirm !== 'yes') return this.render(res, 400, { error: pt ? 'Marca a caixa para confirmares que queres eliminar a tua conta.' : 'Tick the box to confirm that you want to delete your account.', email: typedEmail }, lang);
    if (!parsed.success || !password || password.length > 128) return this.render(res, 400, { error: pt ? 'Introduz o email e a palavra-passe da tua conta.' : 'Enter the email and password of your account.', email: typedEmail }, lang);

    const user = await this.prisma.user.findUnique({ where: { email: parsed.data }, select: { id: true, passwordHash: true } });
    const ok = await verify(user?.passwordHash ?? DUMMY_HASH, password).catch(() => false);
    if (!user || !ok) return this.render(res, 401, { error: pt ? 'O email ou a palavra-passe estão incorretos.' : 'Email or password is incorrect.', email: typedEmail }, lang);

    await deleteAccount(this.prisma, user.id, this.storage);
    const product = this.links.product;
    if (pt) {
      sendHtmlPage(res, 200, { title: 'A tua conta foi eliminada', brand: product, product, lang: 'pt', body: accountDeletedPt(escapeHtml(product)) });
      return;
    }
    sendHtmlPage(res, 200, {
      title: 'Your account has been deleted',
      brand: product,
      product,
      body: `<p>Your ${escapeHtml(product)} account and the data listed on the previous page are gone for good.</p>
<p>If you bought a subscription in the App Store or Google Play, cancel it there as well: deleting your account does not stop the store from charging you.</p>
<p>You can remove the app from your phone.</p>`,
    });
  }

  private render(res: Response, status: number, form: { error?: string; email?: string } = {}, lang: Lang = 'en'): void {
    const product = escapeHtml(this.links.product);
    const support = this.config.get('SUPPORT_EMAIL', { infer: true });
    if (lang === 'pt') {
      sendHtmlPage(res, status, {
        title: `Eliminar a tua conta ${this.links.product}`,
        brand: this.links.product,
        product: this.links.product,
        index: true,
        lang: 'pt',
        body: accountDeletionPt({ product, support: support ? escapeHtml(support) : null, error: form.error ? escapeHtml(form.error) : undefined, email: escapeHtml(form.email ?? '') }),
      });
      return;
    }
    const help = support
      ? `<p class="small">Forgot your password or can't sign in? Email <a href="mailto:${escapeHtml(support)}?subject=${encodeURIComponent('Delete my account')}">${escapeHtml(support)}</a> from the address you signed up with, and we will delete your account within 30 days.</p>`
      : `<p class="small">Forgot your password? Open the app, tap <b>Forgot password</b> on the sign-in screen, then come back here.</p>`;
    sendHtmlPage(res, status, {
      title: `Delete your ${this.links.product} account`,
      brand: this.links.product,
      product: this.links.product,
      index: true,
      body: `<p>You can delete your ${product} account and its data at any time. Deleting is immediate and permanent.</p>

<h2>In the app</h2>
<ol>
  <li>Open ${product} and sign in.</li>
  <li>Go to <b>Settings</b>.</li>
  <li>Tap <b>Delete account</b>, enter your password and confirm.</li>
</ol>

<h2>Without the app</h2>
<p>Enter the email and password of your account below.</p>
${form.error ? `<p class="error" role="alert">${escapeHtml(form.error)}</p>` : ''}
<form method="post" action="">
  <label>Email<input type="email" name="email" autocomplete="email" required maxlength="254" value="${escapeHtml(form.email ?? '')}"></label>
  <label>Password<input type="password" name="password" autocomplete="current-password" required maxlength="128"></label>
  <label class="check"><input type="checkbox" name="confirm" value="yes" required> I understand that my account and data will be deleted permanently.</label>
  <button class="button danger" type="submit">Delete my account</button>
</form>
${help}

<h2 id="some-data">Delete some of your data and keep your account</h2>
<p>In the app, sign in and:</p>
<ul>
  <li><b>Profile picture:</b> Settings → Profile and disciplines → remove the photo. It is deleted at once.</li>
  <li><b>Activity photos:</b> open the activity and remove the photo. It is deleted at once.</li>
  <li><b>Imported health data</b> (workouts, routes, heart rate, sleep, water): Settings → Health data → disconnect Apple Health or Health Connect and choose to remove what was imported. The routes, records and assessments imported from it are deleted at once.</li>
  <li><b>Bodyweight entries:</b> open your bodyweight history and delete an entry. It is deleted at once.</li>
  <li><b>Activities, assessments and milestones:</b> open one and delete it. It disappears from your profile, friends' feeds and your scores at once. A hidden copy stays on our servers until you delete your account.</li>
  <li><b>Friends, reactions, workout templates and guild memberships:</b> remove them where they appear. They are deleted at once.</li>
</ul>
${support ? `<p class="small">To have other data deleted, email <a href="mailto:${escapeHtml(support)}?subject=${encodeURIComponent('Delete some of my data')}">${escapeHtml(support)}</a> from the address you signed up with, saying what you want removed. We reply within 30 days.</p>` : ''}

<h2>What is deleted when you delete your account</h2>
<ul>
  <li>Your account: email, password, display name, sex, birth year, height and weight.</li>
  <li>Your profile picture and every activity photo.</li>
  <li>Your activities, workouts, routes, personal records, assessments and imported health data (heart rate, sleep, water).</li>
  <li>Your character, levels, quests, achievements and history.</li>
  <li>Your friends, rivalries, guild and organisation memberships, reactions, tags and reports.</li>
  <li>Your notification settings and push tokens.</li>
</ul>
<p>If you lead a guild, it passes to its longest-standing member, or closes if you are the only member. Organisations you own are closed.</p>

<h2>What is kept after you delete your account</h2>
<ul>
  <li><b>Creator code:</b> if you signed up with a creator's code, we keep an anonymous record that someone signed up with that code and when (no name, email or training data), so the creator can be paid.</li>
  <li><b>Crash reports:</b> technical error reports, without your name or email, expire after up to 90 days.</li>
  <li><b>Server logs and backups:</b> removed within 30 days.</li>
  <li><b>Store purchases:</b> Apple and Google keep their own records of what you bought. Deleting your account does not cancel a subscription; cancel it in the store.</li>
</ul>
<p class="small">${product} never writes to Apple Health or Health Connect, so nothing on your phone is changed. See the <a href="privacy">privacy policy</a> for more.</p>`,
    });
  }
}
