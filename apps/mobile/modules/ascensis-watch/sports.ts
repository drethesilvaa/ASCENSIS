/**
 * Sports the Apple Watch app records, with the HealthKit workout type it uses
 * (`HKWorkoutActivityType` raw value). Must match targets/watch/Sports.swift;
 * test/watch-sports.test.ts checks both against the engine and HealthKit.
 */
export const WATCH_SPORTS = {
  running: { healthKit: 'running', raw: 37, tracksDistance: true },
  walking: { healthKit: 'walking', raw: 52, tracksDistance: true },
  cycling: { healthKit: 'cycling', raw: 13, tracksDistance: true },
  football: { healthKit: 'soccer', raw: 41, tracksDistance: false },
  basketball: { healthKit: 'basketball', raw: 6, tracksDistance: false },
  strength_training: { healthKit: 'traditionalStrengthTraining', raw: 50, tracksDistance: false },
  hiit: { healthKit: 'highIntensityIntervalTraining', raw: 63, tracksDistance: false },
  tennis: { healthKit: 'tennis', raw: 48, tracksDistance: false },
  padel: { healthKit: 'paddleSports', raw: 31, tracksDistance: false },
  bjj: { healthKit: 'martialArts', raw: 28, tracksDistance: false },
  martial_arts: { healthKit: 'boxing', raw: 8, tracksDistance: false },
  volleyball: { healthKit: 'volleyball', raw: 51, tracksDistance: false },
  rugby: { healthKit: 'rugby', raw: 36, tracksDistance: false },
  handball: { healthKit: 'handball', raw: 23, tracksDistance: false },
  rowing: { healthKit: 'rowing', raw: 35, tracksDistance: false },
  climbing: { healthKit: 'climbing', raw: 9, tracksDistance: false },
  yoga: { healthKit: 'yoga', raw: 57, tracksDistance: false },
  mobility: { healthKit: 'flexibility', raw: 62, tracksDistance: false },
  core_training: { healthKit: 'coreTraining', raw: 59, tracksDistance: false },
  other_sport: { healthKit: 'other', raw: 3000, tracksDistance: false },
} as const satisfies Record<string, { healthKit: string; raw: number; tracksDistance: boolean }>;

export type WatchSportKey = keyof typeof WATCH_SPORTS;
export const isWatchSport = (typeKey: string): typeKey is WatchSportKey => typeKey in WATCH_SPORTS;
