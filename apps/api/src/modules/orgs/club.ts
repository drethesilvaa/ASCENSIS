import { APPEARANCE_OPTIONS } from '@ascensis/engine';
import { z } from 'zod';
import type { Tx } from '../../common/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { WeekWindow } from '../social/guild-rules.js';

/**
 * Club home rules shared by the organisation controllers: what a club profile
 * may hold, and the weekly XP table members can choose to appear on.
 */

const handle = (max: number) => z.string().trim().max(max).regex(/^@?[A-Za-z0-9._-]+$/, 'Use the handle only, like @yourname.').transform((v) => v.replace(/^@/, ''));
const https = z.string().trim().max(200).refine((v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } }, 'Use a full https:// link.');
const optional = <T extends z.ZodType>(schema: T) => z.union([z.literal(''), schema]).optional();

export const clubLinksSchema = z.object({
  instagram: optional(handle(30)),
  tiktok: optional(handle(30)),
  youtube: optional(handle(100)),
  website: optional(https),
}).strict();
export type ClubLinks = Partial<Record<keyof z.infer<typeof clubLinksSchema>, string>>;

const ACCENTS = APPEARANCE_OPTIONS.accentColor.map((c) => c.key) as [string, ...string[]];

export const clubProfileSchema = z.object({
  bio: z.string().trim().max(280).optional(),
  links: clubLinksSchema.optional(),
  accentColor: z.enum(ACCENTS).nullable().optional(),
}).strict();

/** Stored links without the empty ones. */
export function cleanLinks(links: z.infer<typeof clubLinksSchema>): ClubLinks {
  return Object.fromEntries(Object.entries(links).filter(([, v]) => typeof v === 'string' && v !== '')) as ClubLinks;
}

/** Stored links as the app reads them: unknown keys and bad values are dropped. */
export function readLinks(raw: unknown): ClubLinks {
  const parsed = clubLinksSchema.safeParse(raw ?? {});
  return parsed.success ? cleanLinks(parsed.data) : {};
}

export const postSchema = z.object({
  body: z.string().trim().min(1).max(1000),
  pinned: z.boolean().default(false),
  /** Send members a notification. On by default: an announcement is meant to be seen. */
  notify: z.boolean().default(true),
});

/**
 * XP each member of the organisation earned in the week, counting only days
 * since they joined it. Guild rewards are left out, as on guild tables.
 */
export async function clubWeekXp(db: Tx, organisationId: string, window: WeekWindow): Promise<Map<string, number>> {
  const rows = await db.$queryRaw<{ userId: string; xp: bigint | number | null }[]>`
    SELECT om."userId", COALESCE(SUM(x.amount), 0) AS xp
    FROM "OrganisationMember" om
    LEFT JOIN "XpEntry" x
      ON x."userId" = om."userId"
     AND x."localDate" >= GREATEST(to_char(om."joinedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD'), ${window.start})
     AND x."localDate" <= ${window.end}
     AND x."sourceType" <> 'guild'
    WHERE om."organisationId" = ${Prisma.sql`${organisationId}::uuid`}
    GROUP BY om."userId"`;
  return new Map(rows.map((r) => [r.userId, Math.max(0, Number(r.xp ?? 0))]));
}

export interface Ranked { userId: string; xp: number; position: number }

/**
 * Standings among the members who chose to be shown. Ties share a position
 * (1, 2, 2, 4), and members with no XP this week are not ranked at all.
 * `me` is where the caller is, or would be if they turned it on.
 */
export function rankClub(xp: Map<string, number>, shown: ReadonlySet<string>, me: string): { ranked: Ranked[]; me: Ranked | null } {
  const rank = (ids: string[]): Ranked[] => {
    const sorted = ids.map((userId) => ({ userId, xp: xp.get(userId) ?? 0 })).filter((r) => r.xp > 0).sort((a, b) => b.xp - a.xp || a.userId.localeCompare(b.userId));
    let position = 0;
    return sorted.map((r, i) => {
      if (i === 0 || r.xp !== sorted[i - 1]!.xp) position = i + 1;
      return { ...r, position };
    });
  };
  const ranked = rank([...shown]);
  const withMe = shown.has(me) ? ranked : rank([...shown, me]);
  return { ranked, me: withMe.find((r) => r.userId === me) ?? null };
}
