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

### Do I need a new build at all?

Most changes don't. Code-only changes (TypeScript/React, text, styles, logic) can be sent to installed apps **over the air** in about a minute:

```bash
cd apps/mobile
APP_VARIANT=fantasy npx eas-cli update --channel production --message "Fix photo upload"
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
APP_VARIANT=fantasy npx eas-cli build -p ios --profile production
APP_VARIANT=reality npx eas-cli build -p ios --profile production-reality
```

Answer **Yes** to logging in to Apple, generating a Distribution Certificate, generating a Provisioning Profile (asked for the app *and* its widget extension), and setting up Push Notifications. EAS stores everything on its servers, so later builds need no questions.

**b) The app record and upload key.** The first upload must also be interactive:

```bash
APP_VARIANT=fantasy npx eas-cli submit -p ios --profile production --latest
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
- **Health apps declaration:** under **App content → Health apps**, declare the Health Connect data the app reads (exercise, sleep, steps, heart rate, heart rate variability, hydration, distance), including **background access**, which the daily sync uses.
- **Privacy policy URL.**

---

## Uploading a build without rebuilding

```bash
cd apps/mobile
APP_VARIANT=fantasy npx eas-cli submit -p ios     --profile production         --latest
APP_VARIANT=fantasy npx eas-cli submit -p android --profile production         --latest
APP_VARIANT=reality npx eas-cli submit -p ios     --profile production-reality --latest
APP_VARIANT=reality npx eas-cli submit -p android --profile production-reality --latest
```

Use `--id <build id>` instead of `--latest` to upload a specific build. The id is in the build's URL on expo.dev.

> Always set `APP_VARIANT` to match the profile. EAS reads `app.config.ts` on your machine to find the bundle id. Without it, a Reality build would be matched against the fantasy app.

---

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
