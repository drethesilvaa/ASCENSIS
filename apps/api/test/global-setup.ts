import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { seedContent } from '../prisma/seed.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/**
 * Each run gets its own throwaway database, created empty, migrated with
 * `prisma migrate deploy` and dropped afterwards.
 *
 * Applying every migration to an empty database is what validates them, and
 * because the run only ever touches a database it created itself, nothing
 * here can reset or truncate a database that holds real data.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const base = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://ascensis:ascensis@localhost:5544/ascensis_test');
  const name = `ascensis_run_${Date.now().toString(36)}_${process.pid}`;

  const admin = new pg.Client({ connectionString: base.toString() });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();

  const url = new URL(base.toString());
  url.pathname = `/${name}`;
  const databaseUrl = url.toString();

  try {
    execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: databaseUrl }, stdio: 'pipe' });
  } catch (error) {
    const e = error as { stdout?: Buffer; stderr?: Buffer };
    throw new Error(`prisma migrate deploy failed:\n${e.stdout?.toString() ?? ''}\n${e.stderr?.toString() ?? ''}`);
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    await seedContent(prisma);
  } finally {
    await prisma.$disconnect();
  }
  project.provide('databaseUrl', databaseUrl);

  return async () => {
    const cleanup = new pg.Client({ connectionString: base.toString() });
    await cleanup.connect();
    // Only ever drops the database this run created above.
    await cleanup.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await cleanup.end();
  };
}
