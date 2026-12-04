import type { ProfileBanner } from '@ascensis/engine';
import type { ImageSourcePropType } from 'react-native';

/**
 * Header art for the live-workout screen: one photo per sport family, in a dark and a light
 * version (WebP, 1100 px wide). Sports without an entry fall back to the `other` art.
 */
/** The sport families with header art. The engine's PROFILE_BANNERS is the same list, so any of them can be a profile banner. */
export type SportHeaderFamily = ProfileBanner;

const ART: Record<SportHeaderFamily, { dark: ImageSourcePropType; light: ImageSourcePropType }> = {
  adaptive_court: { dark: require('@/assets/art/sport-headers/adaptive_court-dark.webp'), light: require('@/assets/art/sport-headers/adaptive_court-light.webp') },
  adaptive_road: { dark: require('@/assets/art/sport-headers/adaptive_road-dark.webp'), light: require('@/assets/art/sport-headers/adaptive_road-light.webp') },
  adaptive_strength: { dark: require('@/assets/art/sport-headers/adaptive_strength-dark.webp'), light: require('@/assets/art/sport-headers/adaptive_strength-light.webp') },
  boccia: { dark: require('@/assets/art/sport-headers/boccia-dark.webp'), light: require('@/assets/art/sport-headers/boccia-light.webp') },
  climb: { dark: require('@/assets/art/sport-headers/climb-dark.webp'), light: require('@/assets/art/sport-headers/climb-light.webp') },
  conditioning: { dark: require('@/assets/art/sport-headers/conditioning-dark.webp'), light: require('@/assets/art/sport-headers/conditioning-light.webp') },
  crossfit: { dark: require('@/assets/art/sport-headers/crossfit-dark.webp'), light: require('@/assets/art/sport-headers/crossfit-light.webp') },
  court: { dark: require('@/assets/art/sport-headers/court-dark.webp'), light: require('@/assets/art/sport-headers/court-light.webp') },
  cycle: { dark: require('@/assets/art/sport-headers/cycle-dark.webp'), light: require('@/assets/art/sport-headers/cycle-light.webp') },
  dance: { dark: require('@/assets/art/sport-headers/dance-dark.webp'), light: require('@/assets/art/sport-headers/dance-light.webp') },
  field: { dark: require('@/assets/art/sport-headers/field-dark.webp'), light: require('@/assets/art/sport-headers/field-light.webp') },
  grapple: { dark: require('@/assets/art/sport-headers/grapple-dark.webp'), light: require('@/assets/art/sport-headers/grapple-light.webp') },
  handball: { dark: require('@/assets/art/sport-headers/handball-dark.webp'), light: require('@/assets/art/sport-headers/handball-light.webp') },
  handcycling: { dark: require('@/assets/art/sport-headers/handcycling-dark.webp'), light: require('@/assets/art/sport-headers/handcycling-light.webp') },
  hike: { dark: require('@/assets/art/sport-headers/hike-dark.webp'), light: require('@/assets/art/sport-headers/hike-light.webp') },
  mind: { dark: require('@/assets/art/sport-headers/mind-dark.webp'), light: require('@/assets/art/sport-headers/mind-light.webp') },
  other: { dark: require('@/assets/art/sport-headers/other-dark.webp'), light: require('@/assets/art/sport-headers/other-light.webp') },
  para_swim: { dark: require('@/assets/art/sport-headers/para_swim-dark.webp'), light: require('@/assets/art/sport-headers/para_swim-light.webp') },
  racket: { dark: require('@/assets/art/sport-headers/racket-dark.webp'), light: require('@/assets/art/sport-headers/racket-light.webp') },
  row: { dark: require('@/assets/art/sport-headers/row-dark.webp'), light: require('@/assets/art/sport-headers/row-light.webp') },
  rugby: { dark: require('@/assets/art/sport-headers/rugby-dark.webp'), light: require('@/assets/art/sport-headers/rugby-light.webp') },
  run: { dark: require('@/assets/art/sport-headers/run-dark.webp'), light: require('@/assets/art/sport-headers/run-light.webp') },
  sitting_volleyball: { dark: require('@/assets/art/sport-headers/sitting_volleyball-dark.webp'), light: require('@/assets/art/sport-headers/sitting_volleyball-light.webp') },
  snow: { dark: require('@/assets/art/sport-headers/snow-dark.webp'), light: require('@/assets/art/sport-headers/snow-light.webp') },
  strength: { dark: require('@/assets/art/sport-headers/strength-dark.webp'), light: require('@/assets/art/sport-headers/strength-light.webp') },
  strike: { dark: require('@/assets/art/sport-headers/strike-dark.webp'), light: require('@/assets/art/sport-headers/strike-light.webp') },
  surf: { dark: require('@/assets/art/sport-headers/surf-dark.webp'), light: require('@/assets/art/sport-headers/surf-light.webp') },
  swim: { dark: require('@/assets/art/sport-headers/swim-dark.webp'), light: require('@/assets/art/sport-headers/swim-light.webp') },
  tennis: { dark: require('@/assets/art/sport-headers/tennis-dark.webp'), light: require('@/assets/art/sport-headers/tennis-light.webp') },
  volleyball: { dark: require('@/assets/art/sport-headers/volleyball-dark.webp'), light: require('@/assets/art/sport-headers/volleyball-light.webp') },
  wheelchair_rugby: { dark: require('@/assets/art/sport-headers/wheelchair_rugby-dark.webp'), light: require('@/assets/art/sport-headers/wheelchair_rugby-light.webp') },
  wrestling: { dark: require('@/assets/art/sport-headers/wrestling-dark.webp'), light: require('@/assets/art/sport-headers/wrestling-light.webp') },
};

/** Which header each sport uses. */
export const SPORT_HEADER: Readonly<Record<string, SportHeaderFamily>> = {
  running: 'run',
  walking: 'hike',
  steps: 'hike',
  cycling: 'cycle',
  swimming: 'swim',
  para_swimming: 'para_swim',
  rowing: 'row',
  wheelchair_racing: 'adaptive_road',
  handcycling: 'handcycling',
  skiing: 'snow',
  strength_training: 'strength',
  bodyweight_training: 'strength',
  core_training: 'strength',
  seated_strength: 'adaptive_strength',
  wod: 'conditioning',
  hiit: 'conditioning',
  crossfit: 'crossfit',
  bjj: 'grapple',
  judo: 'grapple',
  wrestling: 'wrestling',
  karate: 'strike',
  martial_arts: 'strike',
  football: 'field',
  rugby: 'rugby',
  basketball: 'court',
  volleyball: 'volleyball',
  handball: 'handball',
  tennis: 'tennis',
  padel: 'racket',
  wheelchair_basketball: 'adaptive_court',
  wheelchair_rugby: 'wheelchair_rugby',
  sitting_volleyball: 'sitting_volleyball',
  boccia: 'boccia',
  climbing: 'climb',
  surfing: 'surf',
  dance: 'dance',
  yoga: 'mind',
  mobility: 'mind',
  stretching: 'mind',
  recovery: 'mind',
  habit: 'mind',
  other_sport: 'other',
};

/** One family's header art, for the profile banner. */
export function sportHeaderArt(family: SportHeaderFamily, theme: 'dark' | 'light'): ImageSourcePropType {
  return ART[family][theme];
}

export function sportHeader(typeKey: string, theme: 'dark' | 'light'): ImageSourcePropType {
  // Sleep, water and meals are not sports: they have their own art rather than a banner family.
  if (typeKey === 'sleep' || typeKey === 'hydration' || typeKey === 'nutrition') return GOAL_HEADER[typeKey][theme];
  return ART[SPORT_HEADER[typeKey] ?? 'other'][theme];
}

/** The rivalry screen's header: two athletes racing up a ridge, in gold and lavender like the two sides. */
export const RIVALRY_HEADER: { dark: ImageSourcePropType; light: ImageSourcePropType } = {
  dark: require('@/assets/art/sport-headers/rivalry-dark.webp'),
  light: require('@/assets/art/sport-headers/rivalry-light.webp'),
};

/** Header art for challenge goals that are not a sport: sleep, water, meals and rest days. */
export const GOAL_HEADER: Record<'sleep' | 'hydration' | 'nutrition' | 'rest', { dark: ImageSourcePropType; light: ImageSourcePropType }> = {
  sleep: { dark: require('@/assets/art/sport-headers/goal_sleep-dark.webp'), light: require('@/assets/art/sport-headers/goal_sleep-light.webp') },
  hydration: { dark: require('@/assets/art/sport-headers/goal_hydration-dark.webp'), light: require('@/assets/art/sport-headers/goal_hydration-light.webp') },
  nutrition: { dark: require('@/assets/art/sport-headers/goal_nutrition-dark.webp'), light: require('@/assets/art/sport-headers/goal_nutrition-light.webp') },
  rest: { dark: require('@/assets/art/sport-headers/goal_rest-dark.webp'), light: require('@/assets/art/sport-headers/goal_rest-light.webp') },
};
