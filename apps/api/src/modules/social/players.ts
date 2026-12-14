import { ownedStickerIds, getClass, getDiscipline, getRace, getRank, gradeLabel, isProfileBanner, isRankable, RECRUITER_TROPHIES, recruiterTier, type ConfidenceLevel } from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';
import { photoPath } from '../users/photo.js';

export interface PlayerCard {
  userId: string;
  name: string;
  title: string | null;
  raceKey: string;
  raceName: string;
  rankKey: string;
  rankName: string;
  rankColor: string;
  classKey: string | null;
  className: string | null;
  /** The badge the athlete chose to show on their photo; falls back to the profile badge without a class. */
  featuredBadge: 'profile' | 'class' | 'recruiter' | 'trophy';
  /** The athlete's best signature trophy (draws the trophy badge), or null when they hold none. */
  trophyKey: string | null;
  /** 0 to 3: how far the athlete's recruiting trophies go (see recruiterTier). Draws the recruiter badge. */
  recruiterTier: number;
  /** Earned sport sticker pinned to the profile (SPORT_STICKERS id), or null. Older apps ignore it. */
  pinnedSticker: string | null;
  /** The sport photo the athlete chose for their profile; null follows their main sport. */
  bannerKey: string | null;
  level: number;
  /** null while the rating is provisional: a number that rests on too little evidence is not shown to others. */
  overallPower: number | null;
  powerConfidence: string;
  appearance: unknown;
  /** Profile photo, relative to the API root, or null when the athlete has none. */
  photoUrl: string | null;
  guild: { id: string; name: string; tag: string } | null;
  guilds: { id: string; name: string; tag: string }[];
  /** Current belt in each discipline with a belt ladder (a belt is part of an athlete's public identity). */
  belts: { disciplineKey: string; disciplineName: string; stepKey: string; stripes: number; label: string; verified: boolean }[];
}

/** A plain array: the card select below is `as const`, which would make an inline list read-only for Prisma. */
const RECRUITER_KEYS: string[] = [...RECRUITER_TROPHIES];

/** Recruiter trophies for the badge, practice trophies for the pinned sticker. */
const CARD_TROPHIES: { OR: ({ key: { in: string[] } } | { key: { startsWith: string } })[] } = { OR: [{ key: { in: RECRUITER_KEYS } }, { key: { startsWith: 'practice_' } }] };

export const cardSelect = {
  userId: true,
  name: true,
  title: true,
  raceKey: true,
  rankKey: true,
  classKey: true,
  featuredBadge: true,
  trophyKey: true,
  pinnedSticker: true,
  // Only to check the pinned sticker is still earned.
  achievementFacts: true,
  bannerKey: true,
  level: true,
  overallPower: true,
  powerConfidence: true,
  appearance: true,
  user: {
    select: {
      guildMemberships: { orderBy: { joinedAt: 'asc' }, select: { guild: { select: { id: true, name: true, tag: true } } } },
      photo: { select: { id: true } },
      profile: { select: { publicRecognition: true } },
      achievements: { where: CARD_TROPHIES, select: { key: true } },
      disciplines: { where: { beltKey: { not: null } }, orderBy: { createdAt: 'asc' }, select: { disciplineKey: true, beltKey: true, beltStripes: true, beltVerified: true } },
    },
  },
} as const;

type CardRow = {
  trophyKey?: string | null;
  pinnedSticker?: string | null;
  achievementFacts?: unknown;
  userId: string;
  name: string;
  title: string | null;
  raceKey: string;
  rankKey: string;
  classKey: string | null;
  featuredBadge: string;
  bannerKey: string | null;
  level: number;
  overallPower: number;
  powerConfidence: string;
  appearance: unknown;
  user: {
    guildMemberships: { guild: { id: string; name: string; tag: string } }[];
    photo: { id: string } | null;
    profile?: { publicRecognition: boolean } | null;
    achievements: { key: string }[];
    disciplines: { disciplineKey: string; beltKey: string | null; beltStripes: number | null; beltVerified: boolean }[];
  };
};

/** The public face of a character: game identity only, never health data. */
export function toCard(row: CardRow): PlayerCard {
  const rank = getRank(row.rankKey);
  const held = row.user.achievements.map((a) => a.key);
  const trophyKey = row.trophyKey ?? null;
  // The rules can change under a stored pin, so it shows only while still earned.
  const sportDays = (row.achievementFacts as { sportDays?: Record<string, number> } | null)?.sportDays ?? {};
  const pin = row.pinnedSticker && ownedStickerIds({ sportDays, trophies: held }).includes(row.pinnedSticker) ? row.pinnedSticker : null;
  return {
    userId: row.userId,
    name: row.name,
    title: row.title,
    raceKey: row.raceKey,
    raceName: getRace(row.raceKey)?.name ?? row.raceKey,
    rankKey: row.rankKey,
    rankName: rank?.name ?? row.rankKey,
    rankColor: rank?.color ?? '#7B8794',
    classKey: row.classKey,
    className: row.classKey ? (getClass(row.classKey)?.name ?? null) : null,
    featuredBadge: row.featuredBadge === 'class' && row.classKey ? 'class'
      : row.featuredBadge === 'recruiter' && recruiterTier(held) > 0 ? 'recruiter'
        : row.featuredBadge === 'trophy' && trophyKey ? 'trophy' : 'profile',
    trophyKey,
    // It comes from sport days and trophies, so it stays hidden when the athlete keeps recognition private.
    pinnedSticker: row.user.profile?.publicRecognition === false ? null : pin,
    recruiterTier: recruiterTier(held),
    bannerKey: isProfileBanner(row.bannerKey) ? row.bannerKey : null,
    level: row.level,
    overallPower: isRankable(row.powerConfidence as ConfidenceLevel) ? row.overallPower : null,
    powerConfidence: row.powerConfidence,
    appearance: row.appearance,
    photoUrl: photoPath(row.user.photo?.id),
    // `guild` is the first guild joined, kept for compact displays; `guilds` lists them all.
    guild: row.user.guildMemberships[0]?.guild ?? null,
    guilds: row.user.guildMemberships.map((m) => m.guild),
    belts: row.user.disciplines.flatMap((d) => {
      const def = getDiscipline(d.disciplineKey);
      if (!def || !d.beltKey) return [];
      return [{ disciplineKey: d.disciplineKey, disciplineName: def.name, stepKey: d.beltKey, stripes: d.beltStripes ?? 0, label: gradeLabel(def, d.beltKey, d.beltStripes ?? 0), verified: d.beltVerified }];
    }),
  };
}

/**
 * The card without the profile photo. A photo is shown to accepted friends (and yourself) only:
 * strangers, and people with a request still pending either way, see the character portrait.
 */
export function withoutPhoto(card: PlayerCard): PlayerCard {
  return { ...card, photoUrl: null };
}

export async function cardsFor(tx: Tx, userIds: readonly string[]): Promise<Map<string, PlayerCard>> {
  if (userIds.length === 0) return new Map();
  const rows = await tx.character.findMany({ where: { userId: { in: [...userIds] } }, select: cardSelect });
  return new Map(rows.map((r) => [r.userId, toCard(r)]));
}

/**
 * Stands in for a creator-club member the viewer may not see: the row keeps its
 * place and progress, with nothing that says who it is. `index` only keeps rows apart.
 */
export function hiddenMemberCard(index: number): PlayerCard {
  return {
    userId: `00000000-0000-0000-0000-${String(index).padStart(12, '0')}`,
    name: 'Club member', title: null, raceKey: 'human', raceName: getRace('human')!.name,
    rankKey: '', rankName: '', rankColor: '#7B8794', classKey: null, className: null,
    featuredBadge: 'profile', trophyKey: null, recruiterTier: 0, pinnedSticker: null, bannerKey: null,
    level: 1, overallPower: null, powerConfidence: 'provisional', appearance: {}, photoUrl: null,
    guild: null, guilds: [], belts: [],
  };
}

/** Ids of accepted friends. */
export async function friendIds(tx: Tx, userId: string): Promise<string[]> {
  const rows = await tx.friendship.findMany({ where: { status: 'accepted', OR: [{ requesterId: userId }, { addresseeId: userId }] }, select: { requesterId: true, addresseeId: true } });
  return rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId));
}
