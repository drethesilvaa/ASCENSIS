import { Controller, Get, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AppLinks } from '../../common/app-links.js';
import { Public } from '../../common/auth.js';
import { escapeHtml, sendHtmlPage } from '../../common/html-page.js';
import { requestLang } from '../../common/i18n.js';
import type { Env } from '../../config/env.js';
import { privacyPolicyPt } from './privacy-policy.pt.js';

/** Bump when the text below changes in substance. */
const UPDATED = '16 December 2026';

/**
 * The public privacy policy (the link in the App Store and Google Play listings and in
 * Settings). It must match the store data declarations: if the app starts collecting
 * something new, update this page, the Google Play Data safety form and Apple's App Privacy.
 */
@Controller('privacy')
export class PrivacyPolicyController {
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
      sendHtmlPage(res, 200, { title: 'Política de privacidade', brand: this.links.product, product: this.links.product, index: true, lang: 'pt', body: privacyPolicyPt({ product, who: whoPt, contact: contactPt }) });
      return;
    }

    sendHtmlPage(res, 200, {
      title: 'Privacy policy',
      brand: this.links.product,
      product: this.links.product,
      index: true,
      body: `<p class="small">Last updated ${UPDATED}</p>
<p>${product} turns your real training into a game: your workouts build a character, ranks and quests. This policy explains what data the app collects, why, who it is shared with and the choices you have. Using the app is also governed by our <a href="terms">terms of use</a>.</p>
<p>${product} is provided by ${who} ("we"), the data controller. Contact us at ${contact}.</p>

<h2>The short version</h2>
<ul>
  <li>We collect what the app needs to work: your account, your training and the health data you choose to import.</li>
  <li>We do not sell your data, show ads or track you across other apps and websites.</li>
  <li>Friends see only what your Privacy settings allow. Full GPS routes are visible only to you unless you choose to share them.</li>
  <li>You can export your data or delete your account at any time.</li>
</ul>

<h2>What we collect</h2>
<ul>
  <li><b>Account:</b> email address, password (stored only as a secure hash), display name and an account ID.</li>
  <li><b>Profile:</b> sex, birth year, height, bodyweight, timezone, units and the sports you practise. Sex, birth year, height and weight are optional; they make scores fair across ages and body sizes.</li>
  <li><b>Training:</b> the activities, workouts, sets, distances, durations, personal records, assessments and notes you log or import.</li>
  <li><b>Health data</b>, only if you allow it in Apple Health or Health Connect: workouts, distance, elevation gained, heart rate, resting heart rate, heart rate variability, sleep, steps, water and calories burned. The only thing we write there is the workouts you record with our Apple Watch or Wear OS app, with their route and measurements. The watch app also reads your date of birth from Apple Health to set heart rate zones; it stays on the watch.</li>
  <li><b>Cycle tracking</b>, only if you turn it on: the days you log your period (flow), symptoms and short notes, and your settings for the feature. It is off by default.</li>
  <li><b>Location:</b> the GPS route of a workout you record live on your phone or watch, or one that Apple Health or Health Connect has and you allow us to read. For football and rugby it is also turned into a map of the time spent in each part of the pitch, which friends can see only if you share route maps. While you record a live outdoor session, your location is followed even with the screen locked or the app in the background, and this stops when you end the session. We do not follow your location at other times. When you share a session as a sticker, your phone may ask Apple or Google which town one point of the trimmed route is in.</li>
  <li><b>Photos:</b> your profile picture and the photos you attach to activities. The app only receives the photos you pick.</li>
  <li><b>Social activity:</b> friends, guilds, challenges, reactions, tags, blocks and reports you make.</li>
  <li><b>Imports:</b> workout history files you import from FitNotes, Hevy or Strong.</li>
  <li><b>Creator code:</b> if you sign up with a creator's code, which code you used.</li>
  <li><b>Device and diagnostics:</b> a push notification token for your device, and crash reports (device model, operating system, app version, the error and your account ID) and samples of how fast screens and requests are. Crash reports do not include your name or email.</li>
</ul>

<h2>Why we use it</h2>
<ul>
  <li><b>To run the app</b> (performing our agreement with you): your account, scores, levels, quests, friends, leaderboards and notifications.</li>
  <li><b>Health data</b> is used only to count your training and recovery toward your progress, on the basis of your explicit consent, which you give in Apple Health or Health Connect and can withdraw there at any time.</li>
  <li><b>Cycle tracking data</b> is health data (GDPR Art. 9). We process it because you use a feature you asked for (Art. 6(1)(b)) and only with your explicit consent (Art. 9(2)(a)), given in the app when you turn it on. It is used only to show you your own calendar and estimate, to protect your rest days and to offer optional gentle movement. It never changes a score, XP, Power or rank, and it is never shown to friends, guilds, coaches, organisations or our staff, never sent to analytics or crash reports, and never shared. You can withdraw consent at any time by turning the feature off, keeping or deleting your history.</li>
  <li><b>To keep the app safe and working</b> (our legitimate interest): preventing abuse and cheating, reviewing reported content and fixing crashes.</li>
  <li><b>Usage analytics</b>, only if you turn on “Share usage analytics” (your consent): which screens and actions you use, your account ID and your approximate country and city, never health data, notes, photos, names or emails. You can turn it off at any time in Settings → Privacy.</li>
  <li><b>To email you</b> about your account: verification, password resets and invitations. We do not send marketing email.</li>
</ul>
<p>Data from Apple HealthKit and Health Connect is never used for advertising or marketing, never sold, and never shared with third parties except the service providers below that run the app.</p>

<h2>Who can see it</h2>
<ul>
  <li><b>Other athletes:</b> your display name, picture, level and rank can appear in search, leaderboards and challenges. You can hide yourself from search and leaderboards in Settings → Privacy. In an organisation, your benchmark WOD bests are shown to its other members, grouped by the sex on your profile, only if you turn that on there, and you can turn it off at any time.</li>
  <li><b>Friends</b> you accept see what your Privacy settings allow: activity summaries, achievements, sticker book, recent activities, photos, personal records and routes (with the first and last 200 m cut off). One choice in Settings → Privacy sets how much of a session friends see: only the sport, date and duration; the full session with its numbers, kilometre splits, exercises, photos, match result (with set scores) and climbing grade; or the full session with maps. New accounts start with the full session; routes and records are off by default. Heart rate, effort and notes are never shared.</li>
  <li><b>Coaches and organisations:</b> only those you accept or join see the training data they need, and you can leave at any time.</li>
</ul>

<h2>Service providers</h2>
<p>These companies process data on our behalf, only to run the app, under contracts that require them to protect it:</p>
<ul>
  <li><b>Hetzner</b>: hosts our servers and database.</li>
  <li><b>Sentry</b>: crash reports.</li>
  <li><b>PostHog</b> (hosted in the EU): usage analytics, only if you turn it on.</li>
  <li><b>Expo</b>, <b>Apple</b> and <b>Google</b>: deliver push notifications.</li>
  <li><b>Resend</b>: sends account emails.</li>
  <li><b>Google Maps</b> (Android) and <b>Apple Maps</b> (iOS): draw route maps on your phone.</li>
  <li><b>Apple</b> and <b>Google</b>: app downloads and in-app purchases. We do not receive your card details.</li>
  <li><b>RevenueCat</b>: keeps track of your Pro, Coach and Organisations purchases, linked to your account id, so the app knows what you have.</li>
</ul>
<p>Some of these providers process data outside the European Economic Area, including in the United States. Those transfers are protected by the European Commission's Standard Contractual Clauses or an adequacy decision.</p>
<p>We share data with authorities only when the law requires it.</p>

<h2>How long we keep it</h2>
<ul>
  <li>Your data is kept while you have an account. When you delete your account, it is deleted immediately.</li>
  <li>Server logs and backups are removed within 30 days, and crash reports within 90 days.</li>
  <li>Cycle tracking data is kept until you delete it: one day, everything at once (Settings → Training preferences → Cycle), or with your account. Deleted data leaves our backups as they expire, within 30 days.</li>
  <li>If you signed up with a creator code, an anonymous record that someone used that code is kept so the creator can be paid.</li>
</ul>

<h2>Your choices and rights</h2>
<ul>
  <li><b>Access and export:</b> Settings → Your data.</li>
  <li><b>Correct:</b> edit your profile and activities in the app.</li>
  <li><b>Delete:</b> Settings → Delete account, or <a href="account-deletion">on the web</a>.</li>
  <li><b>Health data:</b> turn access off in Apple Health or Health Connect, or in Settings → Health data.</li>
  <li><b>Cycle tracking:</b> turn it off, or delete all of it, in Settings → Training preferences → Cycle. Your export includes it.</li>
  <li><b>Visibility:</b> Settings → Privacy. <b>Notifications:</b> Settings → Notifications.</li>
</ul>
<p>Depending on where you live (for example under the GDPR), you also have the right to object to or restrict processing and to data portability. To use any of these rights, contact us at ${contact}. You can also complain to the data protection authority in your country.</p>

<h2>Children</h2>
<p>You must be at least 13 to use ${product}, or older where your country's law requires it. Accounts of athletes under 18 do not appear in people search. If you believe a child under 13 has an account, contact us and we will delete it.</p>

<h2>Security</h2>
<p>All data is encrypted in transit (HTTPS). Passwords are stored only as secure hashes. No system is perfectly secure, but we work to protect your data and will tell you about a breach that affects you as the law requires.</p>

<h2>Changes</h2>
<p>If we change this policy, we will update the date at the top. For significant changes we will tell you in the app.</p>`,
    });
  }
}
