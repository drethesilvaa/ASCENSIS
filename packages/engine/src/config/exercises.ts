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
];

const BY_KEY = new Map(EXERCISES.map((e) => [e.key, e]));

export function getExercise(key: string): ExerciseDef | undefined {
  return BY_KEY.get(key);
}

/** Epley estimate. Only trusted for 1–10 reps; beyond that the estimate drifts too far. */
export const E1RM_MAX_REPS = 10;

export function estimateOneRepMax(weightKg: number, reps: number): number | null {
  if (weightKg <= 0 || reps < 1 || reps > E1RM_MAX_REPS) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
