import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, HttpCode, NotFoundException, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { requestLang, trFor } from '../../common/i18n.js';
import { organisationPhotoPath } from '../users/photo.js';
import { z } from 'zod';
import { AppLinks } from '../../common/app-links.js';
import { type AuthUser, CurrentUser, Public, Roles } from '../../common/auth.js';
import { escapeHtml, sendHtmlPage } from '../../common/html-page.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { codeSchema, findActiveInfluencer, hashReportToken, newReportToken, normaliseCode, REFERRAL_WINDOW_DAYS } from './codes.js';
import { type InfluencerStats, ReferralsService } from './referrals.service.js';

const createSchema = z.object({ code: codeSchema, name: z.string().trim().min(1).max(80) });
const updateSchema = z.object({ name: z.string().trim().min(1).max(80).optional(), active: z.boolean().optional() });
const attachSchema = z.object({ code: codeSchema });
/** The creator's account, by id or by the email they signed up with. */
const clubSchema = z
  .object({ userId: z.uuid().optional(), email: z.string().trim().toLowerCase().pipe(z.email()).optional(), name: z.string().trim().min(2).max(100).optional() })
  .refine((b) => !!b.userId !== !!b.email, { message: 'Give the account id or its email.', path: ['email'] });
/** What anyone can see of a creator club before joining: it is a public figure's community. */
interface ClubPreview { id: string; name: string; bio: string; photoUrl: string | null; accentColor: string | null; members: number }
const REPORT_TOKEN = /^[A-Za-z0-9_-]{20,128}$/;
/** Link previews and crawlers open links too; they are not people tapping. */
const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|discord|slack|embedly|curl|wget/i;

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
  async check(@Param('code') code: string): Promise<{ valid: boolean; code: string; name: string | null; club: ClubPreview | null }> {
    const influencer = await findActiveInfluencer(this.prisma, code);
    return { valid: !!influencer, code: normaliseCode(code), name: influencer?.name ?? null, club: influencer?.club ? await this.clubPreview(influencer.club.id) : null };
  }

  /**
   * A creator club's share link (bio, stories, QR code). The page opens the club
   * in the app, where joining is one tap; without the app it offers the stores
   * and the code to enter at sign-up. Taps count like the store link's.
   */
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('c/:code')
  async clubLink(@Req() req: Request, @Param('code') raw: string, @Headers('user-agent') userAgent: string | undefined, @Res() res: Response): Promise<void> {
    const lang = requestLang(req);
    const t = (text: string) => escapeHtml(trFor(lang, text));
    const influencer = await findActiveInfluencer(this.prisma, raw);
    const agent = userAgent ?? '';
    if (!influencer?.club) {
      this.page(res, 404, trFor(lang, 'Club not found'), `<p>${t('This club link is not valid any more. Ask the creator for a new one.')}</p>`, this.links.product);
      return;
    }
    const platform = /iPhone|iPad|iPod/i.test(agent) ? 'ios' : /Android/i.test(agent) ? 'android' : 'web';
    if (!BOT.test(agent)) {
      const field = platform === 'ios' ? 'iosTaps' : platform === 'android' ? 'androidTaps' : 'webTaps';
      await this.prisma.influencer.update({ where: { id: influencer.id }, data: { [field]: { increment: 1 } } }).catch(() => undefined);
    }
    const preview = await this.clubPreview(influencer.club.id);
    const appStore = this.links.appStoreUrl(influencer.code);
    const playStore = this.links.playStoreUrl(influencer.code);
    const stores = [
      platform !== 'android' ? (appStore ? `<a class="button secondary" href="${escapeHtml(appStore)}">${t('Download on the App Store')}</a>` : `<p class="small">${t('Coming soon to the App Store.')}</p>`) : '',
      platform !== 'ios' ? `<a class="button secondary" href="${escapeHtml(playStore)}">${t('Get it on Google Play')}</a>` : '',
    ].join('\n');
    const members = preview.members === 1 ? t('1 member') : escapeHtml(trFor(lang, `${preview.members} members`));
    const name = escapeHtml(influencer.club.name);
    this.page(
      res,
      200,
      influencer.club.name,
      `<p class="small">${escapeHtml(trFor(lang, `A creator club by ${influencer.name}`))} · ${members}</p>
${preview.bio ? `<p>${escapeHtml(preview.bio)}</p>` : ''}
<a class="button" href="${escapeHtml(this.links.clubAppLink(influencer.code))}">${t('Open the club in the app')}</a>
<p class="small">${escapeHtml(trFor(lang, `No app yet? Get it, then enter the creator code ${influencer.code} when you sign up and tick Join ${influencer.club.name}.`)).replace(escapeHtml(influencer.code), `<b>${escapeHtml(influencer.code)}</b>`).replace(name, `<b>${name}</b>`)}</p>
${stores}`,
      this.links.product,
    );
  }

  /** Which creator code this account used, and whether one can still be added. */
  @Get('me/referral')
  async mine(@CurrentUser() user: AuthUser) {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { createdAt: true, referral: { select: { createdAt: true, influencer: { select: { code: true, name: true, active: true, club: { select: { id: true, name: true } } } } } } } });
    const canAdd = !row.referral && Date.now() - row.createdAt.getTime() < REFERRAL_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    // The club of the creator this account signed up with, so the app can offer to join it.
    const club = row.referral?.influencer.active ? row.referral.influencer.club : null;
    const member = club ? !!(await this.prisma.organisationMember.findUnique({ where: { organisationId_userId: { organisationId: club.id, userId: user.id } }, select: { userId: true } })) : false;
    return { code: row.referral?.influencer.code ?? null, name: row.referral?.influencer.name ?? null, referredAt: row.referral?.createdAt ?? null, canAdd, club: club ? { ...club, member } : null };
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
    const club = influencer?.club ? ` and tick <b>Join ${escapeHtml(influencer.club.name)}</b>` : '';
    const tip = code ? `<p>When you create your account, enter the creator code <b>${escapeHtml(code)}</b>${club}.</p>` : '';
    this.page(res, 200, `Get ${this.links.product}`, `${influencer ? `<p>${escapeHtml(influencer.name)} invited you to ${product}.</p>` : ''}${tip}${buttons}`, this.links.product);
  }

  // ───────────── Staff ─────────────

  @Roles('ADMIN')
  @Get('admin/creators')
  async list() {
    const rows = await this.prisma.influencer.findMany({ orderBy: { createdAt: 'asc' }, select: { id: true, code: true, name: true, active: true, createdAt: true, club: { select: { id: true, name: true, ownerId: true, owner: { select: { profile: { select: { displayName: true } } } }, _count: { select: { members: true } } } } } });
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

  /**
   * Give a creator their club, owned by their own account. Fans join it with the
   * creator's code. The owner gets the Organisations plan free, as part of the deal.
   */
  @Roles('ADMIN')
  @Post('admin/creators/:id/club')
  async createClub(@CurrentUser() admin: AuthUser, @Param('id') id: string, @Body(new ZodPipe(clubSchema)) body: z.infer<typeof clubSchema>) {
    await this.findOrThrow(id);
    const influencer = await this.prisma.influencer.findUniqueOrThrow({ where: { id }, select: { id: true, code: true, name: true, club: { select: { id: true } } } });
    if (influencer.club) throw new ConflictException('This creator already has a club.');
    const owner = await this.prisma.user.findUnique({ where: body.userId ? { id: body.userId } : { email: body.email! }, select: { id: true, profile: { select: { displayName: true } } } });
    if (!owner) throw new NotFoundException('No account with that email. The creator needs to sign up first.');
    const ownerId = owner.id;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const club = await tx.organisation.create({ data: { ownerId, name: body.name ?? `${influencer.name}'s club`, kind: 'creator', influencerId: influencer.id }, select: { id: true, name: true, kind: true, ownerId: true, influencerId: true } });
        await tx.organisationMember.create({ data: { organisationId: club.id, userId: ownerId, role: 'organiser' } });
        await tx.entitlement.upsert({
          where: { userId_feature_source: { userId: ownerId, feature: 'organisations', source: 'comp' } },
          create: { userId: ownerId, feature: 'organisations', source: 'comp', expiresAt: null, reference: `Creator club ${influencer.code}`, grantedBy: admin.id },
          update: { expiresAt: null, reference: `Creator club ${influencer.code}`, grantedBy: admin.id },
        });
        return { ...club, ownerName: owner.profile?.displayName ?? null };
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('This creator already has a club.');
      throw error;
    }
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
    this.page(res, 200, `${influencer.name} · code ${influencer.code}`, this.reportBody(influencer, stats));
  }

  private async clubPreview(id: string): Promise<ClubPreview> {
    const club = await this.prisma.organisation.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, bio: true, photoId: true, accentColor: true, _count: { select: { members: true } } } });
    return { id: club.id, name: club.name, bio: club.bio, photoUrl: organisationPhotoPath(club.photoId), accentColor: club.accentColor, members: club._count.members };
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

  private page(res: Response, status: number, title: string, body: string, brand = `${this.links.product} · creator report`): void {
    sendHtmlPage(res, status, { title, brand, body, product: this.links.product });
  }
}
