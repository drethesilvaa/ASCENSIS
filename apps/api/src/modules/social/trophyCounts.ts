import { trophyLadder } from '@ascensis/engine';
import type { PrismaService } from '../../common/prisma.service.js';

/**
 * Trophy counts as the trophy room shows them: a tiered ladder (`practice_<family>_<tier>`,
 * `sig_<ID>_<tier>`) is one trophy, earned from its first tier. Must match `trophyLadder`.
 */
const LADDER_SQL = `CASE WHEN ua.key ~ '^(practice_[a-z_]+|sig_[A-Z][0-9])_[1-4]$' THEN regexp_replace(ua.key, '_[1-4]$', '') ELSE ua.key END`;

/** Earned trophies of one athlete, counted in the database (no key list leaves Postgres). */
export async function earnedTrophyTiles(prisma: PrismaService, userId: string): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(DISTINCT ${LADDER_SQL}) AS n FROM "UserAchievement" ua JOIN "AchievementDefinition" d ON d.key = ua.key AND d.active WHERE ua."userId" = $1::uuid`,
    userId,
  );
  return Number(rows[0]?.n ?? 0);
}

/** The catalogue only changes on a seed (each deploy), so the total is kept for ten minutes. */
const TOTAL_TTL_MS = 10 * 60 * 1000;
let cachedTotal: { value: number; at: number } | null = null;

export async function trophyTileTotal(prisma: PrismaService): Promise<number> {
  if (cachedTotal && Date.now() - cachedTotal.at < TOTAL_TTL_MS) return cachedTotal.value;
  const rows = await prisma.achievementDefinition.findMany({ where: { active: true }, select: { key: true } });
  const value = new Set(rows.map((r) => trophyLadder(r.key) ?? r.key)).size;
  cachedTotal = { value, at: Date.now() };
  return value;
}
