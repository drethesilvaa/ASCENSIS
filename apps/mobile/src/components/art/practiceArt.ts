import type { ImageSourcePropType } from 'react-native';

/**
 * The practice ladder (engine: config/sportFamilies.ts). Each trophy is a
 * metal rim for its tier with the sport's emblem laid on top.
 */
export const SPORT_EMBLEMS: Record<string, ImageSourcePropType> = {
  basketball: require('../../../assets/badges/sports/basketball.webp'),
  bjj: require('../../../assets/badges/sports/bjj.webp'),
  boccia: require('../../../assets/badges/sports/boccia.webp'),
  climbing: require('../../../assets/badges/sports/climbing.webp'),
  conditioning: require('../../../assets/badges/sports/conditioning.webp'),
  crossfit: require('../../../assets/badges/sports/crossfit.webp'),
  cycling: require('../../../assets/badges/sports/cycling.webp'),
  dance: require('../../../assets/badges/sports/dance.webp'),
  football: require('../../../assets/badges/sports/football.webp'),
  handball: require('../../../assets/badges/sports/handball.webp'),
  handcycling: require('../../../assets/badges/sports/handcycling.webp'),
  judo: require('../../../assets/badges/sports/judo.webp'),
  karate: require('../../../assets/badges/sports/karate.webp'),
  mobility_yoga: require('../../../assets/badges/sports/mobility_yoga.webp'),
  padel: require('../../../assets/badges/sports/padel.webp'),
  para_swimming: require('../../../assets/badges/sports/para_swimming.webp'),
  rowing: require('../../../assets/badges/sports/rowing.webp'),
  rugby: require('../../../assets/badges/sports/rugby.webp'),
  running: require('../../../assets/badges/sports/running.webp'),
  seated_strength: require('../../../assets/badges/sports/seated_strength.webp'),
  sitting_volleyball: require('../../../assets/badges/sports/sitting_volleyball.webp'),
  snow_sports: require('../../../assets/badges/sports/snow_sports.webp'),
  strength: require('../../../assets/badges/sports/strength.webp'),
  striking: require('../../../assets/badges/sports/striking.webp'),
  surfing: require('../../../assets/badges/sports/surfing.webp'),
  swimming: require('../../../assets/badges/sports/swimming.webp'),
  tennis: require('../../../assets/badges/sports/tennis.webp'),
  volleyball: require('../../../assets/badges/sports/volleyball.webp'),
  walking_hiking: require('../../../assets/badges/sports/walking_hiking.webp'),
  wheelchair_basketball: require('../../../assets/badges/sports/wheelchair_basketball.webp'),
  wheelchair_racing: require('../../../assets/badges/sports/wheelchair_racing.webp'),
  wheelchair_rugby: require('../../../assets/badges/sports/wheelchair_rugby.webp'),
  wrestling: require('../../../assets/badges/sports/wrestling.webp'),
};

export const TIER_RIMS: Record<number, ImageSourcePropType> = {
  1: require('../../../assets/badges/tiers/rim_bronze.webp'),
  2: require('../../../assets/badges/tiers/rim_silver.webp'),
  3: require('../../../assets/badges/tiers/rim_gold.webp'),
  4: require('../../../assets/badges/tiers/rim_platinum.webp'),
};

/** Signature trophy emblems (engine: content/signature.ts), laid on a tier rim. R1–R4 are complete medals in achievementArt.ts. */
export const SIGNATURE_EMBLEMS: Record<string, ImageSourcePropType> = {
  R5: require('../../../assets/badges/signature/R5.webp'),
  R6: require('../../../assets/badges/signature/R6.webp'),
  R7: require('../../../assets/badges/signature/R7.webp'),
  W1: require('../../../assets/badges/signature/W1.webp'),
  W2: require('../../../assets/badges/signature/W2.webp'),
  W3: require('../../../assets/badges/signature/W3.webp'),
  C1: require('../../../assets/badges/signature/C1.webp'),
  C2: require('../../../assets/badges/signature/C2.webp'),
  C3: require('../../../assets/badges/signature/C3.webp'),
  A1: require('../../../assets/badges/signature/A1.webp'),
  S1: require('../../../assets/badges/signature/S1.webp'),
  S2: require('../../../assets/badges/signature/S2.webp'),
  O1: require('../../../assets/badges/signature/O1.webp'),
  L1: require('../../../assets/badges/signature/L1.webp'),
  L2: require('../../../assets/badges/signature/L2.webp'),
  L3: require('../../../assets/badges/signature/L3.webp'),
  L4: require('../../../assets/badges/signature/L4.webp'),
  L5: require('../../../assets/badges/signature/L5.webp'),
  L6: require('../../../assets/badges/signature/L6.webp'),
  L7: require('../../../assets/badges/signature/L7.webp'),
  L8: require('../../../assets/badges/signature/L8.webp'),
  H1: require('../../../assets/badges/signature/H1.webp'),
  H2: require('../../../assets/badges/signature/H2.webp'),
  // No painted emblem of its own yet: the WOD Logbook wears the benchmark emblem.
  H3: require('../../../assets/badges/signature/H2.webp'),
  B1: require('../../../assets/badges/signature/B1.webp'),
  B2: require('../../../assets/badges/signature/B2.webp'),
  B3: require('../../../assets/badges/signature/B3.webp'),
  B4: require('../../../assets/badges/signature/B4.webp'),
  K1: require('../../../assets/badges/signature/K1.webp'),
  K2: require('../../../assets/badges/signature/K2.webp'),
  X1: require('../../../assets/badges/signature/X1.webp'),
  X2: require('../../../assets/badges/signature/X2.webp'),
  // Family hours ladders wear their sport's emblem.
  T1: SPORT_EMBLEMS.football!,
  T2: SPORT_EMBLEMS.basketball!,
  T3: SPORT_EMBLEMS.volleyball!,
  T4: SPORT_EMBLEMS.rugby!,
  T5: SPORT_EMBLEMS.handball!,
  T6: SPORT_EMBLEMS.wheelchair_basketball!,
  T7: SPORT_EMBLEMS.wheelchair_rugby!,
  T8: SPORT_EMBLEMS.sitting_volleyball!,
  T9: SPORT_EMBLEMS.boccia!,
  P1: SPORT_EMBLEMS.tennis!,
  P2: SPORT_EMBLEMS.padel!,
  M1: SPORT_EMBLEMS.karate!,
  M2: SPORT_EMBLEMS.striking!,
  G1: SPORT_EMBLEMS.climbing!,
  U1: SPORT_EMBLEMS.surfing!,
  U2: SPORT_EMBLEMS.snow_sports!,
  D1: SPORT_EMBLEMS.dance!,
  Y1: SPORT_EMBLEMS.mobility_yoga!,
  Q1: SPORT_EMBLEMS.seated_strength!,
};

/**
 * `practice_<family>_<tier>`, `sig_<ID>_<tier>` or a single `sig_<ID>` → its layers,
 * or undefined for any other key. A single signature medal wears the bronze rim.
 */
/** Hours ladders (engine 1.8.0) share their sport's emblem with the practice ladder: a clock mark tells them apart. */
const HOURS_LADDERS = new Set(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'P1', 'P2', 'M1', 'M2', 'G1', 'U1', 'U2', 'D1', 'Y1', 'Q1']);

export function practiceArt(key: string | undefined): { rim: ImageSourcePropType; emblem: ImageSourcePropType; mark?: 'hours' } | undefined {
  if (!key) return undefined;
  const p = /^practice_([a-z_]+)_([1-4])$/.exec(key);
  if (p) {
    const emblem = SPORT_EMBLEMS[p[1]!];
    return emblem ? { rim: TIER_RIMS[Number(p[2])]!, emblem } : undefined;
  }
  const s = /^sig_([A-Z][0-9])(?:_([1-4]))?$/.exec(key);
  const emblem = s ? SIGNATURE_EMBLEMS[s[1]!] : undefined;
  if (!emblem) return undefined;
  return { rim: TIER_RIMS[Number(s![2] ?? 1)]!, emblem, ...(HOURS_LADDERS.has(s![1]!) ? { mark: 'hours' as const } : {}) };
}

/** The ladder a tiered trophy belongs to (`practice_running`, `sig_R5`), or null for a single trophy. */
export function ladderOf(key: string): string | null {
  const m = /^(practice_[a-z_]+|sig_[A-Z][0-9])_[1-4]$/.exec(key);
  return m ? m[1]! : null;
}

/** Whether an achievement has painted art (single image or layered). */
export function hasPracticeArt(key: string | undefined): boolean {
  return practiceArt(key) !== undefined;
}
