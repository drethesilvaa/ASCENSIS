/**
 * Sport families for the practice ladder: one emblem and one set of four
 * trophies per family. Several activity types can share a family (a
 * stretching session and a yoga class both count as mobility and yoga).
 * Family keys are also the file names in apps/mobile/assets/badges/sports.
 */
export interface SportFamily {
  key: string;
  /** Singular noun used in trophy titles ("Running Starter"). */
  name: string;
  typeKeys: readonly string[];
}

export const SPORT_FAMILIES: readonly SportFamily[] = [
  { key: 'running', name: 'Running', typeKeys: ['running'] },
  { key: 'walking_hiking', name: 'Walking and Hiking', typeKeys: ['walking'] },
  { key: 'cycling', name: 'Cycling', typeKeys: ['cycling'] },
  { key: 'swimming', name: 'Swimming', typeKeys: ['swimming'] },
  { key: 'rowing', name: 'Rowing', typeKeys: ['rowing'] },
  { key: 'strength', name: 'Strength', typeKeys: ['strength_training', 'bodyweight_training'] },
  { key: 'conditioning', name: 'Conditioning', typeKeys: ['wod', 'hiit', 'core_training'] },
  { key: 'crossfit', name: 'CrossFit', typeKeys: ['crossfit'] },
  { key: 'bjj', name: 'Jiu-Jitsu', typeKeys: ['bjj'] },
  { key: 'judo', name: 'Judo', typeKeys: ['judo'] },
  { key: 'wrestling', name: 'Wrestling', typeKeys: ['wrestling'] },
  { key: 'karate', name: 'Karate', typeKeys: ['karate'] },
  { key: 'striking', name: 'Striking', typeKeys: ['martial_arts'] },
  { key: 'football', name: 'Football', typeKeys: ['football'] },
  { key: 'rugby', name: 'Rugby', typeKeys: ['rugby'] },
  { key: 'basketball', name: 'Basketball', typeKeys: ['basketball'] },
  { key: 'volleyball', name: 'Volleyball', typeKeys: ['volleyball'] },
  { key: 'handball', name: 'Handball', typeKeys: ['handball'] },
  { key: 'tennis', name: 'Tennis', typeKeys: ['tennis'] },
  { key: 'padel', name: 'Padel', typeKeys: ['padel'] },
  { key: 'climbing', name: 'Climbing', typeKeys: ['climbing'] },
  { key: 'surfing', name: 'Surfing', typeKeys: ['surfing'] },
  { key: 'snow_sports', name: 'Snow Sports', typeKeys: ['skiing'] },
  { key: 'dance', name: 'Dance', typeKeys: ['dance'] },
  { key: 'mobility_yoga', name: 'Mobility and Yoga', typeKeys: ['mobility', 'stretching', 'yoga'] },
  { key: 'wheelchair_racing', name: 'Wheelchair Racing', typeKeys: ['wheelchair_racing'] },
  { key: 'handcycling', name: 'Handcycling', typeKeys: ['handcycling'] },
  { key: 'para_swimming', name: 'Para Swimming', typeKeys: ['para_swimming'] },
  { key: 'seated_strength', name: 'Seated Strength', typeKeys: ['seated_strength'] },
  { key: 'wheelchair_basketball', name: 'Wheelchair Basketball', typeKeys: ['wheelchair_basketball'] },
  { key: 'wheelchair_rugby', name: 'Wheelchair Rugby', typeKeys: ['wheelchair_rugby'] },
  { key: 'sitting_volleyball', name: 'Sitting Volleyball', typeKeys: ['sitting_volleyball'] },
  { key: 'boccia', name: 'Boccia', typeKeys: ['boccia'] },
];

const BY_TYPE = new Map(SPORT_FAMILIES.flatMap((f) => f.typeKeys.map((t) => [t, f.key] as const)));

/** The family an activity type counts towards, or undefined (steps, sleep, "other sport"). */
export function sportFamilyOf(typeKey: string): string | undefined {
  return BY_TYPE.get(typeKey);
}

/** Days practised for each tier: Starter, Regular, Devotee, Lifer. */
export const PRACTICE_TIERS = [
  { tier: 1, days: 10, label: 'Starter' },
  { tier: 2, days: 50, label: 'Regular' },
  { tier: 3, days: 150, label: 'Devotee' },
  { tier: 4, days: 400, label: 'Lifer' },
] as const;
