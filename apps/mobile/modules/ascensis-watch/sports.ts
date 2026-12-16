/**
 * Sports the watch apps record. On Apple Watch: the HealthKit workout type
 * (`HKWorkoutActivityType` raw value), matching targets/watch/Sports.swift. On
 * Wear OS: the Health Connect exercise type the phone saves the workout as,
 * matching wear/src/main/java/com/ascensis/wear/Sports.kt. Both apps also tag
 * the saved workout with its Ascensis type. test/watch-sports.test.ts checks all
 * three lists against the engine, HealthKit and Health Connect.
 */
export const WATCH_SPORTS = {
  running: { healthKit: 'running', raw: 37, healthConnect: 'RUNNING', tracksDistance: true },
  walking: { healthKit: 'walking', raw: 52, healthConnect: 'WALKING', tracksDistance: true },
  cycling: { healthKit: 'cycling', raw: 13, healthConnect: 'BIKING', tracksDistance: true },
  football: { healthKit: 'soccer', raw: 41, healthConnect: 'SOCCER', tracksDistance: false, outdoorTracking: true },
  basketball: { healthKit: 'basketball', raw: 6, healthConnect: 'BASKETBALL', tracksDistance: false },
  strength_training: { healthKit: 'traditionalStrengthTraining', raw: 50, healthConnect: 'STRENGTH_TRAINING', tracksDistance: false },
  hiit: { healthKit: 'highIntensityIntervalTraining', raw: 63, healthConnect: 'HIGH_INTENSITY_INTERVAL_TRAINING', tracksDistance: false },
  tennis: { healthKit: 'tennis', raw: 48, healthConnect: 'TENNIS', tracksDistance: false },
  padel: { healthKit: 'paddleSports', raw: 31, healthConnect: 'RACQUETBALL', tracksDistance: false },
  bjj: { healthKit: 'martialArts', raw: 28, healthConnect: 'MARTIAL_ARTS', tracksDistance: false },
  martial_arts: { healthKit: 'boxing', raw: 8, healthConnect: 'BOXING', tracksDistance: false },
  volleyball: { healthKit: 'volleyball', raw: 51, healthConnect: 'VOLLEYBALL', tracksDistance: false },
  rugby: { healthKit: 'rugby', raw: 36, healthConnect: 'RUGBY', tracksDistance: false, outdoorTracking: true },
  handball: { healthKit: 'handball', raw: 23, healthConnect: 'HANDBALL', tracksDistance: false },
  rowing: { healthKit: 'rowing', raw: 35, healthConnect: 'ROWING', tracksDistance: false },
  climbing: { healthKit: 'climbing', raw: 9, healthConnect: 'ROCK_CLIMBING', tracksDistance: false },
  yoga: { healthKit: 'yoga', raw: 57, healthConnect: 'YOGA', tracksDistance: false },
  mobility: { healthKit: 'flexibility', raw: 62, healthConnect: 'STRETCHING', tracksDistance: false },
  core_training: { healthKit: 'coreTraining', raw: 59, healthConnect: 'PILATES', tracksDistance: false },
  other_sport: { healthKit: 'other', raw: 3000, healthConnect: 'OTHER_WORKOUT', tracksDistance: false },
} as const satisfies Record<string, { healthKit: string; raw: number; healthConnect: string; tracksDistance: boolean; outdoorTracking?: boolean }>;

export type WatchSportKey = keyof typeof WATCH_SPORTS;
/** Sports that record with GPS when the phone starts them: distance sports, and field sports played outdoors. */
export const startsOutdoors = (key: WatchSportKey): boolean => WATCH_SPORTS[key].tracksDistance || 'outdoorTracking' in WATCH_SPORTS[key];

export const isWatchSport = (typeKey: string): typeKey is WatchSportKey => typeKey in WATCH_SPORTS;
