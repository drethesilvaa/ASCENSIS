import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';

const DAY_MS = 86_400_000;
/** Rows deleted per statement, so one cleanup never holds long locks or bloats the WAL in one go. */
const BATCH = 5_000;
/** Upper bound on statements per rule and run; the rest is picked up the next day. */
const MAX_BATCHES = 40;

/**
 * Retention for tables that only ever grow. Runs once per UTC day from the scheduler (which already
 * holds the single-instance lease). Every rule deletes in batches of BATCH rows by primary key.
 *
 * What is kept, and why:
 * - Refresh tokens until a day past expiry. An expired token's JWT is rejected anyway, so reuse
 *   detection only needs the unexpired ones.
 * - Email verification and password reset tokens until a day past expiry.
 * - Email changes for 30 days (they hold the old address, for the undo link).
 * - Calculation runs with no changes are dropped (none are written any more; this clears old ones).
 *   Runs older than RUN_DAYS go once no snapshot points at them (snapshots cascade from their run).
 * - Power and attribute snapshots: everything for SNAPSHOT_FULL_DAYS (rivalries, ascent rate and the
 *   charts read recent ones), then the last one of each week per athlete (and attribute).
 * - Notifications: read ones for 90 days, any for a year. Progression events: seen ones for 30 days,
 *   any for 180. Reminder logs and sync batches for 60 days. Leaderboard positions for 12 weeks.
 */
const RUN_DAYS = 365;
const SNAPSHOT_FULL_DAYS = 180;

type Rule = { name: string; sql: string; params: (now: Date) => unknown[] };

const ago = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS);

/** `DELETE … WHERE <pk> IN (SELECT <pk> … LIMIT BATCH)`: the shape every rule uses. */
const batched = (table: string, where: string): string =>
  `DELETE FROM "${table}" WHERE "id" IN (SELECT "id" FROM "${table}" WHERE ${where} LIMIT ${BATCH})`;

/** Keep the newest row per partition and ISO week for rows older than $1. */
const weekly = (table: string, partition: string): string =>
  `DELETE FROM "${table}" WHERE "id" IN (
     SELECT "id" FROM (
       SELECT "id", row_number() OVER (PARTITION BY ${partition}, date_trunc('week', "createdAt") ORDER BY "createdAt" DESC) AS rn
       FROM "${table}" WHERE "createdAt" < $1
     ) ranked WHERE rn > 1 LIMIT ${BATCH})`;

const RULES: Rule[] = [
  { name: 'refresh tokens', sql: batched('RefreshToken', `"expiresAt" < $1`), params: (now) => [ago(now, 1)] },
  { name: 'email verification tokens', sql: batched('EmailVerificationToken', `"expiresAt" < $1`), params: (now) => [ago(now, 1)] },
  { name: 'password reset tokens', sql: batched('PasswordResetToken', `"expiresAt" < $1`), params: (now) => [ago(now, 1)] },
  // Well past the 72 hours in which a change can be undone.
  { name: 'email changes', sql: batched('EmailChange', `"createdAt" < $1`), params: (now) => [ago(now, 30)] },
  { name: 'power snapshots', sql: weekly('PowerSnapshot', '"userId"'), params: (now) => [ago(now, SNAPSHOT_FULL_DAYS)] },
  { name: 'attribute snapshots', sql: weekly('AttributeSnapshot', '"userId", "attributeKey"'), params: (now) => [ago(now, SNAPSHOT_FULL_DAYS)] },
  {
    name: 'empty calculation runs',
    sql: batched('CalculationRun', `"changes" = '[]'::jsonb AND "createdAt" < $1 AND NOT EXISTS (SELECT 1 FROM "PowerSnapshot" p WHERE p."runId" = "CalculationRun"."id") AND NOT EXISTS (SELECT 1 FROM "AttributeSnapshot" a WHERE a."runId" = "CalculationRun"."id")`),
    params: (now) => [ago(now, 1)],
  },
  {
    name: 'old calculation runs',
    sql: batched('CalculationRun', `"createdAt" < $1 AND NOT EXISTS (SELECT 1 FROM "PowerSnapshot" p WHERE p."runId" = "CalculationRun"."id") AND NOT EXISTS (SELECT 1 FROM "AttributeSnapshot" a WHERE a."runId" = "CalculationRun"."id")`),
    params: (now) => [ago(now, RUN_DAYS)],
  },
  { name: 'read notifications', sql: batched('Notification', `"readAt" IS NOT NULL AND "createdAt" < $1`), params: (now) => [ago(now, 90)] },
  { name: 'old notifications', sql: batched('Notification', `"createdAt" < $1`), params: (now) => [ago(now, 365)] },
  { name: 'seen progression events', sql: batched('ProgressionEvent', `"seenAt" IS NOT NULL AND "createdAt" < $1`), params: (now) => [ago(now, 30)] },
  { name: 'old progression events', sql: batched('ProgressionEvent', `"createdAt" < $1`), params: (now) => [ago(now, 180)] },
  { name: 'reminder logs', sql: batched('ReminderLog', `"createdAt" < $1`), params: (now) => [ago(now, 60)] },
  { name: 'sync batches', sql: batched('SyncBatch', `"createdAt" < $1`), params: (now) => [ago(now, 60)] },
  {
    name: 'leaderboard positions',
    // Composite primary key, so this one batches on ctid.
    sql: `DELETE FROM "LeaderboardSnapshot" WHERE ctid IN (SELECT ctid FROM "LeaderboardSnapshot" WHERE "createdAt" < $1 LIMIT ${BATCH})`,
    params: (now) => [ago(now, 84)],
  },
];

@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);
  /** UTC day of the last completed cleanup in this process. */
  private lastDay: string | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Runs the cleanup at most once per UTC day; returns the rows deleted, or null when it already ran today. */
  async runDaily(now: Date): Promise<number | null> {
    const day = now.toISOString().slice(0, 10);
    if (this.lastDay === day) return null;
    const deleted = await this.runOnce(now);
    this.lastDay = day;
    return deleted;
  }

  async runOnce(now: Date): Promise<number> {
    let total = 0;
    for (const rule of RULES) {
      try {
        let removed = 0;
        for (let i = 0; i < MAX_BATCHES; i++) {
          const n = await this.prisma.$executeRawUnsafe(rule.sql, ...rule.params(now));
          removed += n;
          if (n < BATCH) break;
        }
        if (removed > 0) this.logger.log(`Retention: removed ${removed} ${rule.name}.`);
        total += removed;
      } catch (error) {
        this.logger.error(`Retention failed for ${rule.name}: ${(error as Error).message}`);
      }
    }
    return total;
  }

}
