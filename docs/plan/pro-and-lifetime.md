# Plan: free download, Ascensis Pro subscription and Lifetime unlock

Drafted 2026-12-16. Status: plan only, nothing built.

## Why

The app becomes a free download on iOS and Android. Coach and Organisations only reach a small group, so athletes need something to buy:

- **Pro**: an auto-renewing subscription, monthly or yearly.
- **Lifetime**: a one-time purchase that unlocks Pro for good.

The app hasn't been released (testers only), so nobody has paid for it and nobody needs free access in return. Testers can get Pro through `comp` if we want that.

## Prices (proposal, set in the stores)

| Product | Store type | Product id | Price |
|---|---|---|---|
| Pro monthly | auto-renewing subscription | `ascensis.pro.monthly` (Play: `ascensis.pro`, base plan `monthly`) | €3.99 |
| Pro yearly | auto-renewing subscription | `ascensis.pro.yearly` (Play: `ascensis.pro`, base plan `yearly`) | €29.99 |
| Lifetime | non-consumable (Play: one-time product) | `ascensis.pro.lifetime` | €49.99 Founder's (first 3 months), then €79.99 |

- 7-day free trial on both subscriptions, none on Lifetime.
- **Lifetime at €49.99 is only 1.67× the yearly price**, so anyone staying past about 18 months is better off on Lifetime, and that caps what we earn per user. Proposal: sell it as **"Founder's Lifetime" €49.99 for the launch window only**, then raise it to €79.99 (about 2.7× yearly). The founder label gives a fair reason for the later price.
- Expected conversions: 60 days of free history means history won't sell Pro in the first two months. Early sales will come from looks, stickers and the slot limits.
- Coach and Organisations keep their own prices. Proposed (decision 3): an active Coach plan includes Pro, and an Organisations plan gives Pro to the owner only, not to members. The API counts `pro` as active when the user has an active `coach` or `organisations` entitlement, so no extra store product is needed. Pro doesn't include Coach or Organisations.

## What's free and what's Pro

**Rule:** everything that earns progress stays free. Logging, XP, levels, ranks, attributes, friends, feed, rivalries, challenges, coaching as an athlete and joining organisations are all free. Pro adds depth and looks, never progress or power. The API still computes all progression either way.

### Feature audit (every screen under `apps/mobile/src/app/(app)`)

Some features must stay free whatever we decide:
- **Health and safety:** cycle tracking, health permissions, pause.
- **Legal:** privacy, blocking, the GDPR data export in `settings/data`, account deletion.
- **Core loop:** log, XP, ranks, attributes.
- **Social basics:** if friends can't join, the network doesn't grow.

Pro is **depth, history, more slots and looks**. Wherever a feature gets a limit, the free amount is enough to love the feature.

Legend: **Free**: no limit. **Free + Pro**: free with a limit, Pro removes it or adds depth. **Pro**: Pro only. **Paid plan**: Coach or Organisations (already built). **Staff**: internal only.

#### Core game

| Feature | Screens | Tier | Free / Pro split |
|---|---|---|---|
| Home, Quests, Character, Realm | `(tabs)/*` | Free | — |
| Logging (every sport, brick, week view) | `log/*` | Free | — |
| Sessions and activities, auto-detected activities | `sessions/[id]`, `activities/*` | Free | — |
| Activity tags | `activity-tags` | Free | — |
| Attributes | `attributes/*` | Free + Pro | Free: current values. Pro: history chart per attribute |
| Disciplines and sports pages | `disciplines/*`, `sports/[sport]` | Free + Pro | Free: overview. Pro: long-term trends |
| Assessments and baseline | `assessments/*` | Free | Tests feed progression, so they can't be paid |
| Power | `power` | Free + Pro | Free: current power. Pro: breakdown over time |
| Classes | `classes` | Free + Pro | Free: your class and what's next. Pro: every class's full path and what-if |
| Evolution (athlete profiles) | `evolution` | Free + Pro | Free: current and next profile. Pro: every profile and the ones you held |
| Heroes, lore | `heroes*`, `lore` | Free | Story and onboarding |
| Achievements, milestones, trophies | `achievements`, `milestones/*`, `trophies/*` | Free | Rewards must stay earnable |
| Belts, BJJ and rolls | `belt/*`, `bjj/*` | Free + Pro | Free: belt and roll log. Pro: roll stats over time |
| Climbing and other routes | `routes/*` | Free + Pro | Free: 10 saved routes. Pro: unlimited |
| Training preferences, start | `training-preferences`, `start` | Free | — |
| Pause (injury or holiday) | `pause` | Free | Health and fairness |

#### History and analytics (the main Pro value)

| Feature | Screens | Tier | Free / Pro split |
|---|---|---|---|
| History | `history` | Free + Pro | Free: last 60 days. Pro: everything. **Nothing is deleted** |
| Records (PRs) | `records` | Free + Pro | Free: current PRs. Pro: PR history and progression charts |
| Report (week, month, year) | `report` | Free + Pro | Free: week and month. Pro: year, year-in-review, comparisons |
| Body weight | `bodyweight` | Free + Pro | Free: logging, 60-day chart. Pro: full chart and trend line |
| Progress photos | `progress-photos` | Free + Pro | Free: 10 photos. Pro: unlimited, side-by-side compare |
| Progress log | `progress-log` | Free + Pro | Free: 60 days. Pro: all |
| Session export (CSV / GPX) | new | Pro | Separate from the GDPR export |

#### Social

| Feature | Screens | Tier | Free / Pro split |
|---|---|---|---|
| Feed, friends, players, notifications | `feed`, `friends`, `players/*`, `notifications` | Free | Network effect |
| Leaderboards | `leaderboards` | Free + Pro | Free: friends and global. Pro: filters (age, sport, country) |
| Rivalries and duels | `rivalries/*` | Free + Pro | Free: 2 active rivalries. Pro: unlimited |
| Challenges | `challenges/*` | Free + Pro | Free: join any, create 1 active. Pro: create unlimited, custom rules |
| Guilds | `guilds/*` | Free + Pro | Free: join up to 3, create 1. Pro: create more, guild events, goals and duels as owner |
| Reviews | `reviews/*` | Free | — |
| Stickers | `stickers*` | Free + Pro | Free: base pack. Pro: every pack (later: single packs as in-app purchases) |
| Appearance, profile | `appearance`, `profile/*` | Free + Pro | Free: default themes. Pro: extra themes, frames, titles |

#### Brain games

| Feature | Screens | Tier | Free / Pro split |
|---|---|---|---|
| Daily game | `games/daily` | Free | Daily habit |
| Sudoku, math | `games/sudoku`, `games/math` | Free + Pro | Free: 3 practice games a day. Pro: unlimited and harder levels |

#### Health and nutrition

| Feature | Screens | Tier | Notes |
|---|---|---|---|
| Cycle tracking | `cycle/*` | Free | Sensitive health data. Locking it would look bad and cause trouble in review |
| Meal plan (assigned by a coach) | `meal-plan` | Free | The coach pays |
| Health setup, integrations, import from other apps | `settings/health-setup`, `settings/integrations`, `settings/import` | Free | Import is how people switch to us |
| Watch app (log, live session) | watch | Free | — |

#### Coaching and organisations (already built)

| Feature | Screens | Tier |
|---|---|---|
| Being coached (invite, plans, workouts, check-ins) | `coach-invite`, `coach-plans/*`, `coach-workouts/*` | Free (athlete) |
| Coaching tools | `coaching/*` | Paid plan: Coach |
| Joining organisations, invitations | `organisations/join`, `organisation-invitations`, `organisations/[id]` | Free (member) |
| Running an organisation | `organisations/new`, `manage`, `invite`, `belts`, `template` | Paid plan: Organisations |
| Plans page | `plans` | Free (shows Pro, Coach and Organisations) |

#### Settings and account

| Feature | Screens | Tier |
|---|---|---|
| Settings, notifications, privacy, blocked, guide, troubleshoot | `settings/*` | Free |
| Data export (GDPR) and account deletion | `settings/data` | Free (required by law) |

#### Staff

`staff/*` (challenges, content, creators, features, organisations, reports, reviews, scheduler, subscriptions, verification): staff only, not sold. `staff/subscriptions` should show Pro and Lifetime too.

### Built (2026-12-16)

Stickers were moved to Pro-only by decision (sticker book, pinning, sticker share format). Attribute and power charts show the same 60 days as other history. Leaderboard sport boards count as filters. See `docs/STATUS.md` for what each screen does.

### Suggested first Pro batch

The ones that give the most value for the least build work:
1. **Full history** across history, records, report (year), body weight and progress log.
2. **Appearance**: themes, frames, titles, every sticker pack.
3. **Limits removed**: rivalries, challenges created, guilds created, routes, progress photos, practice games.

Then later: per-attribute and power charts, every class and evolution path, leaderboard filters, CSV/GPX export.

### Gating rules

- **Nothing is deleted when Pro ends.** It's only out of view and comes back on renewal. Over-limit items (a 3rd rivalry, an 11th photo) stay visible and usable. You just can't add a new one.
- **Friends never see a broken view because of someone else's tier.** A non-Pro friend still sees a Pro user's frame, theme and stickers.
- **Limits are checked in the API.** Each limit is a number in the API config, not in the app, so it can change without an app release.
- Limits only apply when `PRO_ENFORCED` is on.

## Build steps

All changes are additive (the API deploys first and old builds stay in use).

### 1. API (`apps/api`)

1. Add the migration `ALTER TYPE "PaidFeature" ADD VALUE 'pro'` and add `pro` to the enum in `schema.prisma`.
2. Add `pro` to `PAID_FEATURES` in `entitlements.service.ts`. `RevenueCatService` already loops over it. A Lifetime purchase comes back from RevenueCat with `expires_date: null`, and `latest()` already turns that into `expiresAt = null` (never expires), so Lifetime needs no extra code. Check this in a test.
3. The `@RequiresFeature('pro')` guard goes on Pro-only endpoints (exports, full-history ranges). Where an endpoint is shared, cut the date range or fields on the server instead of returning 402, so older builds don't break.
4. `GET /me/entitlements` already returns every feature. Make sure `pro` shows up with `active` and `expiresAt`, and add `lifetime: true` when `expiresAt` is null and the source is `store`.
5. **Separate flag `PRO_ENFORCED`** (default `false`), so Pro can go live without Coach and Organisations, and the other way round. While it's off, `pro` counts as active for everyone. That way testers see no change until launch.
6. Add e2e tests to `test/billing.e2e-spec.ts`: Pro subscription, Lifetime (no expiry), Pro ending, the flag off or on, and a `comp` grant.

### 2. RevenueCat and the stores

1. App Store Connect: put the two subscriptions in a "Pro" group with a 7-day trial, add one non-consumable (Lifetime), and fill in screenshots and review notes.
2. Play Console: add subscription `ascensis.pro` with base plans `monthly` and `yearly` (trial offer), and a one-time product `ascensis.pro.lifetime`.
3. RevenueCat: create entitlement `pro` with all three products attached. Create offering `pro` with packages `$rc_monthly`, `$rc_annual` and `$rc_lifetime`.
4. Change both store listings to a free download (paid → free can be done at any time before launch).

### 3. App (`apps/mobile`)

1. `services/purchases.ts`: `plansFor('pro')` also reads `offering.lifetime`, with period `'lifetime'` and no trial. Purchasing works the same way, then calls `POST /me/entitlements/refresh`.
2. `PaidGate.tsx` and the paywall: a Pro version showing three choices (yearly highlighted, with its saving against monthly; monthly; Lifetime). Add Restore purchases and links to terms and privacy (Apple requires them).
3. Add a `useHasPro()` hook built on the entitlements query, and use it to gate the features chosen above. The locked state shows a preview plus an "Unlock with Pro" button, never a blank screen.
4. `plans.tsx` / Settings: a Pro card showing the current state ("Pro until <date>", "Pro · Lifetime", or "Get Pro"), and a "Manage subscription" link to the store.
5. Haptics: `saved` on a successful purchase or restore, `tick` on choosing a plan (`cycleHaptics.ts`).
6. Text in English and pt-PT ("tu") in `apps/mobile/src/locales/`.
7. App Store rules: the paywall shows price, period, trial terms and auto-renew text, as required by guideline 3.1.2.

### 3b. Store-review and billing edge cases

- **Subscription → Lifetime double billing.** The stores don't cancel a running subscription when Lifetime is bought. If the user has an active store `pro` subscription, the Lifetime option and the screen after purchase tell them to cancel it, with a button that opens the store's subscription settings (`Purchases.showManageSubscriptions()` / `managementURL`).
- **Price shown most prominently.** The billed amount (`€29.99 / year`) is the largest price on the paywall. A "≈ €2.50 / month" breakdown is smaller and secondary.
- **Trial text only for people who can get it.** Use `checkTrialOrIntroductoryPriceEligibility` (iOS) and the package's intro offer (Android). Show "7-day free trial" only to eligible users, otherwise show the plain price.
- **Terms and privacy links** go both in the paywall and in App Store Connect metadata (EULA field or the app description), as guideline 3.1.2(c) requires.
- **Lifetime already owned:** hide the Lifetime button or replace it with "Owned". The Android SDK version is fine (`react-native-purchases` 11.0.4, so non-consumables aren't consumed by mistake).
- **Checked in the code:** `latest()` treats a null expiry as never expiring, and `EntitlementsService` sorts null expiry first. So Lifetime always beats an ended subscription or a `comp` grant. Keep an e2e test for "Lifetime + expired monthly + comp".

### 4. Docs

- `docs/BILLING.md`: update the model table (free download, Pro, Lifetime). Remove the €1.99 download maths and change creator commission to a share of the first year of Pro, Coach and Organisations revenue.
- `docs/API.md`: add `pro`, `lifetime` and the `PRO_ENFORCED` flag.
- Privacy policy and terms: add the auto-renewing subscription and one-time purchase sections (EN and PT).
- `docs/STATUS.md`: a dated entry.

### 5. Creator program follow-up (separate, after launch)

Creator attribution is already stored when someone signs up (`Referral` rows, with `firstPaidAt` set by the webhook), so past purchases can be matched to creators later. Sign-up with a code no longer means a sale. Add per-payment revenue rows from RevenueCat webhook events (`INITIAL_PURCHASE`, `RENEWAL`, `NON_RENEWING_PURCHASE`) so commission can be paid on real money. Until then, use RevenueCat's dashboard.

## Verification

- Engine and API unit tests, plus billing e2e (`pnpm db:up && pnpm test:e2e`).
- Web, against the local API (`pnpm api:reality`): locked states and the paywall layout in EN and pt-PT. Purchases can't run on web.
- Device: iOS sandbox tester and a Play licence tester buy monthly, yearly and Lifetime, then restore on a second install, then let a sandbox subscription expire (it renews every few minutes) and check that Pro turns off and the data comes back on renewal.
- Not checkable on web: haptics, store sheets.

## Order and rough size

1. API, flag and tests: about half a day
2. Store and RevenueCat setup (manual, in the consoles): about half a day, plus Apple review of the in-app products
3. Paywall, `useHasPro` and the Pro card: about a day
4. Gating the first batch of features: depends on the batch, about a day
5. Docs and policy: a couple of hours
6. Sandbox testing on both platforms: about half a day

## Open decisions

**Decided 2026-12-16 (all approved; free history set to 60 days):** ship the limits as proposed and adjust them from real usage. Keep €3.99 / €29.99. Coach includes Pro. Organisations gives Pro to the owner only, not to members. Testers get a 1-year `comp` (which also tests `comp` expiry in real life). **Decided 2026-12-16: Founder's pricing.** Lifetime is €49.99 as "Founder's Lifetime" for the first 3 months after the public launch, then €79.99. It's one product (`ascensis.pro.lifetime`) whose price is changed in both stores when the window ends. The paywall label comes from API config (`LIFETIME_FOUNDER_UNTIL`), so the "Founder's" label and the end date can be removed without an app release. **The price on screen is always the store's live `priceString` from the RevenueCat package, never a hardcoded €49.99.** Store price changes can land a few hours apart on iOS and Android, and this keeps the paywall from showing a price the store won't charge. Founders keep their Lifetime, and nothing changes for them afterwards.

1. ~~First Pro batch and free limits~~ Decided: the "Suggested first Pro batch" and the numbers in the audit tables (60 days, 2 rivalries, 1 challenge, 3/1 guilds, 10 routes, 10 photos, 3 games a day).
2. ~~Prices~~ Decided: €3.99 / €29.99 / Founder's Lifetime €49.99 → €79.99.
3. ~~Coach and Organisations include Pro?~~ Decided: Coach includes Pro, and Organisations gives Pro to the owner only, not to members.
4. ~~Free Pro for testers~~ Decided: a 1-year `comp`.

## Appendix: paywall copy (EN and pt-PT)

Received 2026-12-16, for the app step. Every price below is a placeholder. On screen it is always the store's `priceString`, and the `≈ / month` breakdown and the savings tag are computed from store prices and shown smaller than the billed price. Before adding these to `apps/mobile/src/locales/`, check the pt-PT words against the game's existing terms (for example the word used for "ranks" in `packages/engine/src/i18n/pt.ts`).

| Key | EN | pt-PT |
|---|---|---|
| eyebrow | ASCENSIS PRO | ASCENSIS PRO |
| headline | Go deeper into your training | Vai mais fundo no teu treino |
| sub | All logging, XP, ranks, attributes, and social basics stay free. Pro unlocks full history, custom look, and higher limits. | Todo o registo, XP, patentes, atributos e funções sociais básicas continuam gratuitos. O Pro desbloqueia o histórico completo, personalização visual e limites mais altos. |
| benefit.history | Full history & insights: complete session history, PR progression, annual reports, body weight trends, and progress log | Histórico completo e análise: histórico total de sessões, evolução de recordes pessoais, relatórios anuais, tendência de peso corporal e registo de progresso |
| benefit.look | Custom look & packs: extra themes, frames, profile titles, and every sticker pack | Visual e pacotes completos: temas extra, molduras, títulos de perfil e todos os pacotes de autocolantes |
| benefit.room | More room to grow: unlimited routes, progress photos, rivalries, and practice games, plus more challenges and guilds | Mais espaço para evoluir: rotas, fotos de progresso, rivalidades e jogos de treino ilimitados, além de mais desafios e guildas |
| yearly.tag | Best value · Save {pct}% | Melhor valor · Poupa {pct}% |
| yearly.name | Ascensis Pro Yearly | Ascensis Pro Anual |
| yearly.price | {price} / year | {price} / ano |
| yearly.perMonth | ≈ {price} / month | ≈ {price} / mês |
| yearly.trial | 7-day free trial, then {price} billed annually | 7 dias grátis e depois {price} cobrados por ano |
| yearly.noTrial | Billed annually at {price} | Cobrança anual de {price} |
| monthly.name | Ascensis Pro Monthly | Ascensis Pro Mensal |
| monthly.price | {price} / month | {price} / mês |
| monthly.trial | 7-day free trial, then {price} billed monthly | 7 dias grátis e depois {price} cobrados por mês |
| monthly.noTrial | Billed monthly at {price} | Cobrança mensal de {price} |
| lifetime.badge | Founder's | Fundador |
| lifetime.name | Ascensis Pro Lifetime | Ascensis Pro Vitalício |
| lifetime.nameFounder | Founder's Lifetime | Vitalício de Fundador |
| lifetime.billing | One-time payment · No recurring charge | Pagamento único · Sem renovação automática |
| lifetime.founderNote | Launch Founder's price, yours to keep forever. | Preço de lançamento para Fundadores, fica teu para sempre. |
| lifetime.activeSubWarning | You already have an active Pro subscription. Buying Lifetime won't cancel it automatically. Manage or cancel your subscription in your store settings so you aren't billed twice. | Já tens uma assinatura Pro ativa. Comprar o Vitalício não a cancela automaticamente. Gere ou cancela a tua assinatura nas definições da loja para evitares uma cobrança dupla. |
| lifetime.owned | Owned · Lifetime | Adquirido · Vitalício |
| cta.trial | Start 7-Day Free Trial | Experimentar 7 Dias Grátis |
| cta.continue | Continue | Continuar |
| cta.lifetime | Unlock Lifetime | Desbloquear Vitalício |
| restore | Restore purchases | Repor compras |
| manage | Manage subscription | Gerir assinatura |
| legal.renewal | Subscriptions automatically renew unless canceled at least 24 hours before the end of the current period. Your store account will be charged for renewal within 24 hours prior to the end of the current period. Any unused portion of a free trial is forfeited when you purchase a subscription. You can manage or cancel your subscription anytime in your App Store or Google Play account settings. Nothing you've logged or created is deleted if Pro ends. | As assinaturas renovam automaticamente, salvo se cancelares pelo menos 24 horas antes do fim do período atual. A cobrança da renovação na tua conta da loja ocorre nas 24 horas anteriores ao fim do período atual. Qualquer parte não utilizada de um período de teste gratuito é perdida ao adquirires uma assinatura. Podes gerir ou cancelar a tua assinatura a qualquer momento nas definições da conta da App Store ou do Google Play. Nada do que registaste ou criaste é apagado se o Pro terminar. |
| legal.terms | Terms of Use (EULA) | Termos de Utilização (EULA) |
| legal.privacy | Privacy Policy | Política de Privacidade |

App Review notes: say where Restore purchases and the subscription terms are, and use the same terms and privacy URLs as App Store Connect.
