/**
 * Which test to suggest, and what taking it involves.
 *
 * The catalogue (config/assessments.ts) says how a result is scored. This file
 * says how to get an athlete to take one: the single test an "Unlock" button
 * opens for each core attribute, the no-equipment baseline battery, and what
 * each test needs (equipment, minutes) so the app can label it honestly.
 *
 * Nothing here changes a score.
 */

/** What a test needs. `from_training`: measured from logged sessions, nothing to do. */
export type TestEquipment =
  | 'none'
  | 'tape'
  | 'bar'
  | 'rope'
  | 'ball'
  | 'space'
  | 'route'
  | 'track'
  | 'court'
  | 'pool'
  | 'gym'
  | 'device'
  | 'partner'
  | 'from_training';

export interface TestLogistics {
  equipment: TestEquipment;
  /** Typical minutes to do it, warm-up excluded. 0 for results measured from training. */
  minutes: number;
}

/** Equipment that a phone and a tape measure cover: what "No equipment" filters on. */
export const NO_EQUIPMENT: ReadonlySet<TestEquipment> = new Set(['none', 'tape']);

const L = (equipment: TestEquipment, minutes: number): TestLogistics => ({ equipment, minutes });

/** One entry per assessment type (checked by a test). */
export const TEST_LOGISTICS: Readonly<Record<string, TestLogistics>> = {
  e1rm_squat: L('gym', 15),
  e1rm_bench: L('gym', 15),
  e1rm_deadlift: L('gym', 15),
  e1rm_ohp: L('gym', 15),
  e1rm_clean_and_jerk: L('gym', 15),
  e1rm_snatch: L('gym', 15),
  abs_squat: L('gym', 15),
  abs_bench: L('gym', 15),
  abs_deadlift: L('gym', 15),
  max_pullups: L('bar', 2),
  max_pushups: L('none', 2),
  plank_hold: L('none', 3),
  dead_hang: L('bar', 2),
  run_5k: L('route', 30),
  run_10k: L('route', 60),
  run_half_marathon: L('route', 120),
  run_marathon: L('route', 240),
  cooper_12min: L('track', 15),
  longest_run: L('from_training', 0),
  run_400m: L('track', 5),
  run_1k: L('route', 8),
  sprint_20m: L('space', 5),
  sprint_100m: L('track', 5),
  rsa_6x30m: L('space', 8),
  t_test: L('space', 5),
  shuttle_5_10_5: L('space', 5),
  lane_agility: L('court', 5),
  sit_and_reach: L('tape', 2),
  deep_squat_hold: L('none', 2),
  shoulder_reach: L('tape', 2),
  vertical_jump: L('tape', 3),
  broad_jump: L('tape', 3),
  single_leg_balance: L('none', 3),
  jump_rope_1min: L('rope', 2),
  resting_hr: L('none', 1),
  hrv_rmssd: L('device', 1),
  hr_recovery_1min: L('device', 6),
  yoyo_ir1: L('space', 15),
  sparring_rounds: L('partner', 30),
  even_pace_cv: L('from_training', 0),
  run_efficiency: L('from_training', 0),
  lifting_technique: L('none', 1),
  ftp_wkg: L('device', 30),
  peak_power_wkg: L('device', 10),
  longest_ride: L('from_training', 0),
  swim_100m: L('pool', 5),
  swim_400m: L('pool', 10),
  longest_swim: L('from_training', 0),
  swim_technique: L('none', 1),
  free_throws_50: L('court', 15),
  basketball_game_iq: L('none', 1),
  football_ball_mastery: L('none', 1),
  football_game_iq: L('none', 1),
  racket_stroke_technique: L('none', 1),
  racket_match_play: L('none', 1),
  bjj_belt: L('none', 1),
  bjj_grappling: L('none', 1),
  bjj_takedowns: L('none', 1),
  bjj_positional_control: L('none', 1),
  bjj_submissions: L('none', 1),
  bjj_fight_iq: L('none', 1),
  striking_technique: L('none', 1),
  striking_ring_iq: L('none', 1),
  judo_belt: L('none', 1),
  judo_throws: L('none', 1),
  judo_grips: L('none', 1),
  judo_newaza: L('none', 1),
  judo_fight_iq: L('none', 1),
  wrestling_takedowns: L('none', 1),
  wrestling_mat_control: L('none', 1),
  wrestling_hand_fighting: L('none', 1),
  karate_belt: L('none', 1),
  karate_kumite: L('none', 1),
  karate_kata: L('none', 1),
  push_6min: L('space', 8),
  arm_crank_6min: L('device', 8),
  wheelchair_sprint_20m: L('space', 8),
  seated_med_ball_throw: L('ball', 3),
  back_scratch: L('none', 2),
  seated_balance_reach: L('tape', 2),
  row_2k: L('gym', 10),
  burpees_5min: L('none', 6),
  chair_stand_30s: L('none', 2),
  walk_6min: L('route', 8),
  ankle_dorsiflexion: L('tape', 2),
  grip_strength: L('device', 3),
  cycling_power_20s: L('device', 5),
  cycling_power_90s: L('device', 5),
  cycling_power_5min: L('device', 8),
  cycling_power_12min: L('device', 15),
  swim_200m: L('pool', 7),
  swim_stroke_count_50: L('pool', 8),
  sjft_throws: L('partner', 8),
  wst_shuttles: L('partner', 8),
  jjapt_reps: L('partner', 12),
  kast_time: L('ball', 5),
  fskt_kicks: L('ball', 5),
  karate_ksat: L('partner', 10),
  crossfit_cindy_rounds: L('none', 25),
  crossfit_helen_time: L('space', 15),
  crossfit_olympic_technique: L('none', 2),
};

export function testLogistics(typeKey: string): TestLogistics | undefined {
  return TEST_LOGISTICS[typeKey];
}

/**
 * The test an "Unlock" button opens for each core attribute: standardized,
 * quick, and needing as little as possible. Speed and Agility have no
 * equipment-free test; they get the shortest one that needs only open space.
 */
export const STARTER_TEST: Readonly<Record<string, string>> = {
  strength: 'max_pushups',
  endurance: 'max_pushups',
  speed: 'sprint_20m',
  agility: 'shuttle_5_10_5',
  mobility: 'deep_squat_hold',
  explosiveness: 'broad_jump',
  coordination: 'single_leg_balance',
  recovery: 'resting_hr',
};

/** Seated equivalents for adaptive athletes, where one exists. Missing keys fall back to STARTER_TEST. */
export const STARTER_TEST_ADAPTIVE: Readonly<Record<string, string>> = {
  strength: 'dead_hang',
  endurance: 'push_6min',
  speed: 'wheelchair_sprint_20m',
  mobility: 'back_scratch',
  explosiveness: 'seated_med_ball_throw',
  coordination: 'seated_balance_reach',
};

/**
 * The 10-minute baseline: six core attributes from a phone and a tape measure.
 * Order matters: lowest effort first, the hardest set (push-ups) after the holds,
 * resting heart rate last because it may come from a wearable or tomorrow morning.
 */
export const BASELINE_BATTERY: readonly string[] = ['single_leg_balance', 'deep_squat_hold', 'broad_jump', 'plank_hold', 'max_pushups', 'resting_hr'];

/** Seated baseline for adaptive athletes. */
export const BASELINE_BATTERY_ADAPTIVE: readonly string[] = ['seated_balance_reach', 'back_scratch', 'seated_med_ball_throw', 'dead_hang', 'push_6min', 'resting_hr'];

/**
 * Tests done inside a fixed window ("as many as you can in 5 minutes"): the
 * timer counts this many seconds down, then the result is the count or distance.
 */
export const TEST_WINDOW_SEC: Readonly<Record<string, number>> = {
  burpees_5min: 300,
  push_6min: 360,
  arm_crank_6min: 360,
};

/** The fixed window for a test, or null when it has none. */
export function testWindowSeconds(typeKey: string): number | null {
  return TEST_WINDOW_SEC[typeKey] ?? null;
}
