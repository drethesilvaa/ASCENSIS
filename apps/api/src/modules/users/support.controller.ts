import { Controller, Get, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AppLinks } from '../../common/app-links.js';
import { Public } from '../../common/auth.js';
import { escapeHtml, sendHtmlPage } from '../../common/html-page.js';
import { requestLang } from '../../common/i18n.js';
import type { Env } from '../../config/env.js';
import { supportPt } from './pages.pt.js';

/** The public support page (the App Store's required Support URL). */
@Controller('support')
export class SupportController {
  constructor(
    private readonly links: AppLinks,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Public()
  @Get()
  show(@Req() req: Request, @Res() res: Response): void {
    const product = escapeHtml(this.links.product);
    const support = this.config.get('SUPPORT_EMAIL', { infer: true });
    if (requestLang(req) === 'pt') {
      sendHtmlPage(res, 200, { title: `Suporte ${this.links.product}`, brand: this.links.product, product: this.links.product, index: true, lang: 'pt', body: supportPt({ product, support: support ? escapeHtml(support) : null }) });
      return;
    }
    const contact = support
      ? `<p>Email <a href="mailto:${escapeHtml(support)}">${escapeHtml(support)}</a>. Tell us the email you signed up with and what happened, with a screenshot if you can. We usually reply within two working days.</p>`
      : `<p>Use the developer contact shown on the App Store or Google Play listing. Tell us the email you signed up with and what happened, with a screenshot if you can.</p>`;

    sendHtmlPage(res, 200, {
      title: `${this.links.product} support`,
      brand: this.links.product,
      product: this.links.product,
      index: true,
      body: `<h2>Contact us</h2>
${contact}

<h2>Common questions</h2>
<h3>I forgot my password</h3>
<p>On the sign-in screen, tap <b>Forgot password?</b> and follow the link in the email we send you.</p>
<h3>I did not get the verification email</h3>
<p>Check your spam folder, then open the app and tap <b>Send the email again</b> on the verification notice.</p>
<h3>My workouts from Apple Health or Health Connect are missing</h3>
<p>Go to <b>Settings → Health data</b> and check that the connection is on and that ${product} is allowed to read workouts. Imports run when you open the app and once a day. The only thing ${product} writes to your health data is the workouts you record with its watch app.</p>
<h3>The session timer is not in my notification bar (Android)</h3>
<p>Allow notifications and physical activity access for ${product} in your phone's settings. The session keeps running in the app either way.</p>
<h3>A result was held for review</h3>
<p>Results that look unusual, or that were logged long after they happened, are checked before they count. Open the activity to see why. If you think it is a mistake, contact us.</p>
<h3>Refunds and subscriptions</h3>
<p>Purchases go through Apple or Google, who handle refunds: on the App Store at <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>, on Google Play under Payments and subscriptions. Manage or cancel subscriptions in your store account settings.</p>

<h2>Your data</h2>
<ul>
  <li><a href="privacy">Privacy policy</a></li>
  <li><a href="terms">Terms of use</a></li>
  <li><a href="account-deletion">Delete your account or some of your data</a></li>
</ul>`,
    });
  }
}
