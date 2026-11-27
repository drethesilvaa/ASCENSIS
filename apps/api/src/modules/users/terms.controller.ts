import { Controller, Get, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AppLinks } from '../../common/app-links.js';
import { Public } from '../../common/auth.js';
import { escapeHtml, sendHtmlPage } from '../../common/html-page.js';
import { requestLang } from '../../common/i18n.js';
import type { Env } from '../../config/env.js';
import { termsPt } from './terms.pt.js';

/** Bump when the text below changes in substance. */
const UPDATED = '23 November 2026';

/**
 * The public terms of use (the link in the store listings and in Settings).
 * When subscriptions launch, the "Coach and Organisations plans" section must
 * match what the paywall sells.
 */
@Controller('terms')
export class TermsController {
  constructor(
    private readonly links: AppLinks,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Public()
  @Get()
  show(@Req() req: Request, @Res() res: Response): void {
    const product = escapeHtml(this.links.product);
    const legalName = this.config.get('LEGAL_NAME', { infer: true });
    const support = this.config.get('SUPPORT_EMAIL', { infer: true });
    const who = legalName ? escapeHtml(legalName) : `the developer of ${product}`;
    const contact = support
      ? `<a href="mailto:${escapeHtml(support)}">${escapeHtml(support)}</a>`
      : 'the developer contact shown on the App Store or Google Play listing';

    if (requestLang(req) === 'pt') {
      const whoPt = legalName ? escapeHtml(legalName) : `o programador do ${product}`;
      const contactPt = support ? contact : 'o contacto do programador indicado na App Store ou no Google Play';
      sendHtmlPage(res, 200, { title: 'Termos de utilização', brand: this.links.product, product: this.links.product, index: true, lang: 'pt', body: termsPt({ product, who: whoPt, contact: contactPt }) });
      return;
    }

    sendHtmlPage(res, 200, {
      title: 'Terms of use',
      brand: this.links.product,
      product: this.links.product,
      index: true,
      body: `<p class="small">Last updated ${UPDATED}</p>
<p>These terms are an agreement between you and ${who} ("we") for the use of ${product}. By creating an account or using the app you accept them. Please also read our <a href="privacy">privacy policy</a>, which explains how we handle your data.</p>

<h2>1. The app</h2>
<p>${product} turns your real training into a game: the activities you log or import build a character with levels, ranks, quests and achievements, and you can train alongside friends, guilds, coaches and organisations.</p>
<p><b>Scores are game scores.</b> Levels, ranks, attribute scores and benchmarks are for motivation and fun. They are not medical, health or professional coaching advice and are not validated measurements. Talk to a doctor before starting a new training programme, and stop and get help if you feel pain, dizziness or shortness of breath. You train at your own risk.</p>

<h2>2. Your account</h2>
<ul>
  <li>You must be at least 13, or older where the law of your country requires it. If you are under the age of majority, a parent or guardian must agree to these terms.</li>
  <li>Give a real email address, keep your password private and tell us if you think someone else is using your account. You are responsible for what happens in your account.</li>
  <li>One account per person. Accounts cannot be sold or transferred.</li>
</ul>

<h2>3. Price, purchases and refunds</h2>
<ul>
  <li>${product} is a paid download. The price is shown on the App Store or Google Play and includes all athlete features, challenges and updates to the app.</li>
  <li>Purchases are made through Apple or Google and are subject to their terms. Refunds are handled by them: on the App Store at <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>, on Google Play under Play Store → Payments and subscriptions → Budget and history, or by following Google Play's refund policy.</li>
  <li>If you live in the EU or the UK: the app is digital content supplied immediately after purchase. By starting the download you agree to immediate supply and acknowledge that you lose the 14-day right of withdrawal once the download begins. Your legal rights if the app is faulty are not affected.</li>
</ul>

<h2>4. Coach and Organisations plans</h2>
<p>Tools for coaches and organisations may require a monthly subscription, bought in the app through Apple or Google. When they are offered:</p>
<ul>
  <li>The price and what is included are shown before you buy. Payment is charged to your Apple or Google account.</li>
  <li>Subscriptions renew automatically each month unless you turn off auto-renew at least 24 hours before the end of the current period. You can manage or cancel them in your App Store or Google Play account settings.</li>
  <li>Cancelling stops the next renewal; you keep access until the end of the period you paid for. Deleting your account does not cancel a subscription.</li>
  <li>An organisation's plan covers its co-organisers and members while the owner's subscription is active.</li>
</ul>

<h2>5. Fair play</h2>
<p>${product} only works if results are real. You agree not to:</p>
<ul>
  <li>log activities you did not do, inflate results or use tools to fake training data;</li>
  <li>harass, threaten, impersonate or discriminate against anyone;</li>
  <li>post content that is illegal, sexual, violent, hateful or infringes someone else's rights, or photos of people without their permission;</li>
  <li>use the app to advertise or spam, or misuse creator codes;</li>
  <li>access the service by automated means, interfere with it, or try to get around its security or limits.</li>
</ul>
<p>Results may be held for review, and we may ask for proof. We may remove content, reset results, or suspend or close accounts that break these rules, and will tell you why unless the law or safety prevents it. You can report or block any athlete from their profile, and report any post or photo from its ⋯ menu. We review reports within 24 hours and remove content that breaks these rules.</p>

<h2>6. Your content</h2>
<p>You own what you post: photos, notes, captions and activities. You give us a worldwide, non-exclusive, royalty-free licence to host, store, display and process it only to run and improve the app and to show it to the people your privacy settings allow. The licence ends when you delete the content or your account, except for copies others already shared or that we must keep by law. Make sure you have the right to post what you share.</p>

<h2>7. Coaches, organisations and creators</h2>
<ul>
  <li>Coaches and organisations see your data only when you accept them or join, and only as described in the app. They are independent of us and responsible for their own advice.</li>
  <li>Creator codes are run by independent creators. Using a code gives you a badge on your profile; it does not change the price you pay.</li>
</ul>

<h2>8. Health data and other services</h2>
<p>If you connect Apple Health or Health Connect, the app reads the data you allow, as described in the privacy policy. Those services, the app stores and maps are provided by Apple and Google under their own terms.</p>

<h2>9. Our app and changes to it</h2>
<p>The app, its game design, art, text and software belong to us or our licensors. We give you a personal, non-transferable licence to use it for your own non-commercial training while these terms apply. We keep improving ${product} and may change or remove features, but we will not take away the core of what you paid for without good reason. We aim to keep the service running, but it may sometimes be unavailable.</p>

<h2>10. Ending these terms</h2>
<p>You can stop at any time by deleting your account in Settings or on the <a href="account-deletion">account deletion page</a>. We may suspend or close an account for a serious or repeated breach of these terms, or if the law requires it.</p>

<h2>11. Liability</h2>
<p>Nothing in these terms limits liability that cannot be limited by law, including for death or personal injury caused by negligence, or for fraud, or your rights as a consumer. Otherwise, we are not liable for losses that were not foreseeable, for injuries from training you choose to do, or for losses caused by your breach of these terms, and our total liability to you is limited to the amount you paid for the app and any subscription in the 12 months before the claim.</p>

<h2>12. Changes to these terms</h2>
<p>If we change these terms, we will update the date at the top and, for important changes, tell you in the app before they apply. If you don't agree, you can delete your account.</p>

<h2>13. Law and disputes</h2>
<p>These terms are governed by the law of the country where ${who} is established. If you are a consumer, you also keep the protection of the mandatory laws of the country where you live and can bring a claim in its courts. If you have a problem, contact us first at ${contact}; most issues can be solved quickly.</p>

<p class="small">For Apple devices: these terms are between you and us, not Apple. Apple is not responsible for the app or its content, has no obligation to provide support for it, and is a third-party beneficiary of these terms with the right to enforce them against you.</p>`,
    });
  }
}
