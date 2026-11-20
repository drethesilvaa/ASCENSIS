/**
 * Run the API locally as one edition, against that edition's own database.
 *
 *   pnpm api:fantasy   →  port 3333, database from DATABASE_URL
 *   pnpm api:reality   →  port 3334, database "<name>_reality" (or REALITY_DATABASE_URL)
 *
 * With REALITY_SHARES_FANTASY_DB=true, Reality uses the Fantasy database
 * instead, so the same accounts and training show up in both apps. Content
 * text (achievements, quests, lore, heroes, realms) is seeded per edition on
 * every start, so with a shared database the edition started last decides it.
 *
 * Both can run at once. Before starting, the database is created if missing,
 * migrated, and seeded with that edition's content (all idempotent).
 */
import 'dotenv/config';
import { execFileSync, spawn } from 'node:child_process';
import pg from 'pg';

const edition = process.argv[2];
if (edition !== 'fantasy' && edition !== 'reality') {
  console.error('Usage: tsx scripts/dev-edition.ts <fantasy|reality>');
  process.exit(1);
}
const reality = edition === 'reality';

const base = process.env.DATABASE_URL;
if (!base) throw new Error('DATABASE_URL is not set (see apps/api/.env.example).');
const shared = reality && /^(1|true|yes)$/i.test(process.env.REALITY_SHARES_FANTASY_DB ?? '');
const url = new URL(reality && !shared ? (process.env.REALITY_DATABASE_URL ?? base) : base);
if (reality && !shared && !process.env.REALITY_DATABASE_URL) url.pathname = `${url.pathname}_reality`;
const database = decodeURIComponent(url.pathname.slice(1));
if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error(`Unexpected database name "${database}".`);

const admin = new URL(url);
admin.pathname = '/postgres';
const client = new pg.Client({ connectionString: admin.toString() });
await client.connect();
const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
if (exists.rowCount === 0) {
  await client.query(`CREATE DATABASE "${database}"`);
  console.log(`Created database ${database}.`);
}
await client.end();

const env = { ...process.env, EDITION: edition, DATABASE_URL: url.toString(), PORT: process.env.PORT && !reality ? process.env.PORT : reality ? '3334' : '3333' };
if (shared) console.warn(`Reality is sharing the Fantasy database (${database}). Accounts and training are shared; content text now follows Reality until the Fantasy API is restarted.`);
console.log(`Migrating and seeding ${database} (${edition})…`);
execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'inherit' });
execFileSync('npx', ['tsx', 'prisma/seed.ts'], { env, stdio: 'inherit' });

// Each edition builds into its own folder so both watchers can run side by side.
const nest = spawn('npx', ['nest', 'start', '--watch', ...(reality ? ['-p', 'tsconfig.reality.json'] : [])], { env, stdio: 'inherit' });
nest.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => nest.kill(signal));
