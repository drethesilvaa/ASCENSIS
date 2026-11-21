import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, HttpCode, NotFoundException, Param, Patch, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { AppLinks } from '../../common/app-links.js';
import { type AuthUser, CurrentUser, Public, Roles } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { codeSchema, findActiveInfluencer, hashReportToken, newReportToken, normaliseCode, REFERRAL_WINDOW_DAYS } from './codes.js';
import { type InfluencerStats, ReferralsService } from './referrals.service.js';

const createSchema = z.object({ code: codeSchema, name: z.string().trim().min(1).max(80) });
const updateSchema = z.object({ name: z.string().trim().min(1).max(80).optional(), active: z.boolean().optional() });
const attachSchema = z.object({ code: codeSchema });
const REPORT_TOKEN = /^[A-Za-z0-9_-]{20,128}$/;
/** Link previews and crawlers open links too; they are not people tapping. */
const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|discord|slack|embedly|curl|wget/i;

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Creator codes: athletes enter one at sign-up (or within a week of it), staff
 * manage creators, and each creator reads their own totals on a private page.
 */
@Controller()
export class ReferralsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly referrals: ReferralsService,
    private readonly links: AppLinks,
  ) {}

  /** Check a code while it is typed on the sign-up screen. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('creators/codes/:code')
  async check(@Param('code') code: string): Promise<{ valid: boolean; code: string; name: string | null }> {
    const influencer = await findActiveInfluencer(this.prisma, code);
    return { valid: !!influencer, code: normaliseCode(code), name: influencer?.name ?? null };
  }

  /** Which creator code this account used, and whether one can still be added. */
  @Get('me/referral')
  async mine(@CurrentUser() user: AuthUser) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { createdAt: true, referral: { select: { createdAt: true, influencer: { select: { code: true, name: true } } } } } });
    const canAdd = !row.referral && Date.now() - row.createdAt.getTime() < REFERRAL_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    return { code: row.referral?.influencer.code ?? null, name: row.referral?.influencer.name ?? null, referredAt: row.referral?.createdAt ?? null, canAdd };
  }

  /** Add a creator code after sign-up. Once set it cannot change, and it closes a week after sign-up. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('me/referral')
  async attach(@CurrentUser() user: AuthUser, @Body(new ZodPipe(attachSchema)) body: z.infer<typeof attachSchema>) {
    const influencer = await findActiveInfluencer(this.prisma, body.code);
    if (!influencer) throw new BadRequestException('That creator code was not found.');
    const account = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        createdAt: true,
        emailVerifiedAt: true,
        referral: { select: { id: true } },
        profile: { select: { onboardedAt: true } },
        entitlements: { where: { source: 'store' }, orderBy: { createdAt: 'asc' }, take: 1, select: { createdAt: true } },
      },
    });
    if (account.referral) throw new ConflictException('This account already has a creator code.');
    if (Date.now() - account.createdAt.getTime() >= REFERRAL_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
      throw new ForbiddenException(`Creator codes can only be added in the first ${REFERRAL_WINDOW_DAYS} days after creating an account.`);
    }
    try {
      // Milestones reached before the code was added count too.
      await this.prisma.referral.create({
        data: {
          influencerId: influencer.id,
          userId: user.id,
          accountCreatedAt: account.createdAt,
          verifiedAt: account.emailVerifiedAt,
          setUpAt: account.profile?.onboardedAt ?? null,
          firstPaidAt: account.entitlements[0]?.createdAt ?? null,
        },
      });
    } catch (error) {
      // Two requests at once: the unique userId lets only one through.
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('This account already has a creator code.');
      throw error;
    }
    return { code: influencer.code, name: influencer.name };
  }

  /**
   * A creator's store link (for their bio and posts). Phones go straight to their store with
   * the creator's campaign tag, so App Store Connect and Play Console report installs and
   * sales per creator; anything else gets a page with both stores and the code to enter.
   */
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('r/:code')
  async storeLink(@Param('code') raw: string, @Headers('user-agent') userAgent: string | undefined, @Res() res: Response): Promise<void> {
    const influencer = await findActiveInfluencer(this.prisma, raw);
    const code = influencer?.code;
    const agent = userAgent ?? '';
    const platform = /iPhone|iPad|iPod/i.test(agent) ? 'ios' : /Android/i.test(agent) ? 'android' : 'web';
    const appStore = this.links.appStoreUrl(code);
    const playStore = this.links.playStoreUrl(code);
    const target = platform === 'ios' ? appStore : platform === 'android' ? playStore : null;
    if (influencer && !BOT.test(agent)) {
      const field = target ? (platform === 'ios' ? 'iosTaps' : 'androidTaps') : 'webTaps';
      // Best effort: a failed count never blocks the visitor.
      await this.prisma.influencer.update({ where: { id: influencer.id }, data: { [field]: { increment: 1 } } }).catch(() => undefined);
    }
    if (target) {
      res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }).redirect(302, target);
      return;
    }
    const product = escapeHtml(this.links.product);
    const buttons = [
      appStore ? `<a class="button" href="${escapeHtml(appStore)}">Download on the App Store</a>` : '<p class="small">Coming soon to the App Store.</p>',
      `<a class="button" href="${escapeHtml(playStore)}">Get it on Google Play</a>`,
    ].join('\n');
    const tip = code ? `<p>When you create your account, enter the creator code <b>${escapeHtml(code)}</b>.</p>` : '';
    this.page(res, 200, `Get ${product}`, `${influencer ? `<p>${escapeHtml(influencer.name)} invited you to ${product}.</p>` : ''}${tip}${buttons}`, product);
  }

  // ───────────── Staff ─────────────

  @Roles('ADMIN')
  @Get('admin/creators')
  async list() {
    const rows = await this.prisma.influencer.findMany({ orderBy: { createdAt: 'asc' }, select: { id: true, code: true, name: true, active: true, createdAt: true } });
    return Promise.all(rows.map(async (row) => ({ ...row, storeLink: this.links.creatorStoreLink(row.code), stats: await this.referrals.stats(row.id) })));
  }

  /** Create a creator. The private report link is returned once; rotate it to get a new one. */
  @Roles('ADMIN')
  @Post('admin/creators')
  async create(@Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    if (await this.prisma.influencer.findUnique({ where: { code: body.code }, select: { id: true } })) throw new ConflictException('That code is already taken.');
    const token = newReportToken();
    const row = await this.prisma.influencer.create({ data: { code: body.code, name: body.name, reportTokenHash: hashReportToken(token) }, select: { id: true, code: true, name: true, active: true, createdAt: true } });
    return { ...row, storeLink: this.links.creatorStoreLink(row.code), reportUrl: this.links.creatorReportLink(token) };
  }

  /** Rename, or turn a code off (it stops being accepted; past sign-ups still count). */
  @Roles('ADMIN')
  @Patch('admin/creators/:id')
  async update(@Param('id') id: string, @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>) {
    await this.findOrThrow(id);
    return this.prisma.influencer.update({ where: { id }, data: body, select: { id: true, code: true, name: true, active: true, createdAt: true } });
  }

  /** Issue a new report link. The old one stops working. */
  @Roles('ADMIN')
  @HttpCode(200)
  @Post('admin/creators/:id/report-link')
  async rotate(@Param('id') id: string) {
    await this.findOrThrow(id);
    const token = newReportToken();
    await this.prisma.influencer.update({ where: { id }, data: { reportTokenHash: hashReportToken(token) } });
    return { reportUrl: this.links.creatorReportLink(token) };
  }

  // ───────────── The creator's own page ─────────────

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('creators/report/:token')
  async report(@Param('token') token: string, @Res() res: Response): Promise<void> {
    const influencer = REPORT_TOKEN.test(token)
      ? await this.prisma.influencer.findUnique({ where: { reportTokenHash: hashReportToken(token) }, select: { id: true, code: true, name: true, active: true } })
      : null;
    if (!influencer) {
      this.page(res, 404, 'Report not found', '<p>This report link is not valid. Ask for a new one.</p>');
      return;
    }
    const stats = await this.referrals.stats(influencer.id);
    this.page(res, 200, `${influencer.name} · code ${influencer.code}`, this.reportBody(influencer, stats), `${escapeHtml(this.links.product)} · creator report`);
  }

  private async findOrThrow(id: string) {
    if (!z.uuid().safeParse(id).success) throw new NotFoundException('Creator not found.');
    const row = await this.prisma.influencer.findUnique({ where: { id }, select: { id: true } });
    if (!row) throw new NotFoundException('Creator not found.');
    return row;
  }

  private reportBody(influencer: { code: string; active: boolean }, s: InfluencerStats): string {
    const pct = (n: number) => (s.signups ? ` <span class="small">${Math.round((n / s.signups) * 100)}%</span>` : '');
    const row = (label: string, value: string) => `<tr><th>${escapeHtml(label)}</th><td>${value}</td></tr>`;
    const max = Math.max(1, ...s.weekly.map((w) => w.signups));
    const bars = s.weekly
      .map((w) => `<div class="bar"><span class="fill" style="height:${Math.round((w.signups / max) * 100)}%"></span><span class="n">${w.signups}</span><span class="w">${escapeHtml(w.week.slice(5))}</span></div>`)
      .join('');
    return `${influencer.active ? '' : '<p class="notice">This code is no longer accepted for new sign-ups. Past sign-ups still count.</p>'}
<table>
${row('Sign-ups with your code', `<b>${s.signups}</b>`)}
${row('In the last 30 days', String(s.signupsLast30Days))}
${row('Verified their email', String(s.verified) + pct(s.verified))}
${row('Set up their profile', String(s.setUp) + pct(s.setUp))}
${row('Trained in the last 30 days', String(s.activeLast30Days) + pct(s.activeLast30Days))}
${row('Paid at least once', String(s.paidEver) + pct(s.paidEver))}
${row('Paying subscribers now', String(s.payingNow) + pct(s.payingNow))}
${row('Taps on your store link', `${s.linkTaps.ios + s.linkTaps.android + s.linkTaps.web} <span class="small">iPhone ${s.linkTaps.ios} · Android ${s.linkTaps.android} · other ${s.linkTaps.web}</span>`)}
</table>
<h2>Sign-ups per week</h2>
<div class="chart">${bars}</div>
<p class="small">Totals only: you never see who used your code. People who later delete their account still count for the sign-up and anything they paid. Revenue will appear here once in-app purchases launch. Updated live; times in UTC.</p>`;
  }

  private page(res: Response, status: number, title: string, body: string, brand = `${escapeHtml(this.links.product)} · creator report`): void {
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
<title>${escapeHtml(title)} · ${product}</title>
<style>
  :root { color-scheme: light dark; --bg: #F4F0E9; --card: #FBF9F5; --text: #2B2A27; --muted: #6E6A63; --gold: #A87945; --line: #E4DED3; }
  @media (prefers-color-scheme: dark) { :root { --bg: #15130F; --card: #1E1B17; --text: #EEE8DE; --muted: #B3AB9E; --gold: #C99A62; --line: #2E2A24; } }
  body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
  main { max-width: 520px; margin: 0 auto; padding: 40px 16px; }
  .card { background: var(--card); border-radius: 14px; padding: 24px 20px; }
  .brand { font-size: 12px; letter-spacing: 2px; text-transform: uppercase; color: var(--gold); font-weight: 700; }
  h1 { font-size: 22px; margin: 8px 0 16px; }
  h2 { font-size: 15px; margin: 24px 0 8px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 10px 0; border-bottom: 1px solid var(--line); font-weight: 400; }
  th { text-align: left; color: var(--muted); }
  td { text-align: right; font-variant-numeric: tabular-nums; }
  .chart { display: flex; gap: 6px; align-items: flex-end; height: 140px; }
  .bar { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; font-size: 11px; color: var(--muted); }
  .fill { width: 100%; min-height: 2px; background: var(--gold); border-radius: 4px 4px 0 0; order: 1; }
  .n { order: 0; } .w { order: 2; margin-top: 4px; }
  .small { font-size: 13px; color: var(--muted); }
  .button { display: block; text-align: center; padding: 13px 16px; margin-top: 12px; border-radius: 10px; background: var(--gold); color: #fff; font-weight: 600; text-decoration: none; }
  .notice { background: var(--bg); padding: 10px 12px; border-radius: 8px; font-size: 14px; }
</style>
</head>
<body><main><div class="card">
<div class="brand">${brand}</div>
<h1>${escapeHtml(title)}</h1>
${body}
</div></main></body>
</html>`);
  }
}
