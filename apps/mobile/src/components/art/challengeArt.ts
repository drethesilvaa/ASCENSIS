import type { ImageSourcePropType } from 'react-native';

/**
 * Painted medals with ribbons for finished challenges, by objective.
 * `challenge` stands in for an objective without art of its own.
 */
export const CHALLENGE_ART: Record<string, ImageSourcePropType> = {
  active_days: require('../../../assets/badges/challenges/active_days.webp'),
  activity_count: require('../../../assets/badges/challenges/activity_count.webp'),
  activity_minutes: require('../../../assets/badges/challenges/activity_minutes.webp'),
  assessment_completed: require('../../../assets/badges/challenges/assessment_completed.webp'),
  challenge: require('../../../assets/badges/challenges/challenge.webp'),
  distance_km: require('../../../assets/badges/challenges/distance_km.webp'),
  habit_days: require('../../../assets/badges/challenges/habit_days.webp'),
  personal_record: require('../../../assets/badges/challenges/personal_record.webp'),
  rest_days: require('../../../assets/badges/challenges/rest_days.webp'),
  sleep_regularity: require('../../../assets/badges/challenges/sleep_regularity.webp'),
  step_days: require('../../../assets/badges/challenges/step_days.webp'),
};
