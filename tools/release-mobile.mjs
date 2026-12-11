#!/usr/bin/env node
/**
 * Build and upload Ascensis Reality to the App Store (TestFlight) and Google Play,
 * both at once, with a live status board. (The fantasy edition is retired and never built.)
 *
 *   pnpm release:mobile                         iOS + Android
 *   pnpm release:mobile --platform ios          one platform
 *   pnpm release:mobile --no-submit             build only, upload later
 *   pnpm release:mobile --what-to-test "New splash and health sync"
 *   pnpm release:mobile --check                 only run the checks, start nothing
 *   pnpm release:mobile --no-announce           upload, but don't tell testers in the app
 *   pnpm release:mobile --announce <build id>   tell testers about a build uploaded by hand
 *
 * What happens:
 *   1. Checks: logged in to Expo, uncommitted changes, store upload settings.
 *   2. Starts every build on EAS at the same time.
 *   3. Shows a live board. When a build finishes, it is uploaded to its store
 *      straight away, while the other builds keep going.
 *   4. After each successful upload, tells the API, so testers on an older build see an
 *      "update available" card in the app (iOS once Apple has had 30 min to process it).
 *      Needs ASCENSIS_RELEASE_TOKEN, the API's RELEASE_TOKEN.
 *   5. Prints a summary with links. Everything is also written to a log file.
 *
 * Builds run on Expo's servers: pressing Ctrl+C stops watching, not building.
 * See apps/mobile/README.md for the one-time setup and troubleshooting.
 */
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MOBILE = join(ROOT, 'apps/mobile');
const EXPO_ACCOUNT = 'silky-rosacea';
const EXPO_PROJECT = 'ascensis';
const POLL_MS = Number(process.env.RELEASE_POLL_MS) || 30_000;

/** Edition → EAS build profile and submit profile (both defined in apps/mobile/eas.json). */
const EDITIONS = {
  reality: { label: 'Ascensis Reality', profile: 'production-reality', submitProfile: 'production-reality' },
};
const STORE = { ios: 'TestFlight', android: 'Google Play' };

// ───────────────────────── arguments ─────────────────────────

function parseArgs(argv) {
  const opts = { editions: ['reality'], platforms: ['ios', 'android'], submit: true, whatToTest: null, checkOnly: false, announce: true, announceBuild: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (!v) fail(`${a} needs a value.`);
      return v;
    };
    if (a === '--edition' || a === '-e') {
      const v = next();
      if (EDITIONS[v]) opts.editions = [v];
      else fail(`Unknown edition "${v}". Only reality is built; the fantasy edition is retired.`);
    } else if (a === '--platform' || a === '-p') {
      const v = next();
      if (v === 'all') opts.platforms = ['ios', 'android'];
      else if (STORE[v]) opts.platforms = [v];
      else fail(`Unknown platform "${v}". Use ios, android or all.`);
    } else if (a === '--no-submit') opts.submit = false;
    else if (a === '--what-to-test') opts.whatToTest = next();
    else if (a === '--check') opts.checkOnly = true;
    else if (a === '--no-announce') opts.announce = false;
    else if (a === '--announce') opts.announceBuild = next();
    else if (a === '--help' || a === '-h') {
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*\n/, '').replace(/^ \* ?/gm, ''));
      process.exit(0);
    } else fail(`Unknown option "${a}". Run with --help.`);
  }
  return opts;
}

// ───────────────────────── output ─────────────────────────

const tty = process.stdout.isTTY;
const c = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = c(1), dim = c(2), red = c(31), green = c(32), yellow = c(33), cyan = c(36);

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const LOG_DIR = join(MOBILE, 'release-logs');
mkdirSync(LOG_DIR, { recursive: true });
const LOG_FILE = join(LOG_DIR, `release-${stamp}.log`);
const logStream = createWriteStream(LOG_FILE);
const log = (line) => logStream.write(`[${new Date().toISOString()}] ${line}\n`);

function fail(message) {
  console.error(red(`✖ ${message}`));
  process.exit(1);
}

// ───────────────────────── running eas ─────────────────────────

/** Run eas-cli in apps/mobile. Resolves with stdout; stderr is logged. Never throws. */
function eas(args, env = {}) {
  return new Promise((resolve) => {
    log(`$ eas ${args.join(' ')}${env.APP_VARIANT ? `  (APP_VARIANT=${env.APP_VARIANT})` : ''}`);
    const child = spawn('npx', ['--yes', 'eas-cli', ...args], { cwd: MOBILE, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; logStream.write(d); });
    child.on('close', (code) => {
      if (out.trim()) logStream.write(`${out}\n`);
      log(`exit ${code}`);
      resolve({ code, out, err });
    });
  });
}

const parseJson = (text) => {
  const start = text.search(/[[{]/);
  if (start < 0) return null;
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return null;
  }
};

/** The last meaningful line of an eas error, for the board. */
const lastError = (text) => text.split('\n').map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').trim()).filter((l) => l && !/^at |^Error: .* command failed/.test(l)).pop() ?? 'see log';

// ───────────────────────── telling testers ─────────────────────────

/** The API the production builds talk to, from eas.json; ASCENSIS_RELEASE_API_URL overrides it. */
function releaseApi() {
  if (process.env.ASCENSIS_RELEASE_API_URL) return process.env.ASCENSIS_RELEASE_API_URL.replace(/\/+$/, '');
  const easJson = JSON.parse(readFileSync(join(MOBILE, 'eas.json'), 'utf8'));
  return (easJson.build?.[EDITIONS.reality.profile]?.env?.EXPO_PUBLIC_REALITY_API_URL ?? '').replace(/\/+$/, '');
}

/**
 * Record an uploaded build on the API, so the app offers it to testers on older builds.
 * Returns a short line for the board. Never throws: the upload already worked.
 */
async function announce(platform, build) {
  const token = process.env.ASCENSIS_RELEASE_TOKEN;
  const api = releaseApi();
  if (!token) return yellow('Testers not told in the app: ASCENSIS_RELEASE_TOKEN is not set.');
  if (!api || !build?.appVersion || !build?.appBuildVersion) return yellow('Testers not told in the app: build version or API address unknown.');
  try {
    const res = await fetch(`${api}/app/releases`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ platform, version: build.appVersion, buildNumber: Number(build.appBuildVersion), easBuildId: build.id }),
    });
    const text = await res.text();
    log(`announce ${platform} ${build.appVersion} (${build.appBuildVersion}): ${res.status} ${text}`);
    if (!res.ok) return red(`Testers not told in the app: the API answered ${res.status}.`);
    const at = new Date(JSON.parse(text).availableAt);
    const when = at <= new Date() ? 'now' : `from ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    return green(`Testers on older builds see "update available" in the app ${when} (${build.appVersion} build ${build.appBuildVersion}).`);
  } catch (e) {
    log(`announce failed: ${e}`);
    return red('Testers not told in the app: could not reach the API (see log).');
  }
}

// ───────────────────────── preflight ─────────────────────────

async function preflight(opts) {
  console.log(bold('\nChecking before release…'));

  const who = await eas(['whoami']);
  if (who.code !== 0) fail('Not logged in to Expo. Run: npx eas-cli login');
  console.log(`  ${green('✔')} Expo account: ${who.out.trim().split('\n')[0]}`);

  const git = await new Promise((resolve) => {
    const child = spawn('git', ['status', '--porcelain'], { cwd: ROOT });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', () => resolve(out.trimEnd()));
  });
  if (git) console.log(`  ${yellow('!')} Uncommitted changes will be included in these builds:\n${git.split('\n').map((l) => `      ${dim(l)}`).join('\n')}`);
  else console.log(`  ${green('✔')} Working tree is clean`);

  const easJson = JSON.parse(readFileSync(join(MOBILE, 'eas.json'), 'utf8'));
  const skipSubmit = new Set();
  if (opts.submit) {
    for (const edition of opts.editions) {
      const submit = easJson.submit?.[EDITIONS[edition].submitProfile] ?? {};
      if (opts.platforms.includes('ios')) {
        if (submit.ios?.ascAppId) console.log(`  ${green('✔')} ${EDITIONS[edition].label} iOS uploads to App Store Connect app ${submit.ios.ascAppId}`);
        else {
          skipSubmit.add(`${edition}:ios`);
          console.log(`  ${yellow('!')} ${EDITIONS[edition].label} iOS: no ascAppId in eas.json → it will be built but not uploaded. See README "One-time setup".`);
        }
      }
      if (opts.platforms.includes('android')) {
        const key = submit.android?.serviceAccountKeyPath;
        if (key) console.log(`  ${green('✔')} ${EDITIONS[edition].label} Android uploads with ${key} to the "${submit.android.track ?? 'internal'}" track`);
        else console.log(`  ${dim('·')} ${EDITIONS[edition].label} Android: no serviceAccountKeyPath in eas.json, using the Google key stored on EAS (fails if none is stored).`);
      }
    }
  }
  if (opts.submit && opts.announce) {
    if (process.env.ASCENSIS_RELEASE_TOKEN) console.log(`  ${green('✔')} Testers are told in the app after each upload (${releaseApi()})`);
    else console.log(`  ${yellow('!')} ASCENSIS_RELEASE_TOKEN is not set → uploads work, but testers won't be told in the app.`);
  }
  console.log(`  ${dim('·')} Log file: ${relative(process.cwd(), LOG_FILE)}`);
  return skipSubmit;
}

// ───────────────────────── the board ─────────────────────────

/** One row per edition × platform. */
const jobs = [];

const BUILD_DONE = new Set(['FINISHED', 'ERRORED', 'CANCELED']);
const buildLabel = {
  STARTING: dim('starting…'),
  NEW: dim('queued'),
  IN_QUEUE: yellow('waiting for a builder'),
  IN_PROGRESS: cyan('building'),
  PENDING_CANCEL: yellow('cancelling'),
  FINISHED: green('✔ built'),
  ERRORED: red('✖ build failed'),
  CANCELED: red('✖ cancelled'),
  FAILED_TO_START: red('✖ did not start'),
};
const submitLabel = {
  waiting: dim('after build'),
  skipped: dim('skipped'),
  uploading: cyan('uploading…'),
  done: green('✔ uploaded'),
  failed: red('✖ upload failed'),
  'not-needed': dim('—'),
};

const elapsed = (from, to = Date.now()) => {
  if (!from) return '';
  const s = Math.max(0, Math.round((to - from) / 1000));
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
};
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - strip(s).length));

const startedAt = Date.now();
let lastBoard = '';

function render(force = false) {
  const lines = [
    bold(`Ascensis release · ${elapsed(startedAt)} elapsed`),
    '',
    `${pad(bold('App'), 20)}${pad(bold('Platform'), 10)}${pad(bold('Build'), 26)}${pad(bold('Time'), 10)}${bold('Store upload')}`,
  ];
  for (const j of jobs) {
    lines.push(`${pad(EDITIONS[j.edition].label, 20)}${pad(j.platform, 10)}${pad(buildLabel[j.status] ?? j.status, 26)}${pad(elapsed(j.buildStarted, j.buildEnded), 10)}${submitLabel[j.submit] ?? j.submit}${j.submit === 'uploading' ? dim(` ${elapsed(j.submitStarted)}`) : ''}`);
  }
  const notes = jobs.filter((j) => j.note).map((j) => `  ${dim(`${EDITIONS[j.edition].label} ${j.platform}:`)} ${j.note}`);
  if (notes.length) lines.push('', ...notes);
  lines.push('', dim(`Refreshes every ${POLL_MS / 1000}s · Ctrl+C stops watching (builds keep running on EAS) · log: ${relative(process.cwd(), LOG_FILE)}`));
  const board = lines.join('\n');

  if (tty) {
    process.stdout.write('\x1b[2J\x1b[H' + board + '\n');
  } else if (force || board.replace(/\d+m \d+s/g, '') !== lastBoard.replace(/\d+m \d+s/g, '')) {
    // Not a terminal (CI, piped): print only when something changed.
    console.log(`\n${board}`);
  }
  lastBoard = board;
}

const buildPage = (id) => `https://expo.dev/accounts/${EXPO_ACCOUNT}/projects/${EXPO_PROJECT}/builds/${id}`;

// ───────────────────────── steps ─────────────────────────

async function startBuilds(edition, platforms) {
  const platformArg = platforms.length === 2 ? 'all' : platforms[0];
  const res = await eas(['build', '--platform', platformArg, '--profile', EDITIONS[edition].profile, '--non-interactive', '--no-wait', '--json'], { APP_VARIANT: edition });
  const builds = parseJson(res.out);
  for (const platform of platforms) {
    const job = jobs.find((j) => j.edition === edition && j.platform === platform);
    const build = Array.isArray(builds) ? builds.find((b) => b.platform?.toLowerCase() === platform) : null;
    if (build) {
      job.id = build.id;
      job.status = build.status ?? 'NEW';
      job.buildStarted = Date.now();
      log(`${edition}/${platform}: build ${build.id} started`);
    } else {
      job.status = 'FAILED_TO_START';
      job.submit = 'not-needed';
      job.note = red(lastError(res.err));
      log(`${edition}/${platform}: build did not start`);
    }
  }
  render();
}

async function submit(job, opts) {
  job.submit = 'uploading';
  job.submitStarted = Date.now();
  render();
  const args = ['submit', '--platform', job.platform, '--id', job.id, '--profile', EDITIONS[job.edition].submitProfile, '--non-interactive', '--wait'];
  if (job.platform === 'ios' && opts.whatToTest) args.push('--what-to-test', opts.whatToTest);
  const res = await eas(args, { APP_VARIANT: job.edition });
  if (res.code === 0) {
    job.submit = 'done';
    job.note = job.platform === 'ios' ? 'Apple is processing it (5–30 min); then it appears in TestFlight.' : 'Uploaded to Play Console; roll it out from the track it was sent to.';
    if (opts.announce) {
      job.announce = await announce(job.platform, job.build);
      job.note = `${job.note}\n      ${job.announce}`;
    }
  } else {
    job.submit = 'failed';
    job.note = red(lastError(res.err + res.out));
  }
  render();
}

async function watch(opts, skipSubmit) {
  const uploads = [];
  while (jobs.some((j) => j.id && !BUILD_DONE.has(j.status))) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    await Promise.all(jobs.filter((j) => j.id && !BUILD_DONE.has(j.status)).map(async (job) => {
      const res = await eas(['build:view', job.id, '--json']);
      const build = parseJson(res.out);
      if (!build?.status) return; // network blip: try again next round
      if (build.status !== job.status) log(`${job.edition}/${job.platform}: ${job.status} → ${build.status}`);
      job.status = build.status;
      job.build = build;
      if (!BUILD_DONE.has(job.status)) return;
      job.buildEnded = Date.now();
      if (job.status !== 'FINISHED') {
        job.submit = 'not-needed';
        job.note = `${red(build.error?.message ?? 'see the build page')} → ${buildPage(job.id)}`;
      } else if (!opts.submit || skipSubmit.has(`${job.edition}:${job.platform}`)) {
        job.submit = 'skipped';
      } else {
        uploads.push(submit(job, opts));
      }
    }));
    render();
  }
  await Promise.all(uploads);
}

function summary() {
  render(true);
  console.log(bold('\nSummary'));
  for (const j of jobs) {
    const ok = j.status === 'FINISHED' && ['done', 'skipped'].includes(j.submit);
    console.log(`  ${ok ? green('✔') : red('✖')} ${EDITIONS[j.edition].label} ${j.platform}: ${strip(buildLabel[j.status] ?? j.status)}, upload ${strip(submitLabel[j.submit] ?? j.submit)}${j.id ? `\n      ${dim(buildPage(j.id))}` : ''}${j.announce ? `\n      ${j.announce}` : ''}`);
  }
  const failed = jobs.filter((j) => j.status !== 'FINISHED' || j.submit === 'failed');
  if (failed.length) console.log(yellow(`\n${failed.length} step(s) need attention. Details: ${relative(process.cwd(), LOG_FILE)} · Fixes: apps/mobile/README.md → Troubleshooting`));
  else console.log(green('\nAll done.'));
  log(`finished: ${failed.length} failed`);
  return failed.length ? 1 : 0;
}

// ───────────────────────── main ─────────────────────────

const opts = parseArgs(process.argv.slice(2));
process.on('SIGINT', () => {
  console.log(yellow('\nStopped watching. Builds keep running on EAS; check them at ') + `https://expo.dev/accounts/${EXPO_ACCOUNT}/projects/${EXPO_PROJECT}/builds`);
  log('interrupted by user');
  process.exit(130);
});

if (opts.announceBuild) {
  const res = await eas(['build:view', opts.announceBuild, '--json']);
  const build = parseJson(res.out);
  if (!build?.platform) fail(`Could not read build ${opts.announceBuild}: ${lastError(res.err)}`);
  if (build.status !== 'FINISHED') fail(`Build ${opts.announceBuild} is ${build.status}, not finished.`);
  console.log(await announce(build.platform.toLowerCase(), build));
  logStream.end();
  process.exit(0);
}

const skipSubmit = await preflight(opts);
if (opts.checkOnly) {
  console.log(green('\nChecks done. Nothing was started (--check).'));
  logStream.end();
  process.exit(0);
}
for (const edition of opts.editions) for (const platform of opts.platforms) jobs.push({ edition, platform, status: 'STARTING', submit: opts.submit && !skipSubmit.has(`${edition}:${platform}`) ? 'waiting' : 'skipped' });
render(true);
// Start the editions one after another: two `eas build` processes starting in the same
// repository at once clash on .git/config. Starting takes about a minute each; the builds
// themselves then run in parallel on EAS, and each call starts that edition's platforms together.
for (const edition of opts.editions) await startBuilds(edition, opts.platforms);
await watch(opts, skipSubmit);
process.exitCode = summary();
logStream.end();
