/**
 * Ranks of the Ascent — original to Ascensis.
 *
 * A rank is a seal granted by the Concord of Summits. It is judged on
 * *rank power* (power computed from peak validated attributes) plus explicit
 * eligibility requirements, so XP alone can never buy a high rank.
 */

export interface RankRequirements {
  /** Minimum rank power (0–10 000). */
  minRankPower: number;
  minLevel: number;
  /** At least `count` core attributes with a peak ≥ `minScore`. */
  coreAttributes?: { count: number; minScore: number };
  /** Distinct standardized or verified assessment types on record. */
  standardizedAssessments?: number;
  /** Best specialization power (peak-based, 0–1000). */
  minSpecializationPower?: number;
  /** Results verified by a third party (competition/federation integration). */
  verifiedResults?: number;
}

export interface RankDef {
  key: string;
  name: string;
  tier: number;
  epithet: string;
  lore: string;
  color: string;
  requirements: RankRequirements;
}

export const RANKS: readonly RankDef[] = [
  {
    key: 'dormant', name: 'Dormant', tier: 1, epithet: 'The Lume sleeps', color: '#7B8794',
    lore: 'Every climber of Ilvaren begins here, at the foot of the Spire, with the Lume asleep in the blood and the whole mountain overhead.',
    requirements: { minRankPower: 0, minLevel: 1 },
  },
  {
    key: 'stirring', name: 'Stirring', tier: 2, epithet: 'First warmth', color: '#9FB3A8',
    lore: 'The first honest effort wakes something. Wardens call it the Stirring: a warmth behind the ribs that was not there before.',
    requirements: { minRankPower: 1300, minLevel: 2 },
  },
  {
    key: 'wayfarer', name: 'Wayfarer', tier: 3, epithet: 'One who has left the valley', color: '#6FA98C',
    lore: 'Wayfarers have walked far enough that the valley lights are behind them. The road has started to answer back.',
    requirements: { minRankPower: 1700, minLevel: 5, coreAttributes: { count: 2, minScore: 25 } },
  },
  {
    key: 'ridgewalker', name: 'Ridgewalker', tier: 4, epithet: 'Sure on narrow ground', color: '#4FA3C4',
    lore: 'On the ridges the wind tests every step. Those who keep their feet there are trusted to guide others up.',
    requirements: { minRankPower: 2400, minLevel: 9, coreAttributes: { count: 3, minScore: 35 }, standardizedAssessments: 1 },
  },
  {
    key: 'cragsworn', name: 'Cragsworn', tier: 5, epithet: 'Oathed to the stone', color: '#5B7FD6',
    lore: 'The Cragsworn take their oath with a hand on bare rock: to climb by their own strength and to record it truthfully.',
    requirements: { minRankPower: 3200, minLevel: 14, coreAttributes: { count: 4, minScore: 45 }, standardizedAssessments: 3 },
  },
  {
    key: 'stormcrest', name: 'Stormcrest', tier: 6, epithet: 'Above the weather', color: '#8566D9',
    lore: 'Past the cloud line the storms are below you. A Stormcrest has a craft of their own and the body to carry it.',
    requirements: { minRankPower: 4100, minLevel: 20, coreAttributes: { count: 5, minScore: 50 }, standardizedAssessments: 5, minSpecializationPower: 450 },
  },
  {
    key: 'highwarden', name: 'Highwarden', tier: 7, epithet: 'Keeper of the upper paths', color: '#B25BD1',
    lore: 'Highwardens keep the upper paths open. Their Lume is steady enough to be seen by others at night.',
    requirements: { minRankPower: 5100, minLevel: 27, coreAttributes: { count: 5, minScore: 60 }, standardizedAssessments: 7, minSpecializationPower: 580 },
  },
  {
    key: 'skyreach', name: 'Skyreach', tier: 8, epithet: 'Where the air thins', color: '#D9667E',
    lore: 'Few lungs are trained for the Skyreach. Fewer minds are patient enough to arrive there without breaking.',
    requirements: { minRankPower: 6200, minLevel: 35, coreAttributes: { count: 6, minScore: 68 }, standardizedAssessments: 9, minSpecializationPower: 700 },
  },
  {
    key: 'zenithbound', name: 'Zenithbound', tier: 9, epithet: 'Within sight of the summit', color: '#E0954A',
    lore: 'The Zenithbound can see the summit fire. Their names are cut into the Concord stair while they still live.',
    requirements: { minRankPower: 7400, minLevel: 44, coreAttributes: { count: 6, minScore: 76 }, standardizedAssessments: 11, minSpecializationPower: 800, verifiedResults: 1 },
  },
  {
    key: 'apex_ascendant', name: 'Apex Ascendant', tier: 10, epithet: 'The summit answers', color: '#F2C94C',
    lore: 'An Apex Ascendant has stood where the Lume first fell. The mountain does not get easier; they have simply become equal to it.',
    requirements: { minRankPower: 8600, minLevel: 55, coreAttributes: { count: 7, minScore: 82 }, standardizedAssessments: 13, minSpecializationPower: 900, verifiedResults: 2 },
  },
];

const BY_KEY = new Map(RANKS.map((r) => [r.key, r]));

export function getRank(key: string): RankDef | undefined {
  return BY_KEY.get(key);
}

/**
 * Leaderboard brackets. Athletes are ranked against peers of similar
 * standing so a newcomer is never listed against a Zenithbound.
 */
export const RANK_BRACKETS: readonly { key: string; name: string; rankKeys: string[] }[] = [
  { key: 'foothills', name: 'The Foothills', rankKeys: ['dormant', 'stirring', 'wayfarer'] },
  { key: 'ridges', name: 'The Ridges', rankKeys: ['ridgewalker', 'cragsworn'] },
  { key: 'heights', name: 'The Heights', rankKeys: ['stormcrest', 'highwarden'] },
  { key: 'summit', name: 'The Summit', rankKeys: ['skyreach', 'zenithbound', 'apex_ascendant'] },
];

export function bracketForRank(rankKey: string): string {
  return RANK_BRACKETS.find((b) => b.rankKeys.includes(rankKey))?.key ?? 'foothills';
}
