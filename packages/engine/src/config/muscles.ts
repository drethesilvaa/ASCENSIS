/**
 * Muscles for the body map. Each catalogue exercise names the muscles it
 * mainly works (a full set each) and the ones that help (half a set each).
 * Custom exercises carry the muscles their owner picked; without a pick they
 * fall back to their movement group.
 */
import { EXERCISES, getExercise, type ExerciseDef } from './exercises.js';

export const MUSCLES = [
  'chest',
  'shoulders',
  'triceps',
  'biceps',
  'forearms',
  'upper_back',
  'lower_back',
  'abs',
  'glutes',
  'quads',
  'hamstrings',
  'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const MUSCLE_NAMES: Record<Muscle, string> = {
  chest: 'Chest',
  shoulders: 'Shoulders',
  triceps: 'Triceps',
  biceps: 'Biceps',
  forearms: 'Forearms',
  upper_back: 'Upper back',
  lower_back: 'Lower back',
  abs: 'Abs',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
};

/** A custom exercise may name this many main muscles (a full set each). */
export const MAX_CUSTOM_MUSCLES = 4;
/** ...and this many helping muscles (half a set each), like the catalogue. */
export const MAX_CUSTOM_SECONDARY_MUSCLES = 8;

export interface ExerciseMuscles {
  primary: readonly Muscle[];
  secondary: readonly Muscle[];
}

const m = (primary: Muscle[], secondary: Muscle[] = []): ExerciseMuscles => ({ primary, secondary });

/** What each catalogue exercise works. Every key in EXERCISES has an entry (checked by a test). */
export const EXERCISE_MUSCLES: Record<string, ExerciseMuscles> = {
  back_squat: m(['quads', 'glutes'], ['hamstrings', 'lower_back']),
  front_squat: m(['quads', 'glutes'], ['abs', 'upper_back']),
  bench_press: m(['chest'], ['shoulders', 'triceps']),
  incline_bench_press: m(['chest', 'shoulders'], ['triceps']),
  deadlift: m(['hamstrings', 'glutes', 'lower_back'], ['upper_back', 'forearms', 'quads']),
  romanian_deadlift: m(['hamstrings', 'glutes'], ['lower_back']),
  overhead_press: m(['shoulders'], ['triceps', 'abs']),
  barbell_row: m(['upper_back'], ['biceps', 'lower_back', 'shoulders']),
  clean_and_jerk: m(['quads', 'glutes', 'shoulders'], ['hamstrings', 'upper_back', 'triceps']),
  snatch: m(['glutes', 'hamstrings', 'shoulders', 'upper_back'], ['quads', 'lower_back']),
  power_clean: m(['glutes', 'hamstrings', 'upper_back'], ['quads', 'shoulders', 'forearms']),
  hip_thrust: m(['glutes'], ['hamstrings']),
  leg_press: m(['quads'], ['glutes']),
  lunge: m(['quads', 'glutes'], ['hamstrings']),
  dumbbell_press: m(['chest'], ['shoulders', 'triceps']),
  lat_pulldown: m(['upper_back'], ['biceps']),
  biceps_curl: m(['biceps'], ['forearms']),
  triceps_extension: m(['triceps']),
  kettlebell_swing: m(['glutes', 'hamstrings'], ['lower_back', 'shoulders', 'abs']),
  pull_up: m(['upper_back'], ['biceps', 'forearms']),
  chin_up: m(['upper_back', 'biceps'], ['forearms']),
  push_up: m(['chest'], ['triceps', 'shoulders', 'abs']),
  dip: m(['chest', 'triceps'], ['shoulders']),
  air_squat: m(['quads', 'glutes']),
  burpee: m(['quads', 'chest'], ['shoulders', 'abs', 'glutes']),
  sit_up: m(['abs']),
  hanging_leg_raise: m(['abs'], ['forearms']),
  plank: m(['abs'], ['shoulders']),
  side_plank: m(['abs']),
  dead_hang: m(['forearms'], ['upper_back']),
  hollow_hold: m(['abs']),
  goblet_squat: m(['quads', 'glutes'], ['abs']),
  bulgarian_split_squat: m(['quads', 'glutes'], ['hamstrings']),
  step_up: m(['quads', 'glutes']),
  leg_extension: m(['quads']),
  leg_curl: m(['hamstrings']),
  calf_raise: m(['calves']),
  sumo_deadlift: m(['glutes', 'quads', 'hamstrings'], ['lower_back', 'upper_back']),
  trap_bar_deadlift: m(['quads', 'glutes', 'hamstrings'], ['lower_back', 'upper_back', 'forearms']),
  good_morning: m(['hamstrings', 'lower_back'], ['glutes']),
  dumbbell_row: m(['upper_back'], ['biceps']),
  cable_row: m(['upper_back'], ['biceps']),
  face_pull: m(['shoulders', 'upper_back']),
  hammer_curl: m(['biceps', 'forearms']),
  shrug: m(['upper_back'], ['forearms']),
  close_grip_bench_press: m(['triceps', 'chest'], ['shoulders']),
  push_press: m(['shoulders'], ['triceps', 'quads']),
  lateral_raise: m(['shoulders']),
  chest_fly: m(['chest']),
  machine_chest_press: m(['chest'], ['triceps', 'shoulders']),
  landmine_press: m(['shoulders', 'chest'], ['triceps']),
  hang_clean: m(['upper_back', 'glutes', 'hamstrings'], ['forearms', 'quads']),
  power_snatch: m(['shoulders', 'upper_back', 'glutes'], ['hamstrings', 'quads']),
  thruster: m(['quads', 'shoulders'], ['glutes', 'triceps']),
  farmers_carry: m(['forearms', 'upper_back'], ['abs']),
  turkish_get_up: m(['shoulders', 'abs'], ['glutes']),
  sled_push: m(['quads', 'glutes'], ['calves']),
  wall_ball: m(['quads', 'shoulders'], ['glutes']),
  inverted_row: m(['upper_back'], ['biceps']),
  muscle_up: m(['upper_back', 'triceps'], ['biceps', 'chest']),
  pike_push_up: m(['shoulders'], ['triceps']),
  handstand_push_up: m(['shoulders', 'triceps']),
  pistol_squat: m(['quads', 'glutes']),
  glute_bridge: m(['glutes'], ['hamstrings']),
  box_jump: m(['quads', 'calves'], ['glutes']),
  jump_squat: m(['quads', 'glutes'], ['calves']),
  mountain_climber: m(['abs'], ['shoulders', 'quads']),
  crunch: m(['abs']),
  russian_twist: m(['abs']),
  ab_wheel: m(['abs'], ['shoulders', 'upper_back']),
  back_extension: m(['lower_back'], ['glutes', 'hamstrings']),
  wall_sit: m(['quads']),
  l_sit: m(['abs'], ['triceps']),
  handstand_hold: m(['shoulders'], ['triceps']),
  overhead_squat: m(['quads', 'glutes', 'shoulders'], ['abs', 'upper_back']),
  clean: m(['quads', 'glutes', 'upper_back'], ['hamstrings', 'forearms']),
  hang_power_clean: m(['glutes', 'hamstrings', 'upper_back'], ['quads', 'forearms']),
  hang_snatch: m(['glutes', 'shoulders', 'upper_back'], ['hamstrings', 'quads']),
  hang_power_snatch: m(['glutes', 'shoulders', 'upper_back'], ['hamstrings']),
  push_jerk: m(['shoulders', 'quads'], ['triceps', 'glutes']),
  split_jerk: m(['shoulders', 'quads'], ['triceps', 'glutes']),
  sumo_deadlift_high_pull: m(['glutes', 'upper_back'], ['quads', 'shoulders']),
  cluster: m(['quads', 'shoulders', 'glutes'], ['upper_back', 'triceps']),
  front_rack_lunge: m(['quads', 'glutes'], ['abs', 'upper_back']),
  overhead_lunge: m(['quads', 'glutes'], ['shoulders', 'abs']),
  dumbbell_snatch: m(['glutes', 'shoulders'], ['hamstrings', 'upper_back']),
  dumbbell_clean_and_jerk: m(['glutes', 'shoulders'], ['quads', 'triceps']),
  dumbbell_thruster: m(['quads', 'shoulders'], ['glutes', 'triceps']),
  devil_press: m(['shoulders', 'glutes', 'chest'], ['triceps', 'hamstrings']),
  man_maker: m(['shoulders', 'chest', 'quads'], ['upper_back', 'triceps']),
  kettlebell_clean: m(['glutes', 'hamstrings'], ['upper_back', 'forearms']),
  kettlebell_snatch: m(['glutes', 'shoulders'], ['hamstrings', 'forearms']),
  toes_to_bar: m(['abs'], ['forearms', 'upper_back']),
  knees_to_elbows: m(['abs'], ['forearms']),
  chest_to_bar_pull_up: m(['upper_back'], ['biceps', 'forearms']),
  bar_muscle_up: m(['upper_back', 'triceps'], ['biceps', 'chest']),
  ring_muscle_up: m(['upper_back', 'triceps'], ['biceps', 'chest']),
  ring_dip: m(['chest', 'triceps'], ['shoulders']),
  wall_walk: m(['shoulders'], ['abs', 'triceps']),
  rope_climb: m(['upper_back', 'biceps', 'forearms'], ['abs']),
  ghd_sit_up: m(['abs'], ['quads']),
  double_under: m(['calves'], ['forearms', 'shoulders']),
  single_under: m(['calves'], ['forearms']),
  box_step_over: m(['quads', 'glutes'], ['calves']),
  box_jump_over: m(['quads', 'calves'], ['glutes']),
  burpee_over_bar: m(['quads', 'chest'], ['shoulders', 'abs']),
  burpee_box_jump_over: m(['quads', 'chest'], ['calves', 'shoulders']),
  broad_jump: m(['quads', 'glutes'], ['calves']),
  sled_pull: m(['upper_back', 'hamstrings'], ['glutes', 'forearms']),
  sandbag_clean: m(['glutes', 'upper_back'], ['hamstrings', 'biceps']),
  ball_over_shoulder: m(['glutes', 'lower_back'], ['upper_back', 'biceps']),
  yoke_carry: m(['quads', 'upper_back'], ['abs', 'glutes']),
  row: m(['upper_back', 'quads'], ['glutes', 'hamstrings', 'biceps']),
  ski_erg: m(['upper_back', 'triceps'], ['abs']),
  assault_bike: m(['quads'], ['glutes', 'shoulders']),
  run: m(['quads', 'calves'], ['hamstrings', 'glutes']),
  shuttle_run: m(['quads', 'calves'], ['glutes']),
  swim: m(['upper_back', 'shoulders'], ['abs', 'triceps']),
  handstand_walk: m(['shoulders'], ['triceps', 'abs']),
  bear_crawl: m(['shoulders', 'abs'], ['quads']),
};

/** What a movement group works, for custom exercises whose owner picked no muscles. */
export const GROUP_MUSCLES: Record<ExerciseDef['group'], ExerciseMuscles> = {
  legs: m(['quads', 'glutes'], ['hamstrings']),
  push: m(['chest', 'shoulders', 'triceps']),
  pull: m(['upper_back', 'biceps']),
  core: m(['abs']),
  olympic: m(['quads', 'glutes', 'shoulders', 'upper_back']),
  full_body: m(['quads', 'glutes', 'shoulders', 'abs']),
};

export const isMuscle = (value: string): value is Muscle => (MUSCLES as readonly string[]).includes(value);

/** What the owner picked for a custom exercise. A bare list is main muscles only (how it was saved before helpers existed). */
export type PickedMuscles = readonly string[] | { primary?: readonly string[] | null; secondary?: readonly string[] | null };

/**
 * The muscles an exercise works. `picked` is what the owner chose for a
 * custom exercise; unknown names are ignored, and a muscle named as both main
 * and helper counts as main.
 */
export function musclesFor(exerciseKey: string, picked?: PickedMuscles | null): ExerciseMuscles | undefined {
  const own = EXERCISE_MUSCLES[exerciseKey];
  if (own) return own;
  const lists = Array.isArray(picked) ? { primary: picked as readonly string[], secondary: [] as readonly string[] } : (picked as { primary?: readonly string[] | null; secondary?: readonly string[] | null } | null | undefined) ?? {};
  const primary = [...new Set((lists.primary ?? []).filter(isMuscle))];
  if (primary.length > 0) {
    const secondary = [...new Set((lists.secondary ?? []).filter(isMuscle))].filter((k) => !primary.includes(k));
    return { primary, secondary };
  }
  const group = getExercise(exerciseKey)?.group;
  if (!group) return undefined;
  // Helpers with no main muscle picked: the group's main muscles, plus the helpers the owner chose.
  const helpers = [...new Set((lists.secondary ?? []).filter(isMuscle))].filter((k) => !GROUP_MUSCLES[group].primary.includes(k));
  return helpers.length > 0 ? { primary: GROUP_MUSCLES[group].primary, secondary: helpers } : GROUP_MUSCLES[group];
}

/**
 * Working sets per muscle: a full set for each muscle an exercise mainly
 * works, half a set for each one that helps. Warm-ups don't count.
 * `custom` maps a custom exercise key to the muscles its owner picked.
 */
export function muscleSets(sets: readonly { exerciseKey: string; isWarmup: boolean; style?: string | null }[], custom: ReadonlyMap<string, PickedMuscles> = new Map()): Record<Muscle, number> {
  const out = Object.fromEntries(MUSCLES.map((k) => [k, 0])) as Record<Muscle, number>;
  for (const s of sets) {
    if (s.isWarmup || s.style === 'missed' || getExercise(s.exerciseKey)?.mode === 'cardio') continue;
    const worked = musclesFor(s.exerciseKey, custom.get(s.exerciseKey));
    if (!worked) continue;
    for (const k of worked.primary) out[k] += 1;
    for (const k of worked.secondary) out[k] += 0.5;
  }
  for (const k of MUSCLES) out[k] = Math.round(out[k] * 10) / 10;
  return out;
}

/** Catalogue keys without a muscle entry. Empty when the table is complete. */
export const untaggedExercises = (): string[] => EXERCISES.map((e) => e.key).filter((k) => !EXERCISE_MUSCLES[k]);
