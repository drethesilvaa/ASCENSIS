import { sportFamilyOf } from '../config/sportFamilies.js';

/**
 * The mascot sticker catalogue (docs/plan/sticker-packs.md). Phase 1 holds
 * only the session vibes: free for everyone, forever. Sport stickers, earned
 * through training, join it in phase 2; anything paid comes later still.
 * The art lives in the app (`assets/stickers/vibes/<id>.webp`).
 */
export type StickerKind = 'vibe';
export type StickerTier = 'free';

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

export function vibeOutcome(suggested: VibeId, chosen: VibeId | null): VibeOutcome {
  return chosen === null ? 'removed' : chosen === suggested ? 'kept' : 'swapped';
}
