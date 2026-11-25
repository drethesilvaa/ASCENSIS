/**
 * Move photos (event, profile and guild) from Postgres to Cloudflare R2 by hand.
 *
 *   pnpm --filter @ascensis/api photos:to-r2 --dry-run    # list what would move
 *   pnpm --filter @ascensis/api photos:to-r2              # move them
 *   pnpm --filter @ascensis/api photos:to-r2 --limit 10   # try a few first
 *
 * Reads DATABASE_URL and the R2_* settings from the environment (or apps/api/.env).
 * The API also does this by itself after start-up once R2 is configured, so
 * this is for running it now, watching it, or retrying failures.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PhotoStore, r2SettingsFrom } from '../src/common/photo-storage.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { migratePhotosToR2 } from '../src/modules/activities/photo-migration.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const limitAt = args.indexOf('--limit');
const limit = limitAt >= 0 ? Number(args[limitAt + 1]) : Infinity;

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL.');
const storage = new PhotoStore(r2SettingsFrom((key) => process.env[key] || undefined));
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

try {
  const report = await migratePhotosToR2(prisma, storage, { dryRun, limit, log: (line) => console.log(line) });
  console.log(`${dryRun ? 'Dry run: ' : ''}${report.moved} ${dryRun ? 'to move' : 'moved'}, ${report.failed} failed, ${report.remaining} still in Postgres.`);
  if (report.failed) process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
