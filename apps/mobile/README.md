# Releasing the Ascensis apps (iOS and Android)

This guide covers getting the mobile apps onto phones: TestFlight for iPhone and Google Play for Android. Deploying the API (Render) is covered in [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md).

## What gets released

One codebase produces two apps. `APP_VARIANT` picks the edition (see `app.config.ts`).

| App | Edition | Bundle / package id | EAS build + submit profile | API |
|---|---|---|---|---|
| **Ascensis** | `fantasy` | `com.ascensis.app` | `production` | `EXPO_PUBLIC_API_URL` from the EAS `production` environment |
| **Ascensis Reality** | `reality` | `com.ascensis.reality` | `production-reality` | `EXPO_PUBLIC_REALITY_API_URL` in `eas.json` |

Each app is published on both stores, so a full release is **4 builds**: 2 apps × iOS and Android. Builds run on Expo's servers (EAS), so you don't need Xcode or Android Studio to release.

---

## Quick release (after the one-time setup)

From the repository root:

```bash
pnpm release:mobile
```

This builds **both apps for iOS and Android at the same time**. Each build is uploaded to its store as soon as it finishes. While it runs, a live board shows every step:

```
Ascensis release · 14m 05s elapsed

App                 Platform  Build                     Time      Store upload
Ascensis            ios       ✔ built                   12m 40s   uploading… 1m 25s
Ascensis            android   building                  14m 05s   after build
Ascensis Reality    ios       ✔ built                   11m 58s   ✔ uploaded
Ascensis Reality    android   waiting for a builder               after build

  Ascensis Reality ios: Apple is processing it (5–30 min); then it appears in TestFlight.
```

When everything is done it prints a summary with a link to each build. It exits with code `1` if any step failed. A full log of every command and its output is written to `apps/mobile/release-logs/` (git-ignored).

### Options

| Command | What it does |
|---|---|
| `pnpm release:mobile` | Both apps, iOS + Android, build and upload |
| `pnpm release:mobile --edition reality` | Only Ascensis Reality (`fantasy`, `reality` or `both`) |
| `pnpm release:mobile --platform ios` | Only iOS (`ios`, `android` or `all`) |
| `pnpm release:mobile --no-submit` | Build only. Upload later with `eas submit` (see below). |
| `pnpm release:mobile --what-to-test "New splash"` | Text shown to testers in TestFlight |
| `pnpm release:mobile --check` | Only run the checks (Expo login, uncommitted changes, store settings). Starts nothing. |
| `pnpm release:mobile --help` | Show all options |

**Good to know**
- Builds use the files on your disk, **including uncommitted changes**. The checks warn you about them. Commit first so every build matches a commit.
- **Ctrl+C only stops watching.** The builds keep running on EAS. Follow them at <https://expo.dev/accounts/silky-rosacea/projects/ascensis/builds>.
- Builds usually take 10–25 minutes. Waiting for a free builder can add more on the free Expo plan.
- Build numbers go up automatically (`autoIncrement` with `appVersionSource: remote`).

### Telling testers a new build is out

After each successful upload, the script records the build on the API. Testers running an older build number then see an "update available" card in the app: Android straight away, iOS 30 minutes later, once Apple has processed it. The button opens TestFlight on iOS and the Play listing on Android.

One-time setup:
1. On the API (Coolify), set `RELEASE_TOKEN` to a random string of 32+ characters and `APP_IOS_UPDATE_URL=itms-beta://`.
2. In the shell that runs releases, export the same token: `export ASCENSIS_RELEASE_TOKEN=…` (for example in `~/.zshrc`).

If the token is missing, the upload still works and the board says testers were not told. Uploaded a build by hand with `eas submit`? Run `pnpm release:mobile --announce <EAS build id>`. Use `--no-announce` to upload without telling anyone.

Only builds that include this check can show the card, so testers on older builds still need TestFlight's own notification once.

### Do I need a new build at all?

Most changes don't. Code-only changes (TypeScript/React, text, styles, logic) can be sent to installed apps **over the air** in about a minute:

```bash
cd apps/mobile
APP_VARIANT=reality npx eas-cli update --channel production-reality --message "Fix photo upload"
```

You **do** need a new build (`pnpm release:mobile`) when you change any of these:
- `app.json` / `app.config.ts`: permissions, plugins, the splash screen, the icon, the name
- a native package: anything added with `npx expo install` that has native code
- the `version` in `app.json`. The runtime version follows the app version, so over-the-air updates only reach builds with the same `version`.

---

## One-time setup

Do this once per app. After that, `pnpm release:mobile` runs without any questions.

### 1. Expo

```bash
npx eas-cli login          # account: silkyrosacea, owner of the silky-rosacea organisation
npx eas-cli env:list --environment production   # must show EXPO_PUBLIC_API_URL
```

If `EXPO_PUBLIC_API_URL` is missing, follow step 2 of [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md).

### 2. iOS: App Store Connect and TestFlight

You need an Apple Developer account (paid). Run each command **in a normal terminal**: it asks for your Apple password and a 2FA code.

**a) Signing certificates.** The first build creates them. It must be interactive:

```bash
cd apps/mobile
APP_VARIANT=reality npx eas-cli build -p ios --profile production-reality
```

Answer **Yes** to logging in to Apple, generating a Distribution Certificate, generating a Provisioning Profile (asked for the app *and* its widget extension), and setting up Push Notifications. EAS stores everything on its servers, so later builds need no questions.

**b) The app record and upload key.** The first upload must also be interactive:

```bash
APP_VARIANT=reality npx eas-cli submit -p ios --profile production-reality --latest
```

- **Create the app in App Store Connect?** → **Yes**. If the name is taken, choose another store name; it only affects the listing.
- **Generate an App Store Connect API key?** → **Yes**. EAS stores the key and uses it for every later upload.

**c) Save the App Store Connect app id** so later uploads need no questions. In App Store Connect, open the app → **App Information** → **Apple ID** (a number such as `6741234567`). Add it to `eas.json`:

```json
"submit": {
  "production":         { "ios": { "ascAppId": "<Ascensis Apple ID>" } },
  "production-reality": { "ios": { "ascAppId": "<Ascensis Reality Apple ID>" } }
}
```

Until this is set, `pnpm release:mobile` still **builds** iOS but skips the upload and tells you why.

**d) Testers.** In App Store Connect → the app → **TestFlight** → **Internal Testing**, create a group and add yourself (and anyone else on the team). New builds appear there after Apple finishes processing them (5–30 minutes).

### 3. Android: Google Play Console

**a) Create each app** in the [Play Console](https://play.google.com/console): **Create app**, once for `com.ascensis.app` and once for `com.ascensis.reality`.

**b) Upload the first build by hand.** Google requires the very first `.aab` of a new app to be uploaded in the browser:
1. Open the build on expo.dev and download the `.aab`.
2. In the Play Console → **Testing → Internal testing → Create new release**, upload it.

After this, every upload can be automatic.

**c) Upload key for EAS (a Google service account).**
1. In Google Cloud Console, create a service account and a **JSON key** for it. Expo's step-by-step guide: <https://github.com/expo/fyi/blob/main/creating-google-service-account.md>.
2. In the Play Console → **Users and permissions**, invite the service account's email and give it release rights for both apps.
3. Give the key to EAS. Either option works:
   - **Store it on EAS (recommended).** Run `npx eas-cli credentials -p android`, choose the app, then **Google Service Account → Upload a key**. Do this for both package ids.
   - **Keep it on disk.** Save it as `apps/mobile/google-service-account.json`, add that file to `.gitignore` (**never commit it**), and reference it in `eas.json`:
     ```json
     "production": { "android": { "serviceAccountKeyPath": "./google-service-account.json", "track": "internal" } }
     ```

Builds are uploaded to the **internal** testing track by default. Testers you add under **Internal testing → Testers** get them through a Play Store opt-in link.

**d) Store listing requirements** (needed before any public release):
- **App icon:** 512×512 PNG. Use `assets/images/play-store-icon.png`.
- **Feature graphic:** 1024×500.
- **Health apps declaration:** under **App content → Health apps**, declare the Health Connect data the app reads (exercise, sleep, steps, heart rate, heart rate variability, hydration, distance, elevation gained, active calories burned), including **background access**, which the daily sync uses.
- **Privacy policy URL.**

---

## Uploading a build without rebuilding

```bash
cd apps/mobile
APP_VARIANT=reality npx eas-cli submit -p ios     --profile production-reality --latest
APP_VARIANT=reality npx eas-cli submit -p android --profile production-reality --latest
```

Use `--id <build id>` instead of `--latest` to upload a specific build. The id is in the build's URL on expo.dev.

> Only Reality is built (`com.ascensis.reality`); the fantasy edition is retired and has no build profiles. `APP_VARIANT=reality` is kept in these commands for clarity, and `app.config.ts` always configures Reality.

---

## Crash reports and analytics (Sentry and PostHog)

Both are built in and **switched off until their keys are set**. Without keys, nothing is sent and nothing breaks.

| Tool | What it does in Ascensis | Who it applies to |
|---|---|---|
| **Sentry** | Crash and error reports from the app and the API | Everyone, in release builds. Reports contain the error, device and OS, and the internal account id; never email, name, IP, request bodies or health data. |
| **PostHog** | Screen views and a few actions: `signed_up`, `signed_in`, `signed_out`, `permissions_prompt_answered`, `health_connected`, `activity_logged` (category only), `event_photo_added`, `quest_claimed` | **Opt-in only.** It starts off, and the athlete turns it on in the first-run prompt or **Settings → Privacy → Share usage analytics**. Session replay is off. |

The code is in `src/services/monitoring.ts` (app) and `apps/api/src/common/monitoring.ts` (API). Add new events to the `AnalyticsEvent` type there. **Never put health values, notes or free text in an event.**

### Setup

**1. Sentry** (free Developer plan: it never bills you; events over the monthly allowance are dropped, not charged). Already done:
- Organization `silky-rosacea` (EU region) with projects **`ascensis-mobile`** (React Native) and **`ascensis-server`** (NestJS).
- The mobile DSN and `SENTRY_ORG` / `SENTRY_PROJECT` are set in the EAS `production` and `preview` environments.
- The API reads `SENTRY_DSN` from `apps/api/.env` locally. A test error from the local API was confirmed in Sentry.

Still to do:
1. **API on Render.** Open the Render dashboard → `ascensis-api` (and `ascensis-reality-api`) → **Environment**, and add `SENTRY_DSN` with the DSN of `ascensis-server` (`sentry dsn list silky-rosacea/ascensis-server`). Then redeploy.
2. **Readable app stack traces.** In Sentry → Settings → **Auth Tokens**, create an organization token (free), then add it to EAS. Don't paste it in chat.
   ```bash
   cd apps/mobile
   npx eas-cli env:create --environment production --name SENTRY_AUTH_TOKEN --value "<token>" --visibility sensitive
   npx eas-cli env:create --environment preview    --name SENTRY_AUTH_TOKEN --value "<token>" --visibility sensitive
   ```
   With the token set, each EAS build uploads its source maps. Without it, builds still succeed (`app.config.ts` only loads Sentry's build step when the token exists), but app stack traces are minified.
3. **Confirm the app.** The app only reports from release builds. After the next build, force a crash once, or check that a real one shows up under **Issues → ascensis-mobile**.

How it's configured:
- **API:** `apps/api/src/instrument.ts`, loaded first with `node --import` (needed for tracing in this ESM app) and `--enable-source-maps`, so stack traces point at the `.ts` lines. `dataCollection` turns off user info, IP, headers, cookies, bodies, query parameters, database query data and local variables. 10% of requests are traced in production. `SentryModule` and `@SentryExceptionCaptured()` capture unexpected errors, and 5xx HttpExceptions are reported too.
- **App:** `src/services/monitoring.ts`. Errors, logs, and Expo Router navigation tracing at 10% (templated route names only). Session Replay and profiling are off.

**2. PostHog** (free: 1M events a month, hard-capped without a card). Already done:
- EU cloud project. `EXPO_PUBLIC_POSTHOG_KEY` and `EXPO_PUBLIC_POSTHOG_HOST=https://eu.i.posthog.com` are set in the EAS `production` and `preview` environments.
- In the project's onboarding, autocapture, heatmaps, web vitals, Session Replay and data-warehouse sources were all left off.
- In PostHog → Settings → Project, turn on **Discard client IP data**.

The app sends events only for users who opted in. To use a different project, replace both variables with `eas-cli env:update`.

**3. Rebuild.** The keys are read when the app is built, so run `pnpm release:mobile`. Over-the-air updates can also deliver new `EXPO_PUBLIC_*` values (publish with `eas update --environment production`), but only to builds that already contain the Sentry and PostHog packages, meaning builds made after this change.

**4. Store privacy forms.** Declare the data before releasing:
- **App Store Connect → App Privacy:** Crash Data and Performance Data (Sentry); Product Interaction (PostHog). Both "linked to the user" (account id), "not used for tracking".
- **Play Console → Data safety:** "Crash logs" and "Diagnostics"; "App interactions" (optional, user consent).

## Troubleshooting

| Message | Cause | Fix |
|---|---|---|
| `Credentials are not set up. Run this command again in interactive mode.` | iOS signing was never created for this app (or its widget) | One-time setup step 2a |
| `Set ascAppId in the submit profile (eas.json)` | iOS upload without the App Store Connect app id | One-time setup step 2c |
| `Google Service Account Keys cannot be set up in --non-interactive mode` | Android upload without a service account key | One-time setup step 3c |
| `Google Api Error: ... Package not found` | The Play app doesn't exist yet, or the first build wasn't uploaded by hand | One-time setup steps 3a and 3b |
| `The bundle version must be higher than the previously uploaded version` | That build number was already uploaded | Build again. Numbers go up automatically, so this only happens when re-uploading an old build. |
| Build page shows `ERRORED` | Native build failure | Open the link the script prints. The failing step's log is on the build page. |
| Upload says done, but nothing appears in TestFlight | Apple is still processing the build | Wait up to 30 minutes. Apple also emails you if the build was rejected. |
| App opens on the "No connection" screen | The build has no API URL | Check `npx eas-cli env:list --environment production`, then rebuild |
| Health data does not import on iPhone | iOS never tells the app what was allowed | On the iPhone: **Settings → Health → Data Access & Devices → Ascensis**, turn everything on |
