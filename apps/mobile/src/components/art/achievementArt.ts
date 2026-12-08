import type { ImageSourcePropType } from 'react-native';

/**
 * Painted medallions by achievement key. They have a transparent
 * background, so they need no crop. An achievement added without art
 * keeps the vector medal (TrophyMedal).
 */
export const ACHIEVEMENT_ART: Record<string, ImageSourcePropType> = {
  streak_3: require('../../../assets/badges/achievements/streak_3.webp'),
  streak_7: require('../../../assets/badges/achievements/streak_7.webp'),
  streak_30: require('../../../assets/badges/achievements/streak_30.webp'),
  streak_100: require('../../../assets/badges/achievements/streak_100.webp'),
  first_solve: require('../../../assets/badges/achievements/first_solve.webp'),
  games_25: require('../../../assets/badges/achievements/games_25.webp'),
  games_100: require('../../../assets/badges/achievements/games_100.webp'),
  games_500: require('../../../assets/badges/achievements/games_500.webp'),
  hard_logic: require('../../../assets/badges/achievements/hard_logic.webp'),
  quick_reckoner: require('../../../assets/badges/achievements/quick_reckoner.webp'),
  adept: require('../../../assets/badges/achievements/adept.webp'),
  attuned: require('../../../assets/badges/achievements/attuned.webp'),
  banner: require('../../../assets/badges/achievements/banner.webp'),
  belt_hundred_hours: require('../../../assets/badges/achievements/belt_hundred_hours.webp'),
  belt_promotion: require('../../../assets/badges/achievements/belt_promotion.webp'),
  belt_verified: require('../../../assets/badges/achievements/belt_verified.webp'),
  eight_measures: require('../../../assets/badges/achievements/eight_measures.webp'),
  established_three: require('../../../assets/badges/achievements/established_three.webp'),
  exalted: require('../../../assets/badges/achievements/exalted.webp'),
  fifty_ascents: require('../../../assets/badges/achievements/fifty_ascents.webp'),
  fifty_two_weeks: require('../../../assets/badges/achievements/fifty_two_weeks.webp'),
  first_challenge: require('../../../assets/badges/achievements/first_challenge.webp'),
  first_measure: require('../../../assets/badges/achievements/first_measure.webp'),
  first_record: require('../../../assets/badges/achievements/first_record.webp'),
  first_rivalry: require('../../../assets/badges/achievements/first_rivalry.webp'),
  first_step: require('../../../assets/badges/achievements/first_step.webp'),
  first_stripe: require('../../../assets/badges/achievements/first_stripe.webp'),
  five_rivalries: require('../../../assets/badges/achievements/five_rivalries.webp'),
  four_weeks: require('../../../assets/badges/achievements/four_weeks.webp'),
  hundred_quests: require('../../../assets/badges/achievements/hundred_quests.webp'),
  level_10: require('../../../assets/badges/achievements/level_10.webp'),
  level_25: require('../../../assets/badges/achievements/level_25.webp'),
  rekindled: require('../../../assets/badges/achievements/rekindled.webp'),
  rivalry_victor: require('../../../assets/badges/achievements/rivalry_victor.webp'),
  ten_quests: require('../../../assets/badges/achievements/ten_quests.webp'),
  ten_records: require('../../../assets/badges/achievements/ten_records.webp'),
  three_measures: require('../../../assets/badges/achievements/three_measures.webp'),
  twelve_weeks: require('../../../assets/badges/achievements/twelve_weeks.webp'),
  two_paths: require('../../../assets/badges/achievements/two_paths.webp'),
  veteran: require('../../../assets/badges/achievements/veteran.webp'),
  // These four are a rank or profile reached, so they wear that art.
  rank_wayfarer: require('../../../assets/art/ranks/wayfarer.webp'),
  rank_cragsworn: require('../../../assets/art/ranks/cragsworn.webp'),
  rank_highwarden: require('../../../assets/art/ranks/highwarden.webp'),
  wakened: require('../../../assets/badges/trained-athlete.webp'),
  // Signature running firsts are complete medals; the other signature trophies are layered (practiceArt.ts).
  sig_R1: require('../../../assets/badges/signature/R1.webp'),
  sig_R2: require('../../../assets/badges/signature/R2.webp'),
  sig_R3: require('../../../assets/badges/signature/R3.webp'),
  sig_R4: require('../../../assets/badges/signature/R4.webp'),
};
