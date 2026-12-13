import { PRACTICE_TIERS, SPORT_FAMILIES, sportFamilyOf } from '../config/sportFamilies.js';
import { SPORT_SECTIONS } from './signature.js';

/**
 * The mascot sticker catalogue (docs/plan/sticker-packs.md). Phase 1 holds
 * only the session vibes: free for everyone, forever. Sport stickers, earned
 * through training, join it in phase 2; anything paid comes later still.
 * The art lives in the app (`assets/stickers/vibes/<id>.webp`).
 */
export type StickerKind = 'vibe' | 'sport';
export type StickerTier = 'free' | 'earned';

export interface StickerDef {
  id: string;
  kind: StickerKind;
  /** English name; pt-PT lives in i18n/pt.ts, keyed by this text. */
  name: string;
  tier: StickerTier;
}

export const VIBE_IDS = ['pr', 'proud', 'hyped', 'determined', 'exhausted', 'sore', 'chill', 'coffee', 'matcha', 'hungry', 'restday', 'lazy', 'nervous', 'guilty'] as const;
export type VibeId = (typeof VIBE_IDS)[number];

const VIBE_NAMES: Record<VibeId, string> = {
  pr: 'New record',
  proud: 'Proud',
  hyped: 'Hyped',
  determined: 'Determined',
  exhausted: 'Wiped out',
  sore: 'Sore',
  chill: 'Recovering',
  coffee: 'Coffee first',
  matcha: 'Matcha',
  hungry: 'Hungry',
  restday: 'Sleepy',
  lazy: 'Lazy day',
  nervous: 'Nervous',
  guilty: 'Hmm',
};

export const STICKERS: readonly StickerDef[] = VIBE_IDS.map((id) => ({ id, kind: 'vibe', name: VIBE_NAMES[id], tier: 'free' }));

export function getSticker(id: string): StickerDef | undefined {
  return STICKERS.find((s) => s.id === id);
}

export function isVibeId(id: string): id is VibeId {
  return (VIBE_IDS as readonly string[]).includes(id);
}

/** What the share sheet knows about a session when it suggests a mascot. */
export interface VibeFacts {
  /** Activity type key, or a test's key for a test result. */
  typeKey: string;
  kind?: 'activity' | 'assessment' | 'trophy';
  hasRecord?: boolean;
  hasTrophy?: boolean;
  /** A competition medal (BJJ), or competed without one. */
  competition?: { medal: boolean } | null;
  durationSec?: number | null;
  /** Local hour the session started, 0–23. */
  startHour?: number | null;
}

const CALM_FAMILIES = new Set(['mobility_yoga', 'walking_hiking', 'dance']);
const GRIND_FAMILIES = new Set(['strength', 'seated_strength', 'bjj', 'judo', 'wrestling', 'karate', 'striking', 'climbing']);

/**
 * The mascot the share sheet picks first. The biggest news of the session
 * wins: a record, then a trophy or medal, then how hard or early it was,
 * then the sport's character. The athlete can always change or remove it.
 */
export function suggestVibe(f: VibeFacts): VibeId {
  if (f.hasRecord) return 'pr';
  if (f.kind === 'trophy' || f.hasTrophy || f.competition?.medal) return 'proud';
  if (f.competition) return 'determined';
  if ((f.durationSec ?? 0) >= 90 * 60) return 'exhausted';
  if (f.startHour != null && f.startHour >= 4 && f.startHour < 7) return 'coffee';
  const family = sportFamilyOf(f.typeKey);
  if (family && CALM_FAMILIES.has(family)) return 'chill';
  if (family && GRIND_FAMILIES.has(family)) return 'determined';
  return 'hyped';
}

/** How a share ended against the suggestion, for the phase 3 check. */
export type VibeOutcome = 'kept' | 'swapped' | 'removed';

export function vibeOutcome(suggested: string, chosen: string | null): VibeOutcome {
  return chosen === null ? 'removed' : chosen === suggested ? 'kept' : 'swapped';
}

// ---------------------------------------------------------------------------
// Phase 2: sport stickers, earned by training (docs/PROGRESSION.md "Stickers").

/**
 * How rare an earned sticker is, in the words the trophy room already uses:
 * 'first' is the base sticker (5 days; the key predates the number), then the practice ladder's tiers.
 */
export type StickerRarity = 'first' | 'starter' | 'regular' | 'devotee' | 'lifer';
const tierDays = (tier: number) => PRACTICE_TIERS.find((t) => t.tier === tier)!.days;
const RARITY_DAYS: Record<StickerRarity, number> = { first: 5, starter: tierDays(1), regular: tierDays(2), devotee: tierDays(3), lifer: tierDays(4) };
const RARITY_TIER: Partial<Record<StickerRarity, number>> = { starter: 1, regular: 2, devotee: 3, lifer: 4 };
export const STICKER_RARITIES: readonly StickerRarity[] = ['first', 'starter', 'regular', 'devotee', 'lifer'];

export interface SportStickerDef extends StickerDef {
  kind: 'sport';
  tier: 'earned';
  /** Sport families that earn it; any one of them is enough (tennis or padel for the racket). */
  families: readonly string[];
  rarity: StickerRarity;
  /** Art file in the app, `assets/stickers/sports/<art>.webp`. */
  art: string;
}

const sport = (id: string, name: string, families: string[], rarity: StickerRarity = 'first', art = id): SportStickerDef =>
  ({ id: `sport_${id}`, kind: 'sport', name, tier: 'earned', families, rarity, art });

/**
 * One base sticker per sport that has art, unlocked by 5 days of it, and
 * variants up the practice ladder. The jiu-jitsu belts are a cartoon of
 * commitment, not a grading: blue at Starter, purple at Regular, black only at
 * Lifer (400 days). A sport with no art yet shows in the book as "art on
 * the way"; when its art lands, anyone who qualifies already owns it.
 */
export const SPORT_STICKERS: readonly SportStickerDef[] = [
  sport('running', 'Running', ['running']),
  sport('cycling', 'Cycling', ['cycling']),
  sport('swimming', 'Swimming', ['swimming', 'para_swimming']),
  sport('strength', 'Strength', ['strength']),
  sport('bjj', 'Jiu-Jitsu', ['bjj']),
  sport('bjj_blue', 'Jiu-Jitsu: blue belt', ['bjj'], 'starter', 'bjj-blue'),
  sport('bjj_purple', 'Jiu-Jitsu: purple belt', ['bjj'], 'regular', 'bjj-purple'),
  sport('bjj_black', 'Jiu-Jitsu: black belt', ['bjj'], 'lifer', 'bjj-black'),
  sport('striking', 'Striking', ['striking']),
  sport('football', 'Football', ['football']),
  sport('basketball', 'Basketball', ['basketball']),
  sport('racket', 'Racket', ['tennis', 'padel']),
  sport('walking', 'Walking and Hiking', ['walking_hiking']),
  sport('mobility', 'Mobility and Yoga', ['mobility_yoga']),
  sport('surfing', 'Surfing', ['surfing']),
  sport('volleyball', 'Volleyball', ['volleyball']),
  sport('handball', 'Handball', ['handball']),
  sport('rowing', 'Rowing', ['rowing']),
  sport('judo', 'Judo', ['judo']),
  sport('dance', 'Dance', ['dance']),
  sport('conditioning', 'Conditioning', ['conditioning']),
  sport('crossfit', 'CrossFit', ['crossfit']),
  sport('climbing', 'Climbing', ['climbing']),
  sport('karate', 'Karate', ['karate']),
  sport('wrestling', 'Wrestling', ['wrestling']),
  sport('rugby', 'Rugby', ['rugby']),
  sport('snow', 'Snow Sports', ['snow_sports']),
  sport('wheelchair_racing', 'Wheelchair Racing', ['wheelchair_racing'], 'first', 'wheelchair-racing'),
  sport('handcycling', 'Handcycling', ['handcycling']),
  sport('wheelchair_basketball', 'Wheelchair Basketball', ['wheelchair_basketball'], 'first', 'wheelchair-basketball'),
  sport('wheelchair_rugby', 'Wheelchair Rugby', ['wheelchair_rugby'], 'first', 'wheelchair-rugby'),
  sport('seated_strength', 'Seated Strength', ['seated_strength'], 'first', 'seated-strength'),
  sport('sitting_volleyball', 'Sitting Volleyball', ['sitting_volleyball'], 'first', 'sitting-volleyball'),
  sport('boccia', 'Boccia', ['boccia']),
];

const ALL_STICKERS: readonly StickerDef[] = [...STICKERS, ...SPORT_STICKERS];

/** Any sticker, free or earned. */
export function findSticker(id: string): StickerDef | undefined {
  return ALL_STICKERS.find((s) => s.id === id);
}

/** What ownership is computed from: days practised per family, and the trophies held. */
export interface StickerFacts {
  sportDays?: Record<string, number>;
  trophies?: Iterable<string>;
}

/**
 * Whether a sticker is earned. Computed, never stored: it is owned when any of
 * its rules holds, either enough days in one of its families or the matching
 * practice trophy. Recalculating trophies can only re-check it.
 */
export function ownsSportSticker(def: SportStickerDef, f: StickerFacts, trophies: ReadonlySet<string> = new Set(f.trophies ?? [])): boolean {
  const tier = RARITY_TIER[def.rarity];
  return def.families.some((fam) =>
    (f.sportDays?.[fam] ?? 0) >= RARITY_DAYS[def.rarity] || (tier != null && trophies.has(`practice_${fam}_${tier}`)),
  );
}

/** The ids of every sport sticker the athlete owns, in catalogue order. */
export function ownedStickerIds(f: StickerFacts): string[] {
  const trophies = new Set(f.trophies ?? []);
  return SPORT_STICKERS.filter((d) => ownsSportSticker(d, f, trophies)).map((d) => d.id);
}

export interface StickerProgress {
  /** Best family's days so far, capped at the target. */
  current: number;
  target: number;
}

/** How close a locked sticker is: days in its best family against the days it needs. */
export function stickerProgress(def: SportStickerDef, f: StickerFacts): StickerProgress {
  const target = RARITY_DAYS[def.rarity];
  const current = Math.max(0, ...def.families.map((fam) => f.sportDays?.[fam] ?? 0));
  return { current: Math.min(current, target), target };
}

export interface StickerBookSection {
  key: string;
  title: string;
  stickers: SportStickerDef[];
  /** Families of this section with no sticker art yet. */
  waiting: { family: string; name: string }[];
}

/** The sticker book's layout: the trophy room's sections, every sport listed. */
export function stickerBook(): StickerBookSection[] {
  const covered = new Set(SPORT_STICKERS.flatMap((d) => d.families));
  return SPORT_SECTIONS.filter((s) => s.families.length > 0).map((s) => ({
    key: s.key,
    title: s.title,
    stickers: SPORT_STICKERS.filter((d) => d.families.some((fam) => s.families.includes(fam))),
    waiting: s.families.filter((fam) => !covered.has(fam)).map((fam) => ({ family: fam, name: SPORT_FAMILIES.find((x) => x.key === fam)?.name ?? fam })),
  }));
}

/** Days per rarity, for the rules page and tests. */
export function rarityDays(r: StickerRarity): number {
  return RARITY_DAYS[r];
}
