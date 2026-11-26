import { getExercise } from '@ascensis/engine';
import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ACTIVITY_LIMITS } from '@ascensis/engine';

/**
 * What a coach can send. Each kind is logged as one activity type:
 * strength → strength_training, run → running, ride → cycling, swim → swimming,
 * hybrid → wod, bjj → bjj (a class with a focus).
 */
export const WORKOUT_KINDS = ['strength', 'run', 'ride', 'swim', 'hybrid', 'bjj'] as const;
export type WorkoutKind = (typeof WORKOUT_KINDS)[number];
export const TYPE_FOR_KIND: Record<WorkoutKind, string> = { strength: 'strength_training', run: 'running', ride: 'cycling', swim: 'swimming', hybrid: 'wod', bjj: 'bjj' };

const int = (min: number, max: number) => z.number().int().min(min).max(max);

// ── Strength: the same shape as a workout template, so the athlete can save it as one. ──
const strengthSet = z.object({
  reps: int(0, ACTIVITY_LIMITS.maxSetReps),
  weightKg: z.number().min(0).max(ACTIVITY_LIMITS.maxSetWeightKg).optional(),
  holdSec: int(0, ACTIVITY_LIMITS.maxHoldSec).optional(),
});
export const strengthPayload = z.object({
  exercises: z.array(z.object({ exerciseKey: z.string().min(1).max(80), sets: z.array(strengthSet).min(1).max(20) })).min(1).max(20),
});

// ── Run, ride, swim: steps, with repeats one level deep ("6 × 800 m at 4:00/km, 400 m easy"). ──
export const RUN_EFFORTS = ['easy', 'steady', 'tempo', 'threshold', 'interval', 'sprint'] as const;
const runStep = z
  .object({
    kind: z.enum(['warmup', 'run', 'recovery', 'cooldown']),
    distanceM: int(50, 100_000).optional(),
    durationSec: int(10, 36_000).optional(),
    /** Run: target pace, seconds per km (2:00 to 20:00). */
    paceSecPerKm: int(120, 1200).optional(),
    /** Swim: target pace, seconds per 100 m (0:50 to 10:00). */
    paceSecPer100m: int(50, 600).optional(),
    /** Ride: target power, watts. */
    powerW: int(30, 2000).optional(),
    effort: z.enum(RUN_EFFORTS).optional(),
  })
  .refine((s) => s.distanceM != null || s.durationSec != null, { message: 'Each run step needs a distance or a time.' });
const runRepeat = z.object({ kind: z.literal('repeat'), times: int(2, 50), steps: z.array(runStep).min(1).max(6) });
export const runPayload = z.object({ steps: z.array(z.union([runRepeat, runStep])).min(1).max(20) });

// ── BJJ: a class with a focus, techniques, drilling and rounds. ──
export const bjjPayload = z.object({
  focus: z.string().trim().min(1).max(120),
  techniques: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  gi: z.enum(['gi', 'nogi', 'any']).optional(),
  drillMin: int(0, 180).optional(),
  rounds: int(1, 30).optional(),
  roundSec: int(60, 1200).optional(),
});

// ── Hybrid: run segments and stations, in a format (for time, AMRAP, EMOM, rounds). ──
export const HYBRID_FORMATS = ['for_time', 'amrap', 'emom', 'rounds'] as const;
const hybridBlock = z
  .object({
    kind: z.enum(['run', 'station']),
    /** Free name for a station ("Wall balls", "Sled push"); or an exercise from the catalogue. */
    name: z.string().trim().min(1).max(60).optional(),
    exerciseKey: z.string().min(1).max(80).optional(),
    reps: int(1, 1000).optional(),
    weightKg: z.number().min(0).max(ACTIVITY_LIMITS.maxSetWeightKg).optional(),
    distanceM: int(10, 50_000).optional(),
    durationSec: int(5, 7200).optional(),
    calories: int(1, 1000).optional(),
  })
  .refine((b) => b.kind === 'run' ? b.distanceM != null || b.durationSec != null : !!(b.name || b.exerciseKey), { message: 'A run needs a distance or a time; a station needs a name.' })
  .refine((b) => b.kind === 'run' || b.reps != null || b.distanceM != null || b.durationSec != null || b.calories != null, { message: 'A station needs reps, a distance, a time or calories.' });
export const hybridPayload = z
  .object({
    format: z.enum(HYBRID_FORMATS),
    rounds: int(1, 100).optional(),
    timeCapSec: int(60, 4 * 3600).optional(),
    blocks: z.array(hybridBlock).min(1).max(30),
  })
  .refine((p) => !['amrap', 'emom'].includes(p.format) || p.timeCapSec != null, { message: 'AMRAP and EMOM need a time.', path: ['timeCapSec'] })
  .refine((p) => p.format !== 'rounds' || p.rounds != null, { message: 'Say how many rounds.', path: ['rounds'] });

const common = {
  name: z.string().trim().min(1).max(60),
  note: z.string().trim().max(500).nullish(),
  /** YYYY-MM-DD, the athlete's day. */
  dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  restSec: int(15, 600).nullish(),
};

export const workoutSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('strength'), payload: strengthPayload, ...common }).strict(),
  z.object({ kind: z.literal('run'), payload: runPayload, ...common }).strict(),
  z.object({ kind: z.literal('ride'), payload: runPayload, ...common }).strict(),
  z.object({ kind: z.literal('swim'), payload: runPayload, ...common }).strict(),
  z.object({ kind: z.literal('hybrid'), payload: hybridPayload, ...common }).strict(),
  z.object({ kind: z.literal('bjj'), payload: bjjPayload, ...common }).strict(),
]);
export type WorkoutInput = z.infer<typeof workoutSchema>;

/** To athletes the coach coaches, or to every member of an organisation they organise. */
const recipients = { athleteIds: z.array(z.uuid()).max(30).default([]), organisationId: z.uuid().nullish() };
const hasRecipients = (b: { athleteIds: string[]; organisationId?: string | null }) => b.athleteIds.length > 0 || !!b.organisationId;
export const sendSchema = z.object({ workout: workoutSchema, ...recipients }).strict().refine(hasRecipients, { message: 'Choose who gets it.', path: ['athleteIds'] });

// ── Plans: workouts placed on week and day, from a Monday. ──
const monday = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 1, { message: 'A plan starts on a Monday.' });
export const planSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    note: z.string().trim().max(500).nullish(),
    weeks: int(1, 16),
    items: z.array(z.object({ week: int(1, 16), day: int(0, 6), workout: workoutSchema })).min(1).max(112),
  })
  .strict()
  .refine((p) => p.items.every((i) => i.week <= p.weeks), { message: 'A workout falls after the last week.', path: ['items'] });
export type PlanInput = z.infer<typeof planSchema>;
export const sendPlanSchema = z.object({ plan: planSchema, startsOn: monday, ...recipients }).strict().refine(hasRecipients, { message: 'Choose who gets it.', path: ['athleteIds'] });

// ── Library ──
export const libraryItemSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('workout'), name: z.string().trim().min(1).max(60), data: workoutSchema }).strict(),
  z.object({ kind: z.literal('plan'), name: z.string().trim().min(1).max(60), data: planSchema }).strict(),
]);
export const statsQuery = z.object({ weeks: z.coerce.number().int().min(1).max(12).default(4) });
export const listQuery = z.object({ athleteId: z.uuid().optional() });

/** Catalogue checks zod cannot do. */
export function checkWorkout(w: WorkoutInput): void {
  if (w.kind === 'strength') {
    for (const e of w.payload.exercises) if (!getExercise(e.exerciseKey)) throw new BadRequestException(`Unknown exercise "${e.exerciseKey}".`);
  }
  if (w.kind === 'run' || w.kind === 'ride' || w.kind === 'swim') {
    // Each sport its own target: pace per km for runs, per 100 m for swims, power for rides.
    const steps = w.payload.steps.flatMap((s) => ('times' in s ? s.steps : [s]));
    const wrong = w.kind === 'run' ? steps.some((s) => s.paceSecPer100m != null || s.powerW != null) : w.kind === 'swim' ? steps.some((s) => s.paceSecPerKm != null || s.powerW != null) : steps.some((s) => s.paceSecPerKm != null || s.paceSecPer100m != null);
    if (wrong) throw new BadRequestException('That target does not fit this sport.');
  }
  if (w.kind === 'hybrid') {
    for (const b of w.payload.blocks) if (b.exerciseKey && !getExercise(b.exerciseKey)) throw new BadRequestException(`Unknown exercise "${b.exerciseKey}".`);
  }
}
