/**
 * Exercise catalogue for strength/bodyweight logging.
 *
 * `benchmark` links an exercise to the assessment type(s) its sets can
 * produce evidence for. Exercises without a benchmark still count for
 * volume, mastery and personal records, but never for attribute scores.
 */

export type ExerciseMode = 'load' | 'bodyweight' | 'hold';

export interface ExerciseDef {
  key: string;
  name: string;
  group: 'legs' | 'push' | 'pull' | 'core' | 'olympic' | 'full_body';
  mode: ExerciseMode;
  benchmark?: {
    /** Bodyweight-relative est. 1RM assessment. */
    e1rm?: string;
    /** Absolute est. 1RM assessment. */
    absolute?: string;
    /** Max-reps assessment (bodyweight exercises). */
    maxReps?: string;
    /** Hold-duration assessment. */
    hold?: string;
  };
}

export const EXERCISES: readonly ExerciseDef[] = [
  { key: 'back_squat', name: 'Back squat', group: 'legs', mode: 'load', benchmark: { e1rm: 'e1rm_squat', absolute: 'abs_squat' } },
  { key: 'front_squat', name: 'Front squat', group: 'legs', mode: 'load' },
  { key: 'bench_press', name: 'Bench press', group: 'push', mode: 'load', benchmark: { e1rm: 'e1rm_bench', absolute: 'abs_bench' } },
  { key: 'incline_bench_press', name: 'Incline bench press', group: 'push', mode: 'load' },
  { key: 'deadlift', name: 'Deadlift', group: 'pull', mode: 'load', benchmark: { e1rm: 'e1rm_deadlift', absolute: 'abs_deadlift' } },
  { key: 'romanian_deadlift', name: 'Romanian deadlift', group: 'pull', mode: 'load' },
  { key: 'overhead_press', name: 'Overhead press', group: 'push', mode: 'load', benchmark: { e1rm: 'e1rm_ohp' } },
  { key: 'barbell_row', name: 'Barbell row', group: 'pull', mode: 'load' },
  { key: 'clean_and_jerk', name: 'Clean & jerk', group: 'olympic', mode: 'load', benchmark: { e1rm: 'e1rm_clean_and_jerk' } },
  { key: 'snatch', name: 'Snatch', group: 'olympic', mode: 'load', benchmark: { e1rm: 'e1rm_snatch' } },
  { key: 'power_clean', name: 'Power clean', group: 'olympic', mode: 'load' },
  { key: 'hip_thrust', name: 'Hip thrust', group: 'legs', mode: 'load' },
  { key: 'leg_press', name: 'Leg press', group: 'legs', mode: 'load' },
  { key: 'lunge', name: 'Lunge', group: 'legs', mode: 'load' },
  { key: 'dumbbell_press', name: 'Dumbbell press', group: 'push', mode: 'load' },
  { key: 'lat_pulldown', name: 'Lat pulldown', group: 'pull', mode: 'load' },
  { key: 'biceps_curl', name: 'Biceps curl', group: 'pull', mode: 'load' },
  { key: 'triceps_extension', name: 'Triceps extension', group: 'push', mode: 'load' },
  { key: 'kettlebell_swing', name: 'Kettlebell swing', group: 'full_body', mode: 'load' },
  { key: 'pull_up', name: 'Pull-up', group: 'pull', mode: 'bodyweight', benchmark: { maxReps: 'max_pullups' } },
  { key: 'chin_up', name: 'Chin-up', group: 'pull', mode: 'bodyweight' },
  { key: 'push_up', name: 'Push-up', group: 'push', mode: 'bodyweight', benchmark: { maxReps: 'max_pushups' } },
  { key: 'dip', name: 'Dip', group: 'push', mode: 'bodyweight' },
  { key: 'air_squat', name: 'Air squat', group: 'legs', mode: 'bodyweight' },
  { key: 'burpee', name: 'Burpee', group: 'full_body', mode: 'bodyweight' },
  { key: 'sit_up', name: 'Sit-up', group: 'core', mode: 'bodyweight' },
  { key: 'hanging_leg_raise', name: 'Hanging leg raise', group: 'core', mode: 'bodyweight' },
  { key: 'plank', name: 'Plank', group: 'core', mode: 'hold', benchmark: { hold: 'plank_hold' } },
  { key: 'side_plank', name: 'Side plank', group: 'core', mode: 'hold' },
  { key: 'dead_hang', name: 'Dead hang', group: 'pull', mode: 'hold', benchmark: { hold: 'dead_hang' } },
  { key: 'hollow_hold', name: 'Hollow hold', group: 'core', mode: 'hold' },
  // ── A11: common gym and home exercises (report F09) ──
  { key: 'goblet_squat', name: 'Goblet squat', group: 'legs', mode: 'load' },
  { key: 'bulgarian_split_squat', name: 'Bulgarian split squat', group: 'legs', mode: 'load' },
  { key: 'step_up', name: 'Step-up', group: 'legs', mode: 'load' },
  { key: 'leg_extension', name: 'Leg extension', group: 'legs', mode: 'load' },
  { key: 'leg_curl', name: 'Leg curl', group: 'legs', mode: 'load' },
  { key: 'calf_raise', name: 'Calf raise', group: 'legs', mode: 'load' },
  { key: 'sumo_deadlift', name: 'Sumo deadlift', group: 'pull', mode: 'load' },
  { key: 'trap_bar_deadlift', name: 'Trap-bar deadlift', group: 'pull', mode: 'load' },
  { key: 'good_morning', name: 'Good morning', group: 'pull', mode: 'load' },
  { key: 'dumbbell_row', name: 'Dumbbell row', group: 'pull', mode: 'load' },
  { key: 'cable_row', name: 'Seated cable row', group: 'pull', mode: 'load' },
  { key: 'face_pull', name: 'Face pull', group: 'pull', mode: 'load' },
  { key: 'hammer_curl', name: 'Hammer curl', group: 'pull', mode: 'load' },
  { key: 'shrug', name: 'Shrug', group: 'pull', mode: 'load' },
  { key: 'close_grip_bench_press', name: 'Close-grip bench press', group: 'push', mode: 'load' },
  { key: 'push_press', name: 'Push press', group: 'push', mode: 'load' },
  { key: 'lateral_raise', name: 'Lateral raise', group: 'push', mode: 'load' },
  { key: 'chest_fly', name: 'Chest fly', group: 'push', mode: 'load' },
  { key: 'machine_chest_press', name: 'Machine chest press', group: 'push', mode: 'load' },
  { key: 'landmine_press', name: 'Landmine press', group: 'push', mode: 'load' },
  { key: 'hang_clean', name: 'Hang clean', group: 'olympic', mode: 'load' },
  { key: 'power_snatch', name: 'Power snatch', group: 'olympic', mode: 'load' },
  { key: 'thruster', name: 'Thruster', group: 'full_body', mode: 'load' },
  { key: 'farmers_carry', name: "Farmer's carry", group: 'full_body', mode: 'load' },
  { key: 'turkish_get_up', name: 'Turkish get-up', group: 'full_body', mode: 'load' },
  { key: 'sled_push', name: 'Sled push', group: 'full_body', mode: 'load' },
  { key: 'wall_ball', name: 'Wall ball', group: 'full_body', mode: 'load' },
  { key: 'inverted_row', name: 'Inverted row', group: 'pull', mode: 'bodyweight' },
  { key: 'muscle_up', name: 'Muscle-up', group: 'pull', mode: 'bodyweight' },
  { key: 'pike_push_up', name: 'Pike push-up', group: 'push', mode: 'bodyweight' },
  { key: 'handstand_push_up', name: 'Handstand push-up', group: 'push', mode: 'bodyweight' },
  { key: 'pistol_squat', name: 'Pistol squat', group: 'legs', mode: 'bodyweight' },
  { key: 'glute_bridge', name: 'Glute bridge', group: 'legs', mode: 'bodyweight' },
  { key: 'box_jump', name: 'Box jump', group: 'legs', mode: 'bodyweight' },
  { key: 'jump_squat', name: 'Jump squat', group: 'legs', mode: 'bodyweight' },
  { key: 'mountain_climber', name: 'Mountain climber', group: 'full_body', mode: 'bodyweight' },
  { key: 'crunch', name: 'Crunch', group: 'core', mode: 'bodyweight' },
  { key: 'russian_twist', name: 'Russian twist', group: 'core', mode: 'bodyweight' },
  { key: 'ab_wheel', name: 'Ab-wheel rollout', group: 'core', mode: 'bodyweight' },
  { key: 'back_extension', name: 'Back extension', group: 'core', mode: 'bodyweight' },
  { key: 'wall_sit', name: 'Wall sit', group: 'legs', mode: 'hold' },
  { key: 'l_sit', name: 'L-sit', group: 'core', mode: 'hold' },
  { key: 'handstand_hold', name: 'Handstand hold', group: 'push', mode: 'hold' },
];

export const EXERCISE_GROUPS = ['legs', 'push', 'pull', 'core', 'olympic', 'full_body'] as const satisfies readonly ExerciseDef['group'][];
export const EXERCISE_MODES = ['load', 'bodyweight', 'hold'] as const satisfies readonly ExerciseMode[];

/**
 * Custom exercises (A11, report F09) carry their movement group and mode in
 * the key — `custom:<group>:<mode>:<slug>` — so the engine can validate and
 * derive records from them without the database. They count for volume,
 * mastery and personal records, never as benchmark evidence.
 */
export const CUSTOM_PREFIX = 'custom:';

export function customExerciseKey(group: ExerciseDef['group'], mode: ExerciseMode, name: string): string {
  const slug = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'exercise';
  return `${CUSTOM_PREFIX}${group}:${mode}:${slug}`;
}

export function parseCustomExercise(key: string): ExerciseDef | undefined {
  if (!key.startsWith(CUSTOM_PREFIX)) return undefined;
  const [group, mode, slug] = key.slice(CUSTOM_PREFIX.length).split(':');
  if (!group || !mode || !slug || !(EXERCISE_GROUPS as readonly string[]).includes(group) || !(EXERCISE_MODES as readonly string[]).includes(mode)) return undefined;
  if (!/^[a-z0-9_]{1,40}$/.test(slug)) return undefined;
  const name = slug.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  return { key, name, group: group as ExerciseDef['group'], mode: mode as ExerciseMode };
}

const BY_KEY = new Map(EXERCISES.map((e) => [e.key, e]));

export function getExercise(key: string): ExerciseDef | undefined {
  return BY_KEY.get(key) ?? parseCustomExercise(key);
}

/** Epley estimate. Only trusted for 1–10 reps; beyond that the estimate drifts too far. */
export const E1RM_MAX_REPS = 10;

export function estimateOneRepMax(weightKg: number, reps: number): number | null {
  if (weightKg <= 0 || reps < 1 || reps > E1RM_MAX_REPS) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
