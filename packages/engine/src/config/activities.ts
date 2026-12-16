import type { ActivityCategory } from '../types.js';

/**
 * Activity catalogue.
 *
 * `fields` drives the manual-registration form (only `duration` is ever
 * mandatory, and not even that for hydration/nutrition/habits).
 * `xpPerMinute` and `xpCapMinutes` drive XP; `affinity` drives mastery
 * (which core attributes an hour of this activity counts toward).
 */

export type ActivityField =
  | 'duration'
  | 'distance'
  | 'heartRate'
  | 'rpe'
  | 'elevation'
  | 'power'
  | 'splits'
  | 'sets'
  | 'sleepQuality'
  | 'meals'
  | 'water'
  | 'label'
  /** The hardest grade climbed, in the athlete's own scale ("V4", "6b+"). */
  | 'grade'
  | 'rounds'
  | 'steps';

export interface ActivityTypeDef {
  key: string;
  name: string;
  category: ActivityCategory;
  /** Verb used in the UI, e.g. "Log a run". */
  verb: string;
  /** Discipline practised by this activity (drives discipline mastery). */
  disciplineKey?: string;
  fields: ActivityField[];
  /** Logged to the second: the duration picker offers a seconds wheel (pace, erg pieces, "for time" work). */
  preciseDuration?: boolean;
  /** Whether a duration is required. */
  requiresDuration: boolean;
  /** XP per credited minute. 0 for lifestyle logs, which use flat habit rewards. */
  xpPerMinute: number;
  /** Minutes of one session that earn XP. Longer sessions are valid but earn no more. */
  xpCapMinutes: number;
  /** Counts as a training session (for Discipline, rest-day logic and quests). */
  isTraining: boolean;
  /** Counts as deliberate recovery work. */
  isRecovery?: boolean;
  /** Share of each credited hour that counts toward a core attribute's mastery. */
  affinity: Partial<Record<string, number>>;
  /** Plausibility bounds. */
  limits: {
    minDurationSec: number;
    maxDurationSec: number;
    /** km/h: average speed above this is rejected. */
    maxSpeedKmh?: number;
    /** km/h: average speed above this is flagged. */
    flagSpeedKmh?: number;
    maxDistanceKm?: number;
  };
  /** Health-platform workout types that map to this activity. */
  healthKitTypes?: string[];
  healthConnectTypes?: string[];
}

const HOURS = 3600;

export const ACTIVITY_TYPES: readonly ActivityTypeDef[] = [
  // ───────────── Fitness ─────────────
  {
    key: 'steps', name: 'Daily steps', category: 'fitness', verb: 'Log daily steps',
    fields: ['steps'], requiresDuration: false, xpPerMinute: 0, xpCapMinutes: 0, isTraining: false,
    affinity: { endurance: 0.05 },
    limits: { minDurationSec: 0, maxDurationSec: 0 },
  },
  {
    key: 'wod', name: 'WOD / conditioning', category: 'fitness', verb: 'Log a WOD', disciplineKey: 'hybrid',
    fields: ['label', 'sets', 'duration', 'rounds', 'rpe'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.8, xpCapMinutes: 75, isTraining: true,
    affinity: { endurance: 0.35, explosiveness: 0.2, strength: 0.15, coordination: 0.15 },
    limits: { minDurationSec: 2 * 60, maxDurationSec: 4 * HOURS },
  },
  {
    key: 'crossfit', name: 'CrossFit / WOD', category: 'fitness', verb: 'Log CrossFit', disciplineKey: 'crossfit',
    fields: ['label', 'sets', 'duration', 'rounds', 'rpe'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.8, xpCapMinutes: 75, isTraining: true,
    affinity: { endurance: 0.35, explosiveness: 0.2, strength: 0.15, coordination: 0.15 },
    limits: { minDurationSec: 2 * 60, maxDurationSec: 4 * HOURS },
  },
  {
    key: 'strength_training', name: 'Strength training', category: 'fitness', verb: 'Log a lifting session', disciplineKey: 'strength',
    fields: ['sets', 'duration', 'rpe'], requiresDuration: false, xpPerMinute: 1.6, xpCapMinutes: 90, isTraining: true,
    affinity: { strength: 0.7, explosiveness: 0.15, endurance: 0.05 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 5 * HOURS },
    healthKitTypes: ['traditionalStrengthTraining', 'functionalStrengthTraining'], healthConnectTypes: ['STRENGTH_TRAINING', 'WEIGHTLIFTING'],
  },
  {
    key: 'bodyweight_training', name: 'Bodyweight training', category: 'fitness', verb: 'Log a bodyweight session', disciplineKey: 'strength',
    fields: ['sets', 'duration', 'rpe'], requiresDuration: false, xpPerMinute: 1.5, xpCapMinutes: 75, isTraining: true,
    affinity: { strength: 0.5, endurance: 0.2, coordination: 0.15 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 4 * HOURS },
    healthConnectTypes: ['CALISTHENICS'],
  },
  {
    key: 'running', name: 'Running', category: 'fitness', verb: 'Log a run', disciplineKey: 'running',
    fields: ['distance', 'duration', 'heartRate', 'splits', 'elevation', 'rpe'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.5, xpCapMinutes: 90, isTraining: true,
    affinity: { endurance: 0.65, speed: 0.25 },
    // 2:20/km average is beyond any recorded distance performance; 3:00/km is elite.
    limits: { minDurationSec: 60, maxDurationSec: 30 * HOURS, maxSpeedKmh: 25.7, flagSpeedKmh: 20, maxDistanceKm: 320 },
    healthKitTypes: ['running'], healthConnectTypes: ['RUNNING', 'RUNNING_TREADMILL'],
  },
  {
    key: 'walking', name: 'Walking / hiking', category: 'fitness', verb: 'Log a walk',
    fields: ['distance', 'duration', 'elevation'], preciseDuration: true, requiresDuration: true, xpPerMinute: 0.6, xpCapMinutes: 120, isTraining: false,
    affinity: { endurance: 0.4, recovery: 0.2 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 16 * HOURS, maxSpeedKmh: 14, flagSpeedKmh: 9, maxDistanceKm: 120 },
    healthKitTypes: ['walking', 'hiking'], healthConnectTypes: ['WALKING', 'HIKING'],
  },
  {
    key: 'cycling', name: 'Cycling', category: 'fitness', verb: 'Log a ride', disciplineKey: 'cycling',
    fields: ['distance', 'duration', 'heartRate', 'power', 'elevation', 'rpe'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.3, xpCapMinutes: 120, isTraining: true,
    affinity: { endurance: 0.7, speed: 0.1, explosiveness: 0.05 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 30 * HOURS, maxSpeedKmh: 75, flagSpeedKmh: 48, maxDistanceKm: 1200 },
    healthKitTypes: ['cycling'], healthConnectTypes: ['BIKING', 'BIKING_STATIONARY'],
  },
  {
    key: 'swimming', name: 'Swimming', category: 'fitness', verb: 'Log a swim', disciplineKey: 'swimming',
    fields: ['distance', 'duration', 'heartRate', 'rpe'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.6, xpCapMinutes: 90, isTraining: true,
    affinity: { endurance: 0.6, coordination: 0.15, mobility: 0.1 },
    // 100 m in 46 s ≈ 7.8 km/h is world-record sprint pace.
    limits: { minDurationSec: 2 * 60, maxDurationSec: 14 * HOURS, maxSpeedKmh: 7.9, flagSpeedKmh: 5.6, maxDistanceKm: 60 },
    healthKitTypes: ['swimming'], healthConnectTypes: ['SWIMMING_POOL', 'SWIMMING_OPEN_WATER'],
  },
  {
    key: 'core_training', name: 'Core training', category: 'fitness', verb: 'Log core work', disciplineKey: 'hybrid',
    fields: ['sets', 'duration', 'rpe'], requiresDuration: true, xpPerMinute: 1.3, xpCapMinutes: 45, isTraining: true,
    affinity: { strength: 0.5, coordination: 0.2 },
    limits: { minDurationSec: 3 * 60, maxDurationSec: 3 * HOURS },
    healthKitTypes: ['coreTraining'], healthConnectTypes: ['PILATES'],
  },
  {
    key: 'hiit', name: 'HIIT / circuits', category: 'fitness', verb: 'Log a HIIT session', disciplineKey: 'hybrid',
    fields: ['duration', 'heartRate', 'rpe', 'rounds'], requiresDuration: true, xpPerMinute: 1.8, xpCapMinutes: 60, isTraining: true,
    affinity: { endurance: 0.45, explosiveness: 0.25, strength: 0.15 },
    limits: { minDurationSec: 4 * 60, maxDurationSec: 3 * HOURS },
    healthKitTypes: ['highIntensityIntervalTraining', 'crossTraining'], healthConnectTypes: ['HIGH_INTENSITY_INTERVAL_TRAINING', 'BOOT_CAMP'],
  },
  {
    key: 'mobility', name: 'Mobility routine', category: 'fitness', verb: 'Log mobility work',
    fields: ['duration', 'label'], requiresDuration: true, xpPerMinute: 1.0, xpCapMinutes: 45, isTraining: false, isRecovery: true,
    affinity: { mobility: 0.8, recovery: 0.15 },
    limits: { minDurationSec: 3 * 60, maxDurationSec: 3 * HOURS },
    healthKitTypes: ['flexibility'], healthConnectTypes: [],
  },
  {
    key: 'stretching', name: 'Stretching', category: 'fitness', verb: 'Log stretching',
    fields: ['duration'], requiresDuration: true, xpPerMinute: 0.8, xpCapMinutes: 30, isTraining: false, isRecovery: true,
    affinity: { mobility: 0.7, recovery: 0.2 },
    limits: { minDurationSec: 2 * 60, maxDurationSec: 2 * HOURS },
    healthKitTypes: ['cooldown'], healthConnectTypes: ['STRETCHING'],
  },

  // ───────────── Sports ─────────────
  {
    key: 'football', name: 'Football', category: 'sport', verb: 'Log football', disciplineKey: 'football',
    fields: ['duration', 'distance', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.4, xpCapMinutes: 100, isTraining: true,
    affinity: { endurance: 0.4, speed: 0.2, agility: 0.2, coordination: 0.1 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 5 * HOURS, maxSpeedKmh: 30, maxDistanceKm: 25 },
    healthKitTypes: ['soccer'], healthConnectTypes: ['SOCCER'],
  },
  {
    key: 'basketball', name: 'Basketball', category: 'sport', verb: 'Log basketball', disciplineKey: 'basketball',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.4, xpCapMinutes: 100, isTraining: true,
    affinity: { endurance: 0.3, agility: 0.25, explosiveness: 0.2, coordination: 0.15 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 5 * HOURS },
    healthKitTypes: ['basketball'], healthConnectTypes: ['BASKETBALL'],
  },
  {
    key: 'tennis', name: 'Tennis', category: 'sport', verb: 'Log tennis', disciplineKey: 'racket',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.3, xpCapMinutes: 120, isTraining: true,
    affinity: { agility: 0.3, coordination: 0.25, endurance: 0.25, speed: 0.1 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 6 * HOURS },
    healthKitTypes: ['tennis'], healthConnectTypes: ['TENNIS'],
  },
  {
    key: 'padel', name: 'Padel', category: 'sport', verb: 'Log padel', disciplineKey: 'racket',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.2, xpCapMinutes: 120, isTraining: true,
    affinity: { agility: 0.3, coordination: 0.3, endurance: 0.2 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 6 * HOURS },
    healthKitTypes: ['paddleSports', 'racquetball'], healthConnectTypes: ['PADDLING', 'RACQUETBALL'],
  },
  {
    key: 'bjj', name: 'Brazilian Jiu-Jitsu', category: 'sport', verb: 'Log BJJ', disciplineKey: 'bjj',
    fields: ['duration', 'rounds', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.6, xpCapMinutes: 120, isTraining: true,
    affinity: { strength: 0.25, endurance: 0.25, mobility: 0.15, coordination: 0.2 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 5 * HOURS },
    healthKitTypes: ['martialArts'], healthConnectTypes: ['MARTIAL_ARTS'],
  },
  {
    key: 'judo', name: 'Judo', category: 'sport', verb: 'Log judo', disciplineKey: 'judo',
    fields: ['duration', 'rounds', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.6, xpCapMinutes: 120, isTraining: true,
    affinity: { strength: 0.3, endurance: 0.25, explosiveness: 0.15, coordination: 0.15 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 5 * HOURS },
  },
  {
    key: 'wrestling', name: 'Wrestling', category: 'sport', verb: 'Log wrestling', disciplineKey: 'wrestling',
    fields: ['duration', 'rounds', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.6, xpCapMinutes: 120, isTraining: true,
    affinity: { strength: 0.3, endurance: 0.3, explosiveness: 0.15, agility: 0.1 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 5 * HOURS },
    healthKitTypes: ['wrestling'], healthConnectTypes: [],
  },
  {
    key: 'karate', name: 'Karate', category: 'sport', verb: 'Log karate', disciplineKey: 'karate',
    fields: ['duration', 'rounds', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.5, xpCapMinutes: 120, isTraining: true,
    affinity: { speed: 0.25, coordination: 0.25, explosiveness: 0.2, mobility: 0.15 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 5 * HOURS },
  },
  {
    key: 'martial_arts', name: 'Striking / martial arts', category: 'sport', verb: 'Log martial arts', disciplineKey: 'striking',
    fields: ['duration', 'rounds', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.6, xpCapMinutes: 120, isTraining: true,
    affinity: { endurance: 0.25, speed: 0.2, coordination: 0.2, explosiveness: 0.15, agility: 0.1 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 5 * HOURS },
    healthKitTypes: ['boxing', 'kickboxing'], healthConnectTypes: ['BOXING'],
  },
  // ── A11 (report F09, I17): more sports, each with its own type so it is named and counted ──
  {
    key: 'rowing', name: 'Rowing', category: 'fitness', verb: 'Log a row',
    fields: ['duration', 'distance', 'heartRate', 'rpe', 'power'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.3, xpCapMinutes: 120, isTraining: true,
    affinity: { endurance: 0.5, strength: 0.15 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 8 * HOURS, maxSpeedKmh: 25, flagSpeedKmh: 21, maxDistanceKm: 200 },
    healthKitTypes: ['rowing'], healthConnectTypes: ['ROWING', 'ROWING_MACHINE'],
  },
  {
    key: 'climbing', name: 'Climbing / bouldering', category: 'sport', verb: 'Log climbing',
    fields: ['duration', 'rpe', 'label', 'grade'], requiresDuration: true, xpPerMinute: 1.3, xpCapMinutes: 150, isTraining: true,
    affinity: { strength: 0.35, mobility: 0.2, coordination: 0.2 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 12 * HOURS },
    healthKitTypes: ['climbing'], healthConnectTypes: ['ROCK_CLIMBING'],
  },
  {
    key: 'volleyball', name: 'Volleyball', category: 'sport', verb: 'Log volleyball',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.2, xpCapMinutes: 120, isTraining: true,
    affinity: { explosiveness: 0.3, agility: 0.25, coordination: 0.25 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 5 * HOURS },
    healthKitTypes: ['volleyball'], healthConnectTypes: ['VOLLEYBALL'],
  },
  {
    key: 'rugby', name: 'Rugby', category: 'sport', verb: 'Log rugby',
    fields: ['duration', 'distance', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.5, xpCapMinutes: 110, isTraining: true,
    affinity: { strength: 0.25, endurance: 0.3, speed: 0.2, explosiveness: 0.1 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 4 * HOURS, maxSpeedKmh: 30, maxDistanceKm: 20 },
    healthKitTypes: ['rugby'], healthConnectTypes: ['RUGBY'],
  },
  {
    key: 'handball', name: 'Handball', category: 'sport', verb: 'Log handball',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.4, xpCapMinutes: 110, isTraining: true,
    affinity: { endurance: 0.3, explosiveness: 0.2, agility: 0.2, coordination: 0.15 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 4 * HOURS },
    healthKitTypes: ['handball'], healthConnectTypes: ['HANDBALL'],
  },
  {
    key: 'skiing', name: 'Skiing / snowboarding', category: 'sport', verb: 'Log a ski day',
    fields: ['duration', 'distance', 'elevation', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 0.9, xpCapMinutes: 180, isTraining: true,
    affinity: { endurance: 0.3, coordination: 0.25, strength: 0.15 },
    limits: { minDurationSec: 15 * 60, maxDurationSec: 12 * HOURS },
    healthKitTypes: ['downhillSkiing', 'snowboarding', 'crossCountrySkiing'], healthConnectTypes: ['SKIING', 'SNOWBOARDING'],
  },
  {
    key: 'surfing', name: 'Surfing / paddling', category: 'sport', verb: 'Log a surf',
    fields: ['duration', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.1, xpCapMinutes: 150, isTraining: true,
    affinity: { endurance: 0.3, coordination: 0.3, mobility: 0.1 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 8 * HOURS },
    healthKitTypes: ['surfingSports', 'paddleSports'], healthConnectTypes: ['SURFING', 'PADDLING'],
  },
  {
    key: 'dance', name: 'Dance', category: 'fitness', verb: 'Log dance',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.1, xpCapMinutes: 120, isTraining: true,
    affinity: { endurance: 0.3, coordination: 0.3, mobility: 0.15 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 6 * HOURS },
    healthKitTypes: ['cardioDance', 'socialDance'], healthConnectTypes: ['DANCING'],
  },
  // ── A14: adaptive sports ──
  {
    key: 'wheelchair_racing', name: 'Wheelchair racing / pushing', category: 'fitness', verb: 'Log a push', disciplineKey: 'running',
    fields: ['distance', 'duration', 'heartRate', 'rpe', 'splits'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.5, xpCapMinutes: 150, isTraining: true,
    affinity: { endurance: 0.55, speed: 0.2, strength: 0.1 },
    limits: { minDurationSec: 3 * 60, maxDurationSec: 8 * HOURS, maxSpeedKmh: 40, flagSpeedKmh: 32, maxDistanceKm: 200 },
    healthKitTypes: ['wheelchairRunPace', 'wheelchairWalkPace'], healthConnectTypes: ['WHEELCHAIR'],
  },
  {
    key: 'handcycling', name: 'Handcycling', category: 'fitness', verb: 'Log a handbike ride', disciplineKey: 'cycling',
    fields: ['distance', 'duration', 'heartRate', 'rpe', 'power', 'elevation'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.4, xpCapMinutes: 180, isTraining: true,
    affinity: { endurance: 0.55, strength: 0.15 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 10 * HOURS, maxSpeedKmh: 55, flagSpeedKmh: 42, maxDistanceKm: 300 },
    healthKitTypes: ['handCycling'], healthConnectTypes: [],
  },
  {
    key: 'wheelchair_basketball', name: 'Wheelchair basketball', category: 'sport', verb: 'Log wheelchair basketball', disciplineKey: 'basketball',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.4, xpCapMinutes: 120, isTraining: true,
    affinity: { endurance: 0.35, speed: 0.2, coordination: 0.25, agility: 0.1 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 4 * HOURS },
  },
  {
    key: 'wheelchair_rugby', name: 'Wheelchair rugby', category: 'sport', verb: 'Log wheelchair rugby',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.4, xpCapMinutes: 120, isTraining: true,
    affinity: { endurance: 0.35, strength: 0.2, speed: 0.2, agility: 0.1 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 4 * HOURS },
  },
  {
    key: 'sitting_volleyball', name: 'Sitting volleyball', category: 'sport', verb: 'Log sitting volleyball',
    fields: ['duration', 'heartRate', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 1.2, xpCapMinutes: 120, isTraining: true,
    affinity: { coordination: 0.3, agility: 0.25, explosiveness: 0.15, endurance: 0.15 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 4 * HOURS },
  },
  {
    key: 'boccia', name: 'Boccia', category: 'sport', verb: 'Log boccia',
    fields: ['duration', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 0.8, xpCapMinutes: 120, isTraining: true,
    affinity: { coordination: 0.5 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 6 * HOURS },
  },
  {
    key: 'para_swimming', name: 'Para swimming', category: 'fitness', verb: 'Log a swim', disciplineKey: 'swimming',
    fields: ['distance', 'duration', 'heartRate', 'rpe'], preciseDuration: true, requiresDuration: true, xpPerMinute: 1.5, xpCapMinutes: 120, isTraining: true,
    affinity: { endurance: 0.55, mobility: 0.1, strength: 0.1 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 6 * HOURS, maxSpeedKmh: 8, flagSpeedKmh: 6.5, maxDistanceKm: 30 },
  },
  {
    key: 'seated_strength', name: 'Seated strength training', category: 'fitness', verb: 'Log seated strength',
    fields: ['sets', 'duration', 'rpe'], requiresDuration: false, xpPerMinute: 1.6, xpCapMinutes: 90, isTraining: true,
    affinity: { strength: 0.6, endurance: 0.1 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 4 * HOURS },
  },
  {
    key: 'yoga', name: 'Yoga / pilates', category: 'fitness', verb: 'Log yoga', isRecovery: true,
    fields: ['duration', 'rpe', 'label'], requiresDuration: true, xpPerMinute: 0.8, xpCapMinutes: 90, isTraining: true,
    affinity: { mobility: 0.5, recovery: 0.2, strength: 0.05 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 4 * HOURS },
    healthKitTypes: ['yoga', 'pilates'], healthConnectTypes: ['YOGA', 'PILATES'],
  },
  {
    key: 'other_sport', name: 'Other sport', category: 'sport', verb: 'Log a sport',
    fields: ['label', 'duration', 'distance', 'heartRate', 'rpe'], requiresDuration: true, xpPerMinute: 1.2, xpCapMinutes: 100, isTraining: true,
    affinity: { endurance: 0.3, coordination: 0.2, agility: 0.15 },
    limits: { minDurationSec: 10 * 60, maxDurationSec: 10 * HOURS, maxSpeedKmh: 60 },
    healthKitTypes: ['other'], healthConnectTypes: ['OTHER_WORKOUT'],
  },

  // ───────────── Lifestyle ─────────────
  {
    key: 'sleep', name: 'Sleep', category: 'lifestyle', verb: 'Log sleep',
    fields: ['duration', 'sleepQuality'], requiresDuration: true, xpPerMinute: 0, xpCapMinutes: 0, isTraining: false,
    affinity: {},
    limits: { minDurationSec: 20 * 60, maxDurationSec: 18 * HOURS },
    healthKitTypes: ['sleepAnalysis'], healthConnectTypes: ['SLEEP_SESSION'],
  },
  {
    key: 'nutrition', name: 'Nutrition', category: 'lifestyle', verb: 'Log a meal',
    fields: ['meals', 'water'], requiresDuration: false, xpPerMinute: 0, xpCapMinutes: 0, isTraining: false,
    affinity: {},
    limits: { minDurationSec: 0, maxDurationSec: 0 },
  },
  {
    key: 'hydration', name: 'Hydration', category: 'lifestyle', verb: 'Log water',
    fields: ['water'], requiresDuration: false, xpPerMinute: 0, xpCapMinutes: 0, isTraining: false,
    affinity: {},
    limits: { minDurationSec: 0, maxDurationSec: 0 },
    healthKitTypes: ['dietaryWater'], healthConnectTypes: ['HYDRATION'],
  },
  {
    key: 'recovery', name: 'Recovery session', category: 'lifestyle', verb: 'Log recovery',
    fields: ['label', 'duration'], requiresDuration: true, xpPerMinute: 0, xpCapMinutes: 0, isTraining: false, isRecovery: true,
    affinity: { recovery: 0.6 },
    limits: { minDurationSec: 5 * 60, maxDurationSec: 4 * HOURS },
    healthKitTypes: ['mindAndBody'], healthConnectTypes: ['GUIDED_BREATHING'],
  },
  {
    key: 'habit', name: 'Daily habit', category: 'lifestyle', verb: 'Check off a habit',
    fields: ['label'], requiresDuration: false, xpPerMinute: 0, xpCapMinutes: 0, isTraining: false,
    affinity: {},
    limits: { minDurationSec: 0, maxDurationSec: 0 },
  },
];

const BY_KEY = new Map(ACTIVITY_TYPES.map((a) => [a.key, a]));

export function getActivityType(key: string): ActivityTypeDef | undefined {
  return BY_KEY.get(key);
}

/** Categories whose sessions can carry an event photo. */
export const PHOTO_CATEGORIES = ['fitness', 'sport'] as const;
/** Lifestyle logs people like to picture (a meal, an ice bath). Sleep, water and habits stay without. */
export const PHOTO_LIFESTYLE_TYPES = ['nutrition', 'recovery'] as const;

/** Whether a session of this type can have an event photo. */
export function canHavePhoto(typeKey: string): boolean {
  const type = BY_KEY.get(typeKey);
  if (!type) return false;
  return (PHOTO_CATEGORIES as readonly string[]).includes(type.category) || (PHOTO_LIFESTYLE_TYPES as readonly string[]).includes(type.key);
}

/** Global plausibility limits shared by every activity type. */
export const ACTIVITY_LIMITS = {
  heartRate: { min: 30, max: 230 },
  rpe: { min: 1, max: 10 },
  /** A single set heavier than this is rejected. */
  maxSetWeightKg: 600,
  maxSetReps: 500,
  maxSetsPerSession: 120,
  maxHoldSec: 3600,
  /** Est. 1RM above this multiple of bodyweight is flagged for review. */
  flagRelativeLoad: 4,
  /** Water in one entry above this is rejected; daily total above `flagDailyWaterMl` is flagged. */
  maxWaterMlPerEntry: 3000,
  flagDailyWaterMl: 7000,
  maxKcalPerItem: 5000,
  /** Clock skew tolerated for "starts in the future". */
  futureToleranceSec: 10 * 60,
  /** Manual entries older than this are accepted for history but earn no XP. */
  xpBackdateDays: 7,
  /** Manual entries older than this are flagged for review. */
  flagBackdateDays: 60,
  /** Total training time in one day above this is flagged. */
  flagDailyTrainingSec: 8 * 3600,
  /** Two activities are duplicates when they overlap by at least this share of the shorter one. */
  duplicateOverlapShare: 0.7,
  duplicateStartToleranceSec: 5 * 60,
} as const;
