#!/usr/bin/env node

/**
 * Safe API load test for logical users.
 *
 * This intentionally uses only Node's built-in fetch. It does not create
 * accounts, write game data, or default to a non-local host. For meaningful
 * authenticated traffic, pass a JSON file containing access tokens created in
 * a disposable staging database:
 *
 *   pnpm load:test -- --base-url http://127.0.0.1:3334/api/v1 \
 *     --tokens-file ./tmp/load-tokens.json --users 100000 --concurrency 500
 *
 * The token file may be either ["token", ...] or {"tokens":["token", ...]}.
 * Tokens are reused across logical users; create enough fixture users to make
 * the database distribution representative. Never use production tokens.
 */

import { readFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import process from 'node:process';

const DEFAULT_BASE = 'http://127.0.0.1:3334/api/v1';
const args = parseArgs(process.argv.slice(2));
const baseUrl = String(args['base-url'] ?? DEFAULT_BASE).replace(/\/$/, '');
const users = positiveInt(args.users, 100_000);
const concurrency = positiveInt(args.concurrency, Math.min(500, users));
const timeoutMs = positiveInt(args['timeout-ms'], 10_000);
const rampMs = positiveInt(args['ramp-sec'], 60) * 1_000;
const tokens = await loadTokens(args['tokens-file']);

assertSafeTarget(baseUrl);

const routes = tokens.length
  ? [
      { path: '/auth/session', weight: 1 },
      { path: '/progression', weight: 2 },
      { path: '/quests', weight: 1 },
      { path: '/activities?limit=20', weight: 1 },
    ]
  : [
      { path: '/health', weight: 1 },
      { path: '/catalog', weight: 1 },
      { path: '/app/version', weight: 1 },
      { path: '/ready', weight: 1 },
    ];

const stats = new Map();
const startedAt = Date.now();
let nextUser = 0;
let completedUsers = 0;

function bucket(path) {
  let value = stats.get(path);
  if (!value) {
    value = { requests: 0, ok: 0, errors: 0, status: new Map(), ms: [] };
    stats.set(path, value);
  }
  return value;
}

async function request(path, userIndex) {
  const stat = bucket(path);
  const started = performance.now();
  const headers = tokens.length
    ? { authorization: `Bearer ${tokens[userIndex % tokens.length]}` }
    : undefined;
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsed = performance.now() - started;
    stat.requests += 1;
    stat.ms.push(elapsed);
    stat.status.set(response.status, (stat.status.get(response.status) ?? 0) + 1);
    if (response.ok) stat.ok += 1;
    else stat.errors += 1;
    // Consume the body so keep-alive sockets can be reused.
    await response.arrayBuffer();
  } catch (error) {
    stat.requests += 1;
    stat.errors += 1;
    stat.ms.push(performance.now() - started);
    stat.status.set('ERR', (stat.status.get('ERR') ?? 0) + 1);
    if (args.verbose) console.error(`${path}: ${error.message}`);
  }
}

async function runUser(userIndex) {
  // Spread arrivals across the ramp window instead of creating a single thundering herd.
  if (rampMs > 0) await sleep(Math.floor((userIndex / Math.max(1, users - 1)) * rampMs));
  for (const route of routes) {
    for (let i = 0; i < route.weight; i += 1) await request(route.path, userIndex);
  }
  completedUsers += 1;
  if (args.verbose && completedUsers % 1_000 === 0) console.error(`completed ${completedUsers}/${users}`);
}

async function worker() {
  while (true) {
    const userIndex = nextUser++;
    if (userIndex >= users) return;
    await runUser(userIndex);
  }
}

console.error(`load target: ${baseUrl}`);
console.error(`logical users: ${users}; concurrency: ${concurrency}; ramp: ${rampMs / 1000}s; mode: ${tokens.length ? 'authenticated read flow' : 'public read flow'}`);
if (!tokens.length) console.error('warning: no tokens file; this does not exercise user/database progression paths');
await Promise.all(Array.from({ length: concurrency }, worker));

const elapsedSec = (Date.now() - startedAt) / 1_000;
const all = [...stats.values()];
const totalRequests = all.reduce((sum, item) => sum + item.requests, 0);
const totalErrors = all.reduce((sum, item) => sum + item.errors, 0);
console.log(JSON.stringify({
  host: hostname(),
  target: baseUrl,
  users,
  concurrency,
  elapsedSec: round(elapsedSec),
  requests: totalRequests,
  requestsPerSec: round(totalRequests / Math.max(elapsedSec, 0.001)),
  errorRate: round(totalErrors / Math.max(totalRequests, 1), 4),
  routes: Object.fromEntries([...stats].map(([path, item]) => [path, {
    requests: item.requests,
    ok: item.ok,
    errors: item.errors,
    statuses: Object.fromEntries(item.status),
    p50Ms: round(percentile(item.ms, 0.50)),
    p95Ms: round(percentile(item.ms, 0.95)),
    p99Ms: round(percentile(item.ms, 0.99)),
    maxMs: round(Math.max(...item.ms, 0)),
  }])),
}, null, 2));

function parseArgs(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (item === '--' || !item.startsWith('--')) continue;
    const [key, inline] = item.slice(2).split('=', 2);
    result[key] = inline ?? argv[++i] ?? true;
  }
  return result;
}

function positiveInt(value, fallback) {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`Expected a positive integer, got ${value}`);
  return parsed;
}

async function loadTokens(file) {
  if (!file) return [];
  const parsed = JSON.parse(await readFile(file, 'utf8'));
  const value = Array.isArray(parsed) ? parsed : parsed.tokens;
  if (!Array.isArray(value) || value.length === 0 || value.some((token) => typeof token !== 'string' || token.length < 20)) {
    throw new Error('Token file must contain a non-empty array of access-token strings');
  }
  return value;
}

function assertSafeTarget(value) {
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  if (!local && process.env.LOAD_TEST_ALLOW_NONLOCAL !== 'true') {
    throw new Error('Refusing non-local target. Use a disposable staging API and set LOAD_TEST_ALLOW_NONLOCAL=true explicitly.');
  }
}

function percentile(values, fraction) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

function round(value, digits = 2) {
  return Number(value.toFixed(digits));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
