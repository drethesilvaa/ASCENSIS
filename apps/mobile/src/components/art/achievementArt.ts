import type { ImageSourcePropType } from 'react-native';

/**
 * Painted medallions for achievements that have their own art, by
 * achievement key. They are cut to the circle with a transparent
 * background, so they need no crop. Achievements without art keep the
 * vector medal (TrophyMedal).
 */
export const ACHIEVEMENT_ART: Record<string, ImageSourcePropType> = {
  streak_3: require('../../../assets/badges/achievements/streak_3.png'),
  streak_7: require('../../../assets/badges/achievements/streak_7.png'),
  streak_30: require('../../../assets/badges/achievements/streak_30.png'),
  streak_100: require('../../../assets/badges/achievements/streak_100.png'),
  first_solve: require('../../../assets/badges/achievements/first_solve.png'),
  games_25: require('../../../assets/badges/achievements/games_25.png'),
  games_100: require('../../../assets/badges/achievements/games_100.png'),
  games_500: require('../../../assets/badges/achievements/games_500.png'),
  hard_logic: require('../../../assets/badges/achievements/hard_logic.png'),
  quick_reckoner: require('../../../assets/badges/achievements/quick_reckoner.png'),
};
