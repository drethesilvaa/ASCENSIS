import { z } from 'zod';
import { BJJ_LIMITS, HEATMAP_MAX_CELLS, MATCH_LIMITS, ROUTE_MAX_LENGTH, SET_LIMITS, SET_STYLES, TEMPO_PATTERN, WOD_DIVISIONS, WOD_FORMATS, WOD_LIMITS } from '@ascensis/engine';
import { effortToRpe } from './effort.js';

// Shape and generous outer bounds only. Plausibility (impossible pace,
// excessive load, future dates…) is the engine's job, so the same rules
// apply to manual entries and imports alike.

const num = (min: number, max: number) => z.number().min(min).max(max);

export const setSchema = z.object({
  exerciseKey: z.string().min(1).max(60),
  reps: z.number().int().min(0).max(2000),
  weightKg: num(0, 2000).default(0),
  holdSec: z.number().int().min(0).max(36_000).nullish(),
  rpe: num(0, 20).nullish(),
  /** Effort on the app's 0–100 scale. Converted to `rpe` (1–10) here and not stored itself; it wins over `rpe` when both are sent. */
  effort: num(0, 100).nullish(),
  restSec: z.number().int().min(0).max(7200).nullish(),
  distanceM: z.number().int().min(0).max(SET_LIMITS.distanceMMax).nullish(),
  calories: z.number().int().min(0).max(SET_LIMITS.caloriesMax).nullish(),
  style: z.enum(SET_STYLES).nullish(),
  tempo: z.string().trim().toUpperCase().regex(TEMPO_PATTERN).nullish(),
  percent1rm: z.number().int().min(1).max(SET_LIMITS.percent1rmMax).nullish(),
  heightCm: z.number().int().min(1).max(SET_LIMITS.heightCmMax).nullish(),
  complex: z.string().trim().max(SET_LIMITS.complexMax).nullish(),
  isWarmup: z.boolean().default(false),
}).transform(({ effort, ...set }) => (effort == null ? set : { ...set, rpe: effortToRpe(effort) }));

const foodSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kcal: num(0, 20_000).nullish(),
  proteinG: num(0, 2000).nullish(),
  carbsG: num(0, 4000).nullish(),
  fatG: num(0, 2000).nullish(),
});

const bjjText = z.string().trim().min(1).max(BJJ_LIMITS.textMax);
const bjjRollSchema = z.object({
  partnerUserId: z.uuid().nullish(),
  partnerName: z.string().trim().max(60).nullish(),
  partnerBelt: z.string().max(20).nullish(),
  subs: z.array(bjjText).max(BJJ_LIMITS.maxSubsPerRoll).optional(),
  taps: z.array(bjjText).max(BJJ_LIMITS.maxSubsPerRoll).optional(),
  points: z.boolean().optional(),
});
const bjjMatchSchema = z.object({
  result: z.enum(['win', 'loss']),
  method: z.enum(['submission', 'points', 'advantage', 'decision', 'dq']),
  technique: bjjText.nullish(),
});
/** Brazilian Jiu-Jitsu details (engine bjj/bjj.ts). The belt snapshot is the server's to write. */
export const bjjSchema = z.object({
  gi: z.enum(['gi', 'nogi']).nullish(),
  kind: z.enum(['class', 'open_mat', 'drilling', 'competition']).nullish(),
  technique: z.string().trim().max(BJJ_LIMITS.textMax).nullish(),
  rolls: z.array(bjjRollSchema).max(BJJ_LIMITS.maxRolls).optional(),
  competition: z.object({
    event: z.string().trim().max(BJJ_LIMITS.textMax).nullish(),
    division: z.string().trim().max(BJJ_LIMITS.textMax).nullish(),
    medal: z.enum(['gold', 'silver', 'bronze']).nullish(),
    matches: z.array(bjjMatchSchema).max(BJJ_LIMITS.maxMatches).optional(),
  }).nullish(),
});

/** How a match went (engine activities/match.ts cleans it and checks it against the sport). */
export const matchSchema = z.object({
  result: z.enum(['win', 'draw', 'loss']).nullish(),
  scoreFor: z.number().int().min(0).max(MATCH_LIMITS.scoreMax).nullish(),
  scoreAgainst: z.number().int().min(0).max(MATCH_LIMITS.scoreMax).nullish(),
  opponent: z.string().trim().max(MATCH_LIMITS.opponentMax).nullish(),
  /** Set by set, [ours, theirs]. */
  sets: z.array(z.tuple([z.number().int().min(0).max(MATCH_LIMITS.setScoreMax), z.number().int().min(0).max(MATCH_LIMITS.setScoreMax)])).max(MATCH_LIMITS.setsMax).nullish(),
});

const wodBlockSchema = z.object({
  kind: z.enum(['run', 'station']),
  name: z.string().trim().max(60).optional(),
  exerciseKey: z.string().max(80).optional(),
  reps: z.number().int().min(1).max(1000).optional(),
  weightKg: z.number().min(0).max(2000).optional(),
  distanceM: z.number().int().min(1).max(50_000).optional(),
  durationSec: z.number().int().min(1).max(7200).optional(),
  calories: z.number().int().min(1).max(1000).optional(),
});

const wodSchema = z.object({
  format: z.enum(WOD_FORMATS),
  division: z.enum(WOD_DIVISIONS).nullish(),
  capped: z.boolean().nullish(),
  extraReps: z.number().int().min(0).max(WOD_LIMITS.extraRepsMax).nullish(),
  totalReps: z.number().int().min(0).max(WOD_LIMITS.totalRepsMax).nullish(),
  loadKg: z.number().min(0).max(WOD_LIMITS.loadKgMax).nullish(),
  scalingNote: z.string().trim().max(WOD_LIMITS.noteMax).nullish(),
  timeSec: z.number().int().min(1).max(WOD_LIMITS.timeSecMax).nullish(),
  blocks: z.array(wodBlockSchema).max(WOD_LIMITS.blocksMax).nullish(),
});

const metricsObject = z
  .object({
    steps: num(0, 2_000_000).nullish(),
    distanceKm: num(0, 5000).nullish(),
    avgHeartRate: num(0, 400).nullish(),
    maxHeartRate: num(0, 400).nullish(),
    hrSeries: z.array(z.tuple([num(0, 7 * 86_400), num(0, 400)])).max(400).nullish(),
    heatmap: z
      .object({
        cellM: num(1, 1000),
        lat: num(-90, 90),
        lng: num(-180, 180),
        cells: z.array(z.tuple([z.number().int().min(0).max(100_000), z.number().int().min(0).max(100_000), num(0, 7 * 86_400)])).max(HEATMAP_MAX_CELLS),
      })
      .nullish(),
    rpe: num(0, 20).nullish(),
    elevationGainM: num(0, 100_000).nullish(),
    avgPowerW: num(0, 10_000).nullish(),
    caloriesKcal: num(0, 100_000).nullish(),
    splitsSecPerKm: z.array(num(0, 36_000)).max(400).nullish(),
    sets: z.array(setSchema).max(300).nullish(),
    sleepQuality: num(0, 10).nullish(),
    meals: z.array(z.object({ name: z.string().trim().max(80), items: z.array(foodSchema).max(40).optional() })).max(30).nullish(),
    waterMl: num(0, 50_000).nullish(),
    label: z.string().trim().max(80).nullish(),
    grade: z.string().trim().max(12).nullish(),
    rounds: num(0, 500).nullish(),
    bjj: bjjSchema.nullish(),
    match: matchSchema.nullish(),
    pitchFormat: z.union([z.literal(5), z.literal(7), z.literal(11)]).nullish(),
    wod: wodSchema.nullish(),
  });

/** Metrics of a new activity: absent means "none". */
export const metricsSchema = metricsObject.default({});

const instant = z.iso.datetime({ offset: true });


const count = z.number().int().min(0).max(1_000_000);
/** How complete a live session's GPS was; recorded by the app, kept for diagnosis only. */
const gpsDiagnosticsSchema = z.object({
  received: count,
  accepted: count,
  rejectedAccuracy: count,
  rejectedJump: count,
  gaps: count,
  maxGapSec: z.number().int().min(0).max(7 * 86_400),
  gapM: z.number().min(0).max(1_000_000),
  trackingMode: z.enum(['background', 'foreground']).nullable(),
  liveDistanceM: z.number().min(0).max(1_000_000),
  routeDistanceM: z.number().min(0).max(1_000_000).nullable(),
});

export const createActivitySchema = z.object({
  typeKey: z.string().min(1).max(40),
  startedAt: instant,
  durationSec: z.number().int().min(0).max(7 * 86_400).default(0),
  /** Offset of the athlete's local time when the activity happened. Defaults to the profile's. */
  utcOffsetMinutes: z.number().int().min(-720).max(840).optional(),
  metrics: metricsSchema,
  notes: z.string().trim().max(2000).nullish(),
  /** Log it even though it looks like an activity that already exists. */
  force: z.boolean().default(false),
  /** Treadmill, trainer, pool (A6). */
  indoor: z.boolean().default(false),
  /** Google encoded GPS route from a live mobile session. */
  route: z.string().min(2).max(ROUTE_MAX_LENGTH).regex(/^[\x3f-\x7e]+$/).optional(),
  /** E-bike or machine-assisted: paid XP, never evidence (A6). */
  assisted: z.boolean().default(false),
  /** Friends who trained too. Each is asked whether to add it to their own log. */
  tagUserIds: z.array(z.uuid()).max(10).optional(),
  /** Logged from a workout the athlete's coach sent: marks it done and tells the coach. */
  coachWorkoutId: z.uuid().optional(),
  /** Saved route this session followed. One the athlete no longer has is ignored. */
  savedRouteId: z.uuid().optional(),
  /** Recorded on the app's live screen rather than typed in: stored as source `live` (trusted like a manual entry). */
  live: z.boolean().default(false),
  /** GPS diagnostics of a live phone session, stored with its route (internal, never shown). */
  gps: gpsDiagnosticsSchema.optional(),
});

/**
 * Several activities in one request (A6): "log the week", or the legs of one
 * brick / multi-sport session (`brick: true`), which share a session group and
 * count as a single session for XP.
 */
export const batchActivitiesSchema = z
  .object({
    items: z.array(createActivitySchema.omit({ tagUserIds: true, coachWorkoutId: true, savedRouteId: true, live: true, gps: true })).min(1).max(21),
    brick: z.boolean().default(false),
  })
  .refine((b) => !b.brick || (b.items.length >= 2 && b.items.length <= 6), { message: 'A brick session has 2 to 6 legs.', path: ['items'] });

export const updateActivitySchema = z.object({
  /** Imported `other_sport` sessions may be classified by the athlete. */
  typeKey: z.string().min(1).max(40).optional(),
  startedAt: instant.optional(),
  durationSec: z.number().int().min(0).max(7 * 86_400).optional(),
  utcOffsetMinutes: z.number().int().min(-720).max(840).optional(),
  /** Absent = keep the stored metrics. Present = replace them. */
  metrics: metricsObject.optional(),
  notes: z.string().trim().max(2000).nullish(),
  indoor: z.boolean().optional(),
  assisted: z.boolean().optional(),
});

export const listActivitiesSchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  typeKey: z.string().max(40).optional(),
  category: z.enum(['fitness', 'sport', 'lifestyle']).optional(),
  status: z.enum(['accepted', 'flagged', 'duplicate']).optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/** Roll details on their own: the one edit an imported session (a watch workout) allows. */
export const bjjUpdateSchema = z.object({ bjj: bjjSchema });

/** The match result on its own: like rolls, it can be added to an imported session. Null clears it. */
export const matchUpdateSchema = z.object({ match: matchSchema.nullable() });
/** Which football layout was played. Null goes back to the app's guess. */
export const pitchUpdateSchema = z.object({ format: z.union([z.literal(5), z.literal(7), z.literal(11)]).nullable() });

export type CreateActivityDto = z.infer<typeof createActivitySchema>;
export type UpdateActivityDto = z.infer<typeof updateActivitySchema>;
export type BatchActivitiesDto = z.infer<typeof batchActivitiesSchema>;
export type ListActivitiesDto = z.infer<typeof listActivitiesSchema>;

export const bulkClassificationSchema = z.object({
  activityIds: z.array(z.uuid()).min(1).max(100),
  typeKey: z.string().min(1).max(40),
});
export type BulkClassificationDto = z.infer<typeof bulkClassificationSchema>;
