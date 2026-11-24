import type { Anchor } from '../util/math.js';

/**
 * Assessment catalogue.
 *
 * Each assessment type converts one raw measurement into a 0–100 *game score*
 * through a piecewise-linear benchmark table. The tables are reference points
 * chosen so that a beginner, a trained amateur and an elite performer land in
 * recognisably different places. They are NOT clinical norms and the score
 * makes no claim of scientific validity: see docs/PROGRESSION.md.
 *
 * Rules that keep incompatible measurements apart:
 *  - a type feeds only the indicators listed in `indicators`;
 *  - load-based lifts are scored on load ÷ bodyweight (`per_bodyweight`) and
 *    are simply not scored when bodyweight is unknown;
 *  - self-reported results are capped at `selfReportCap`.
 */

export type AssessmentUnit =
  | 'sec'
  | 'm'
  | 'km'
  | 'cm'
  | 'kg'
  | 'reps'
  | 'bpm'
  | 'ms'
  | 'rating'
  | 'w_per_kg'
  | 'pct'
  | 'ratio'
  | 'level';

export type InputKind = 'duration' | 'number' | 'rating' | 'load';

export interface AssessmentTypeDef {
  key: string;
  name: string;
  /** Short protocol shown before the test. */
  protocol: string;
  unit: AssessmentUnit;
  inputKind: InputKind;
  better: 'higher' | 'lower';
  /** Indicators informed by this measurement, with relative trust (default 1). */
  indicators: { key: string; weight?: number }[];
  /** True when the protocol is a recognised, repeatable field test. */
  standardized: boolean;
  /** `per_bodyweight`: the raw kg (or W) is divided by bodyweight before scoring. */
  normalize?: 'per_bodyweight';
  /** Benchmark table for the reference (male/open) group, on the normalised value. */
  anchors: readonly Anchor[];
  /**
   * Multiplier applied to the anchor raw values for female athletes so that
   * equivalent relative performances earn equivalent scores. Athletes who do
   * not specify sex are scored against the midpoint.
   */
  femaleFactor?: number;
  /** Hard plausibility bounds on the raw input; outside → rejected. */
  bounds: { min: number; max: number };
  /** Beyond this raw value the result is accepted but flagged for review. */
  suspiciousBeyond?: number;
  /** Ceiling on the score when the source is `self_reported`. */
  selfReportCap?: number;
  /**
   * How the self-report ceiling is applied. `clip` (default) cuts scores above
   * the cap. `scale` compresses the whole table under the cap, so the order of
   * results survives: used for belt and grade ladders, where clipping would
   * score a self-reported brown belt the same as a black belt.
   */
  selfReportMode?: 'clip' | 'scale';
  disciplineKey?: string;
  /** Suggested minimum days between retests. */
  retestDays: number;
}

const RATING_ANCHORS: readonly Anchor[] = [
  [1, 5],
  [3, 25],
  [5, 45],
  [7, 65],
  [9, 85],
  [10, 95],
];

function rating(key: string, name: string, indicator: string, disciplineKey: string, protocol: string): AssessmentTypeDef {
  return {
    key,
    name,
    protocol,
    unit: 'rating',
    inputKind: 'rating',
    better: 'higher',
    indicators: [{ key: indicator }],
    standardized: false,
    anchors: RATING_ANCHORS,
    bounds: { min: 1, max: 10 },
    // A self-rating can never push a skill past "competent"; a coach-verified
    // rating (source verified_competition / validation verified) is uncapped.
    selfReportCap: 65,
    disciplineKey,
    retestDays: 28,
  };
}

function lift(
  key: string,
  name: string,
  indicators: { key: string; weight?: number }[],
  anchors: readonly Anchor[],
  femaleFactor: number,
  suspiciousBeyond: number,
): AssessmentTypeDef {
  return {
    key,
    name,
    protocol:
      'Estimated one-rep max from a recorded set of 1–10 reps (Epley). Scored as load ÷ bodyweight, so it needs your bodyweight.',
    unit: 'kg',
    inputKind: 'load',
    better: 'higher',
    indicators,
    standardized: false,
    normalize: 'per_bodyweight',
    anchors,
    femaleFactor,
    bounds: { min: 1, max: 600 },
    suspiciousBeyond,
    selfReportCap: 70,
    disciplineKey: 'strength',
    retestDays: 21,
  };
}

function absLift(key: string, name: string, anchors: readonly Anchor[], femaleFactor: number): AssessmentTypeDef {
  return {
    key,
    name,
    protocol: 'Estimated one-rep max in absolute load. Feeds Strength Training specialization only.',
    unit: 'kg',
    inputKind: 'load',
    better: 'higher',
    indicators: [{ key: 'strength.maximum_strength' }],
    standardized: false,
    anchors,
    femaleFactor,
    bounds: { min: 1, max: 600 },
    selfReportCap: 70,
    disciplineKey: 'strength',
    retestDays: 21,
  };
}

export const ASSESSMENT_TYPES: readonly AssessmentTypeDef[] = [
  // ───────────── Strength (bodyweight-normalised) ─────────────
  lift('e1rm_squat', 'Back squat (est. 1RM)', [{ key: 'core.strength.max' }, { key: 'strength.relative_strength' }], [
    [0.5, 10], [0.75, 25], [1.0, 40], [1.25, 52], [1.5, 63], [1.75, 73], [2.0, 82], [2.5, 93], [3.0, 100],
  ], 0.75, 3.2),
  lift('e1rm_bench', 'Bench press (est. 1RM)', [{ key: 'core.strength.max' }, { key: 'strength.relative_strength' }], [
    [0.35, 10], [0.5, 22], [0.75, 38], [1.0, 52], [1.25, 66], [1.5, 78], [1.75, 88], [2.0, 95], [2.3, 100],
  ], 0.62, 2.4),
  lift('e1rm_deadlift', 'Deadlift (est. 1RM)', [{ key: 'core.strength.max' }, { key: 'strength.relative_strength' }], [
    [0.6, 10], [1.0, 28], [1.25, 40], [1.5, 50], [2.0, 66], [2.5, 82], [3.0, 93], [3.5, 100],
  ], 0.78, 3.7),
  lift('e1rm_ohp', 'Overhead press (est. 1RM)', [{ key: 'core.strength.max', weight: 0.8 }, { key: 'strength.relative_strength', weight: 0.8 }], [
    [0.25, 10], [0.4, 25], [0.5, 36], [0.65, 50], [0.8, 64], [1.0, 80], [1.2, 92], [1.4, 100],
  ], 0.62, 1.5),
  lift('e1rm_clean_and_jerk', 'Clean & jerk (est. 1RM)', [{ key: 'strength.technical_lifting' }, { key: 'core.explosiveness.power', weight: 0.8 }], [
    [0.5, 15], [0.8, 38], [1.0, 52], [1.25, 68], [1.5, 82], [1.75, 93], [2.0, 100],
  ], 0.75, 2.2),
  lift('e1rm_snatch', 'Snatch (est. 1RM)', [{ key: 'strength.technical_lifting' }, { key: 'core.explosiveness.power', weight: 0.8 }], [
    [0.4, 15], [0.6, 35], [0.8, 52], [1.0, 68], [1.2, 82], [1.4, 93], [1.6, 100],
  ], 0.75, 1.8),

  // ───────────── Strength (absolute, specialization only) ─────────────
  absLift('abs_squat', 'Back squat (absolute)', [
    [40, 10], [60, 22], [80, 33], [100, 44], [140, 62], [180, 77], [220, 88], [260, 95], [300, 100],
  ], 0.62),
  absLift('abs_bench', 'Bench press (absolute)', [
    [30, 10], [50, 25], [70, 38], [100, 56], [120, 66], [140, 76], [170, 88], [200, 96], [230, 100],
  ], 0.55),
  absLift('abs_deadlift', 'Deadlift (absolute)', [
    [50, 10], [80, 24], [100, 33], [140, 50], [180, 65], [220, 78], [260, 88], [300, 95], [350, 100],
  ], 0.65),

  // ───────────── Bodyweight strength / muscular endurance ─────────────
  {
    key: 'max_pullups', name: 'Max strict pull-ups', unit: 'reps', inputKind: 'number', better: 'higher',
    protocol: 'Dead hang start, chin over the bar, no kipping. One unbroken set to technical failure.',
    indicators: [{ key: 'core.strength.relative' }, { key: 'core.endurance.muscular', weight: 0.5 }, { key: 'strength.strength_endurance' }, { key: 'hybrid.functional_strength' }],
    standardized: true,
    anchors: [[0, 5], [1, 18], [3, 30], [5, 40], [8, 52], [12, 65], [16, 76], [20, 85], [25, 92], [30, 98]],
    femaleFactor: 0.5, bounds: { min: 0, max: 100 }, suspiciousBeyond: 40, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'max_pushups', name: 'Max push-ups', unit: 'reps', inputKind: 'number', better: 'higher',
    protocol: 'Chest to fist height, full lockout, no rest in the top position longer than 2 seconds. One unbroken set.',
    indicators: [{ key: 'core.endurance.muscular' }, { key: 'core.strength.relative', weight: 0.6 }, { key: 'strength.strength_endurance' }, { key: 'hybrid.functional_strength' }],
    standardized: true,
    anchors: [[0, 3], [5, 15], [10, 25], [20, 40], [30, 52], [40, 63], [50, 72], [60, 80], [75, 90], [100, 99]],
    femaleFactor: 0.6, bounds: { min: 0, max: 300 }, suspiciousBeyond: 120, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'plank_hold', name: 'Front plank hold', unit: 'sec', inputKind: 'duration', better: 'higher',
    protocol: 'Forearm plank, straight line from heels to head. Stop the clock when the hips sag or rise.',
    indicators: [{ key: 'core.strength.isometric' }],
    standardized: true,
    anchors: [[20, 10], [60, 30], [120, 50], [180, 65], [240, 76], [300, 85], [420, 94], [600, 100]],
    bounds: { min: 5, max: 3600 }, suspiciousBeyond: 900, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'dead_hang', name: 'Dead hang', unit: 'sec', inputKind: 'duration', better: 'higher',
    protocol: 'Hang from a bar with straight arms, overhand grip. Stop when a hand releases.',
    indicators: [{ key: 'core.strength.isometric' }, { key: 'bjj.grappling', weight: 0.4 }],
    standardized: true,
    anchors: [[10, 10], [30, 30], [60, 50], [90, 65], [120, 78], [180, 92], [240, 100]],
    bounds: { min: 3, max: 1200 }, suspiciousBeyond: 360, selfReportCap: 75, retestDays: 21,
  },

  // ───────────── Aerobic endurance / distance running ─────────────
  {
    key: 'run_5k', name: '5 km run', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Flat course or track, continuous effort. Record the total time for 5.00 km.',
    indicators: [{ key: 'core.endurance.aerobic' }, { key: 'running.aerobic_performance' }, { key: 'core.speed.sustained', weight: 0.6 }, { key: 'hybrid.conditioning' }],
    standardized: true,
    anchors: [[2700, 5], [2100, 20], [1800, 32], [1560, 45], [1380, 56], [1260, 65], [1140, 75], [1020, 85], [900, 93], [780, 99]],
    femaleFactor: 1.11, bounds: { min: 720, max: 5400 }, suspiciousBeyond: 840, selfReportCap: 80, retestDays: 28,
  },
  {
    key: 'run_10k', name: '10 km run', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Flat course, continuous effort. Record the total time for 10.00 km.',
    indicators: [{ key: 'core.endurance.aerobic' }, { key: 'running.aerobic_performance' }],
    standardized: true,
    anchors: [[5700, 5], [4500, 20], [3780, 32], [3300, 45], [2880, 56], [2640, 65], [2400, 75], [2130, 85], [1890, 93], [1620, 99]],
    femaleFactor: 1.11, bounds: { min: 1500, max: 10800 }, suspiciousBeyond: 1740, selfReportCap: 80, retestDays: 42,
  },
  {
    key: 'run_half_marathon', name: 'Half marathon', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Total time for 21.0975 km.',
    indicators: [{ key: 'core.endurance.aerobic' }, { key: 'running.aerobic_performance' }, { key: 'running.distance_performance', weight: 0.6 }],
    standardized: true,
    anchors: [[12600, 8], [9900, 22], [8400, 34], [7200, 46], [6300, 57], [5700, 66], [5160, 76], [4620, 86], [4080, 94], [3600, 99]],
    femaleFactor: 1.11, bounds: { min: 3300, max: 21600 }, suspiciousBeyond: 3780, selfReportCap: 80, retestDays: 56,
  },
  {
    key: 'run_marathon', name: 'Marathon', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Total time for 42.195 km.',
    indicators: [{ key: 'core.endurance.aerobic' }, { key: 'running.aerobic_performance' }, { key: 'running.distance_performance', weight: 0.6 }],
    standardized: true,
    anchors: [[25200, 12], [21600, 24], [18000, 36], [15600, 47], [13500, 58], [12240, 67], [10800, 77], [9600, 86], [8520, 94], [7500, 99]],
    femaleFactor: 1.11, bounds: { min: 7200, max: 43200 }, suspiciousBeyond: 7800, selfReportCap: 80, retestDays: 90,
  },
  {
    key: 'cooper_12min', name: 'Cooper test (12-minute run)', unit: 'm', inputKind: 'number', better: 'higher',
    protocol: 'Run as far as possible in exactly 12 minutes on a track. Record the distance in metres.',
    indicators: [{ key: 'core.endurance.aerobic' }, { key: 'hybrid.conditioning' }],
    standardized: true,
    anchors: [[1400, 10], [1800, 25], [2200, 42], [2600, 58], [2800, 66], [3000, 74], [3200, 82], [3500, 91], [3800, 98]],
    femaleFactor: 0.9, bounds: { min: 500, max: 5000 }, suspiciousBeyond: 3900, selfReportCap: 80, retestDays: 28,
  },
  {
    key: 'longest_run', name: 'Longest continuous run', unit: 'km', inputKind: 'number', better: 'higher',
    protocol: 'Longest single run completed in the recent period.',
    indicators: [{ key: 'running.distance_performance' }],
    standardized: false,
    anchors: [[3, 10], [5, 25], [10, 45], [15, 56], [21.1, 68], [30, 78], [42.2, 88], [60, 94], [100, 100]],
    bounds: { min: 0.5, max: 350 }, suspiciousBeyond: 120, selfReportCap: 70, disciplineKey: 'running', retestDays: 14,
  },

  // ───────────── Anaerobic / sprint / speed ─────────────
  {
    key: 'run_400m', name: '400 m run', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'One lap of a standard track from a standing start, maximal effort.',
    indicators: [{ key: 'core.endurance.anaerobic' }, { key: 'running.sprint_performance', weight: 0.7 }],
    standardized: true,
    anchors: [[120, 10], [100, 25], [85, 42], [75, 55], [68, 66], [62, 76], [56, 86], [50, 95], [46, 100]],
    femaleFactor: 1.12, bounds: { min: 43, max: 300 }, suspiciousBeyond: 47, selfReportCap: 80, retestDays: 21,
  },
  {
    key: 'run_1k', name: '1 km time trial', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Maximal, evenly paced 1000 m on a track or flat path.',
    indicators: [{ key: 'core.speed.sustained' }, { key: 'core.endurance.anaerobic', weight: 0.5 }],
    standardized: true,
    anchors: [[420, 10], [330, 28], [285, 42], [255, 54], [230, 65], [210, 75], [190, 85], [170, 94], [155, 99]],
    femaleFactor: 1.11, bounds: { min: 130, max: 900 }, suspiciousBeyond: 145, selfReportCap: 80, retestDays: 21,
  },
  {
    key: 'sprint_20m', name: '20 m sprint', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Standing start, timed from first movement to the 20 m line. Best of three.',
    indicators: [{ key: 'core.speed.acceleration' }, { key: 'football.sprint' }],
    standardized: true,
    anchors: [[4.6, 10], [4.0, 30], [3.6, 50], [3.3, 66], [3.1, 78], [2.95, 88], [2.8, 96]],
    femaleFactor: 1.09, bounds: { min: 2.5, max: 10 }, suspiciousBeyond: 2.75, selfReportCap: 70, retestDays: 21,
  },
  {
    key: 'sprint_100m', name: '100 m sprint', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Track, standing or block start, maximal effort.',
    indicators: [{ key: 'core.speed.max_sprint' }, { key: 'running.sprint_performance' }],
    standardized: true,
    anchors: [[20, 10], [17, 28], [15, 45], [13.5, 60], [12.5, 72], [11.5, 84], [10.8, 92], [10.2, 98]],
    femaleFactor: 1.1, bounds: { min: 9.5, max: 40 }, suspiciousBeyond: 10.3, selfReportCap: 70, retestDays: 21,
  },
  {
    key: 'rsa_6x30m', name: 'Repeated sprints 6 × 30 m', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Six maximal 30 m sprints, one every 20 seconds. Record the sum of the six times.',
    indicators: [{ key: 'core.speed.repeated_sprint' }],
    standardized: true,
    anchors: [[36, 15], [32, 35], [29, 55], [27, 70], [25.5, 82], [24, 92], [23, 98]],
    femaleFactor: 1.09, bounds: { min: 21, max: 70 }, suspiciousBeyond: 22.5, selfReportCap: 70, retestDays: 21,
  },

  // ───────────── Agility ─────────────
  {
    key: 't_test', name: 'Agility T-test', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Forward 10 yd, shuffle 5 yd left, 10 yd right, 5 yd back to centre, backpedal. Best of two.',
    indicators: [{ key: 'core.agility.change_of_direction' }, { key: 'racket.court_movement' }],
    standardized: true,
    anchors: [[16, 10], [13, 30], [11.5, 48], [10.5, 62], [9.8, 74], [9.2, 85], [8.7, 94]],
    femaleFactor: 1.1, bounds: { min: 8, max: 30 }, suspiciousBeyond: 8.6, selfReportCap: 70, retestDays: 21,
  },
  {
    key: 'shuttle_5_10_5', name: '5-10-5 pro agility shuttle', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Start on the middle line, sprint 5 yd one way, 10 yd back, 5 yd to finish. Best of two.',
    indicators: [{ key: 'core.agility.change_of_direction' }, { key: 'racket.court_movement' }],
    standardized: true,
    anchors: [[6.5, 10], [5.6, 35], [5.1, 55], [4.8, 68], [4.5, 82], [4.3, 91], [4.1, 98]],
    femaleFactor: 1.09, bounds: { min: 3.7, max: 12 }, suspiciousBeyond: 4.0, selfReportCap: 70, retestDays: 21,
  },
  {
    key: 'lane_agility', name: 'Lane agility drill', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Basketball lane: sprint, defensive slide, backpedal, slide, around the key and back.',
    indicators: [{ key: 'basketball.lane_agility' }, { key: 'core.agility.change_of_direction', weight: 0.8 }],
    standardized: true,
    anchors: [[16, 10], [13.5, 35], [12.2, 55], [11.4, 70], [10.8, 83], [10.3, 93]],
    femaleFactor: 1.08, bounds: { min: 9.5, max: 30 }, suspiciousBeyond: 10.1, selfReportCap: 70, disciplineKey: 'basketball', retestDays: 21,
  },

  // ───────────── Mobility ─────────────
  {
    key: 'sit_and_reach', name: 'Sit and reach', unit: 'cm', inputKind: 'number', better: 'higher',
    protocol: 'Seated, legs straight, reach forward slowly. Record cm past the toes (negative if short of them).',
    indicators: [{ key: 'core.mobility.posterior_chain' }],
    standardized: true,
    anchors: [[-20, 5], [-10, 20], [0, 38], [8, 52], [15, 65], [22, 78], [30, 90], [38, 98]],
    bounds: { min: -50, max: 60 }, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'deep_squat_hold', name: 'Deep squat hold', unit: 'sec', inputKind: 'duration', better: 'higher',
    protocol: 'Heels down, hips below knees, torso upright, unassisted. Stop when the heels lift or you stand.',
    indicators: [{ key: 'core.mobility.hips_ankles' }],
    standardized: true,
    anchors: [[15, 15], [60, 40], [180, 65], [300, 80], [600, 95]],
    bounds: { min: 1, max: 3600 }, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'shoulder_reach', name: 'Back-scratch shoulder reach', unit: 'cm', inputKind: 'number', better: 'higher',
    protocol: 'One hand over the shoulder, the other up the back. Record finger overlap in cm (negative for a gap). Average both sides.',
    indicators: [{ key: 'core.mobility.shoulders' }],
    standardized: true,
    anchors: [[-25, 5], [-15, 22], [-8, 38], [-2, 52], [2, 64], [6, 76], [10, 88], [15, 97]],
    bounds: { min: -60, max: 30 }, selfReportCap: 75, retestDays: 21,
  },

  // ───────────── Explosiveness ─────────────
  {
    key: 'vertical_jump', name: 'Vertical jump', unit: 'cm', inputKind: 'number', better: 'higher',
    protocol: 'Standing reach vs. jump reach (countermovement, no step). Best of three, in cm.',
    indicators: [{ key: 'core.explosiveness.jump' }, { key: 'basketball.vertical' }],
    standardized: true,
    anchors: [[20, 10], [30, 28], [40, 45], [50, 62], [60, 76], [70, 88], [80, 96]],
    femaleFactor: 0.8, bounds: { min: 5, max: 130 }, suspiciousBeyond: 95, selfReportCap: 70, retestDays: 21,
  },
  {
    key: 'broad_jump', name: 'Standing broad jump', unit: 'cm', inputKind: 'number', better: 'higher',
    protocol: 'Two-foot take-off and landing, measured from the line to the nearest heel. Best of three.',
    indicators: [{ key: 'core.explosiveness.jump' }],
    standardized: true,
    anchors: [[140, 12], [180, 30], [210, 46], [240, 62], [270, 78], [300, 91], [330, 99]],
    femaleFactor: 0.82, bounds: { min: 50, max: 400 }, suspiciousBeyond: 345, selfReportCap: 70, retestDays: 21,
  },

  // ───────────── Coordination ─────────────
  {
    key: 'single_leg_balance', name: 'Single-leg balance, eyes closed', unit: 'sec', inputKind: 'duration', better: 'higher',
    protocol: 'Stand on one leg, hands on hips, eyes closed. Stop when the foot moves or the other touches down. Average both legs.',
    indicators: [{ key: 'core.coordination.balance' }],
    standardized: true,
    anchors: [[5, 12], [15, 32], [30, 52], [45, 66], [60, 78], [90, 92], [120, 99]],
    bounds: { min: 1, max: 600 }, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'jump_rope_1min', name: 'Jump rope (1 minute)', unit: 'reps', inputKind: 'number', better: 'higher',
    protocol: 'Single-unders completed in 60 seconds. Misses are allowed; count only clean turns.',
    indicators: [{ key: 'core.coordination.rhythm' }],
    standardized: true,
    anchors: [[40, 15], [80, 35], [110, 52], [135, 66], [160, 80], [185, 92], [210, 99]],
    bounds: { min: 0, max: 350 }, suspiciousBeyond: 240, selfReportCap: 75, retestDays: 21,
  },

  // ───────────── Recovery (physiological markers) ─────────────
  {
    key: 'resting_hr', name: 'Resting heart rate', unit: 'bpm', inputKind: 'number', better: 'lower',
    protocol: 'Measured on waking, lying down, averaged over a few mornings, or imported from a wearable.',
    indicators: [{ key: 'core.recovery.resting_hr' }],
    standardized: true,
    anchors: [[90, 8], [80, 22], [70, 40], [62, 55], [55, 68], [50, 78], [45, 88], [40, 96]],
    bounds: { min: 28, max: 130 }, suspiciousBeyond: 34, selfReportCap: 80, retestDays: 14,
  },
  {
    key: 'hrv_rmssd', name: 'Heart-rate variability (RMSSD)', unit: 'ms', inputKind: 'number', better: 'higher',
    protocol: 'Overnight or morning RMSSD from a wearable. Strongly individual and age-dependent. Read the trend, not the number.',
    indicators: [{ key: 'core.recovery.hrv' }],
    standardized: false,
    anchors: [[15, 10], [25, 28], [35, 42], [50, 58], [65, 70], [85, 82], [110, 93], [140, 99]],
    bounds: { min: 5, max: 300 }, suspiciousBeyond: 200, selfReportCap: 60, retestDays: 7,
  },
  {
    key: 'hr_recovery_1min', name: 'Heart-rate recovery (1 min)', unit: 'bpm', inputKind: 'number', better: 'higher',
    protocol: 'After a hard 3-minute effort, stop and note the drop in heart rate after exactly 60 seconds of standing rest.',
    indicators: [{ key: 'core.recovery.hr_recovery' }],
    standardized: true,
    anchors: [[8, 10], [15, 30], [22, 48], [30, 64], [38, 78], [46, 90], [55, 98]],
    bounds: { min: 0, max: 90 }, suspiciousBeyond: 70, selfReportCap: 75, retestDays: 21,
  },

  // ───────────── Team-sport endurance ─────────────
  {
    key: 'yoyo_ir1', name: 'Yo-Yo intermittent recovery (level 1)', unit: 'm', inputKind: 'number', better: 'higher',
    protocol: '2 × 20 m shuttles at increasing speed with 10 s active recovery. Record the total distance covered.',
    indicators: [{ key: 'core.endurance.sport_specific' }, { key: 'football.match_fitness' }, { key: 'racket.endurance' }, { key: 'basketball.conditioning' }],
    standardized: true,
    anchors: [[400, 20], [800, 35], [1200, 48], [1600, 60], [2000, 72], [2400, 82], [2800, 90], [3200, 96]],
    femaleFactor: 0.72, bounds: { min: 40, max: 4000 }, suspiciousBeyond: 3400, selfReportCap: 70, retestDays: 28,
  },
  {
    key: 'sparring_rounds', name: 'Sparring round capacity', unit: 'reps', inputKind: 'number', better: 'higher',
    protocol: 'Number of consecutive 5-minute live rounds (1 minute rest) completed at an honest, competitive pace.',
    indicators: [{ key: 'core.endurance.sport_specific' }, { key: 'striking.conditioning' }, { key: 'wrestling.conditioning' }, { key: 'bjj.grappling', weight: 0.4 }],
    standardized: false,
    anchors: [[1, 15], [2, 30], [3, 42], [5, 60], [7, 74], [10, 88], [14, 96]],
    bounds: { min: 0, max: 30 }, suspiciousBeyond: 16, selfReportCap: 65, retestDays: 21,
  },

  // ───────────── Running specialization ─────────────
  {
    key: 'even_pace_cv', name: 'Pace consistency (split variation)', unit: 'pct', inputKind: 'number', better: 'lower',
    protocol: 'Coefficient of variation of your per-kilometre splits on a steady run of at least 3 km. Derived automatically when splits are logged.',
    indicators: [{ key: 'running.pace_consistency' }],
    standardized: false,
    anchors: [[15, 10], [10, 30], [7, 50], [5, 65], [3.5, 78], [2.5, 88], [1.5, 96]],
    bounds: { min: 0, max: 60 }, selfReportCap: 60, disciplineKey: 'running', retestDays: 7,
  },
  {
    key: 'run_efficiency', name: 'Aerobic efficiency factor', unit: 'ratio', inputKind: 'number', better: 'higher',
    protocol: 'Speed (m/min) ÷ average heart rate on a steady run of 20 minutes or more. Derived automatically when heart rate is recorded.',
    indicators: [{ key: 'running.running_economy' }],
    standardized: false,
    anchors: [[0.8, 10], [1.0, 28], [1.2, 45], [1.4, 60], [1.6, 73], [1.8, 84], [2.0, 92], [2.2, 98]],
    femaleFactor: 0.92, bounds: { min: 0.3, max: 3.2 }, suspiciousBeyond: 2.4, selfReportCap: 60, disciplineKey: 'running', retestDays: 7,
  },

  // ───────────── Strength specialization ─────────────
  rating('lifting_technique', 'Lifting technique rating', 'strength.technical_lifting', 'strength',
    'Rate bar path, bracing, depth and consistency across your main lifts (1 = learning, 10 = competition standard). Ask a coach when you can.'),

  // ───────────── Cycling ─────────────
  {
    key: 'ftp_wkg', name: 'Functional threshold power', unit: 'w_per_kg', inputKind: 'number', better: 'higher',
    protocol: '95% of your best 20-minute average power, divided by bodyweight.',
    indicators: [{ key: 'cycling.threshold_power' }, { key: 'core.endurance.aerobic', weight: 0.9 }],
    standardized: true,
    anchors: [[1.5, 12], [2.0, 28], [2.5, 42], [3.0, 55], [3.5, 67], [4.0, 78], [4.5, 87], [5.0, 94], [5.8, 100]],
    femaleFactor: 0.88, bounds: { min: 0.5, max: 7.5 }, suspiciousBeyond: 6.0, selfReportCap: 75, disciplineKey: 'cycling', retestDays: 28,
  },
  {
    key: 'peak_power_wkg', name: 'Peak sprint power (5 s)', unit: 'w_per_kg', inputKind: 'number', better: 'higher',
    protocol: 'Best 5-second power from a maximal seated or standing sprint, divided by bodyweight.',
    indicators: [{ key: 'cycling.sprint_power' }, { key: 'core.explosiveness.power', weight: 0.7 }],
    standardized: true,
    anchors: [[6, 10], [9, 30], [12, 50], [15, 68], [18, 83], [21, 94], [24, 100]],
    femaleFactor: 0.82, bounds: { min: 2, max: 28 }, suspiciousBeyond: 25, selfReportCap: 70, disciplineKey: 'cycling', retestDays: 28,
  },
  {
    key: 'longest_ride', name: 'Longest ride', unit: 'km', inputKind: 'number', better: 'higher',
    protocol: 'Longest single ride completed in the recent period.',
    indicators: [{ key: 'cycling.endurance_capacity' }],
    standardized: false,
    anchors: [[10, 10], [30, 30], [60, 50], [100, 68], [160, 84], [250, 95], [400, 100]],
    bounds: { min: 1, max: 1500 }, suspiciousBeyond: 500, selfReportCap: 70, disciplineKey: 'cycling', retestDays: 14,
  },

  // ───────────── Swimming ─────────────
  {
    key: 'swim_100m', name: '100 m freestyle', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Push start from the wall, any pool length. Record the total time.',
    indicators: [{ key: 'swimming.sprint' }],
    standardized: true,
    anchors: [[180, 10], [130, 30], [105, 48], [90, 60], [78, 72], [68, 83], [60, 91], [53, 97]],
    femaleFactor: 1.1, bounds: { min: 45, max: 600 }, suspiciousBeyond: 50, selfReportCap: 75, disciplineKey: 'swimming', retestDays: 21,
  },
  {
    key: 'swim_400m', name: '400 m freestyle', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Continuous swim, push start. Record the total time.',
    indicators: [{ key: 'swimming.aerobic' }, { key: 'core.endurance.aerobic', weight: 0.8 }],
    standardized: true,
    anchors: [[720, 10], [540, 30], [450, 45], [390, 58], [345, 70], [310, 80], [280, 89], [255, 96]],
    femaleFactor: 1.09, bounds: { min: 215, max: 2400 }, suspiciousBeyond: 240, selfReportCap: 75, disciplineKey: 'swimming', retestDays: 28,
  },
  {
    key: 'longest_swim', name: 'Longest continuous swim', unit: 'm', inputKind: 'number', better: 'higher',
    protocol: 'Longest single swim completed in the recent period.',
    indicators: [{ key: 'swimming.distance' }],
    standardized: false,
    anchors: [[200, 10], [500, 28], [1000, 45], [2000, 62], [3000, 74], [5000, 88], [10000, 98]],
    bounds: { min: 25, max: 40000 }, suspiciousBeyond: 15000, selfReportCap: 70, disciplineKey: 'swimming', retestDays: 14,
  },
  rating('swim_technique', 'Stroke technique rating', 'swimming.technique', 'swimming',
    'Rate body position, catch, breathing and turns (1 = learning, 10 = competitive club standard).'),

  // ───────────── Basketball ─────────────
  {
    key: 'free_throws_50', name: 'Free throws made out of 50', unit: 'pct', inputKind: 'number', better: 'higher',
    protocol: 'Shoot 50 free throws in sets of 10 with a short walk between sets. Record the percentage made.',
    indicators: [{ key: 'basketball.shooting' }],
    standardized: true,
    anchors: [[20, 10], [40, 30], [60, 52], [70, 64], [80, 78], [90, 92], [96, 99]],
    bounds: { min: 0, max: 100 }, selfReportCap: 75, disciplineKey: 'basketball', retestDays: 14,
  },
  rating('basketball_game_iq', 'Game intelligence rating', 'basketball.game_intelligence', 'basketball',
    'Rate decision-making, spacing and defensive reads in live play (1–10).'),

  // ───────────── Football ─────────────
  rating('football_ball_mastery', 'Ball mastery rating', 'football.ball_mastery', 'football',
    'Rate first touch, passing range and control under pressure (1–10).'),
  rating('football_game_iq', 'Game intelligence rating', 'football.game_intelligence', 'football',
    'Rate positioning, scanning and decision speed in matches (1–10).'),

  // ───────────── Racket sports ─────────────
  rating('racket_stroke_technique', 'Stroke technique rating', 'racket.stroke_technique', 'racket',
    'Rate consistency and control of your main strokes under match pressure (1–10).'),
  rating('racket_match_play', 'Match play rating', 'racket.match_play', 'racket',
    'Rate tactics, shot selection and composure in competitive sets (1–10).'),

  // ───────────── Brazilian Jiu-Jitsu ─────────────
  {
    key: 'bjj_belt', name: 'Belt rank', unit: 'level', inputKind: 'number', better: 'higher',
    protocol:
      'Recorded as a specialization milestone (belt + stripes). Informs Technical Mastery only. A belt is never converted into strength or any physical attribute.',
    indicators: [{ key: 'bjj.technical_mastery' }],
    standardized: false,
    // level: white 0 · blue 1 · purple 2 · brown 3 (+0.2 a stripe) · black 4 (+0.1 a degree, to 4.6)
    // · coral 4.7 / 4.8 · red 4.9 / 5.0. Youth belts sit between 0 and 1 (config/disciplines.ts).
    anchors: [[0, 15], [1, 40], [2, 60], [3, 78], [4, 92], [4.6, 96], [5, 99]],
    bounds: { min: 0, max: 5 }, selfReportCap: 80, selfReportMode: 'scale', disciplineKey: 'bjj', retestDays: 180,
  },
  rating('bjj_grappling', 'Live grappling rating', 'bjj.grappling', 'bjj',
    'How you fare in live rolls against partners of similar size and experience (1–10).'),
  rating('bjj_takedowns', 'Takedown rating', 'bjj.takedown_ability', 'bjj',
    'Standing exchanges: entries, finishes and takedown defence against resisting partners (1–10).'),
  rating('bjj_positional_control', 'Positional control rating', 'bjj.positional_control', 'bjj',
    'Holding and advancing dominant positions, and escaping bad ones (1–10).'),
  rating('bjj_submissions', 'Submission rating', 'bjj.submission_ability', 'bjj',
    'Finishing rate and submission defence in live rounds (1–10).'),
  rating('bjj_fight_iq', 'Fight IQ rating', 'bjj.fight_iq', 'bjj',
    'Strategy, timing, energy management and adapting mid-round (1–10).'),

  // ───────────── Striking arts ─────────────
  rating('striking_technique', 'Striking technique rating', 'striking.technique', 'striking',
    'Mechanics, combinations and defence on pads and in controlled sparring (1–10).'),
  rating('striking_ring_iq', 'Ring IQ rating', 'striking.ring_iq', 'striking',
    'Distance management, feints, reading and countering opponents (1–10).'),

  // ───────────── Judo, wrestling, karate (A11) ─────────────
  {
    key: 'judo_belt', name: 'Judo grade', unit: 'level', inputKind: 'number', better: 'higher',
    protocol: 'Recorded as a specialization milestone. Informs Technical Mastery only. A grade is never converted into any physical attribute.',
    indicators: [{ key: 'judo.technical_mastery' }],
    standardized: false,
    // Black belt is 6 (1st dan), +0.1 a dan above it.
    anchors: [[0, 15], [1, 28], [2, 38], [3, 48], [4, 58], [5, 70], [6, 90], [6.9, 97]],
    bounds: { min: 0, max: 7 }, selfReportCap: 80, selfReportMode: 'scale', disciplineKey: 'judo', retestDays: 180,
  },
  rating('judo_throws', 'Throwing rating', 'judo.throws', 'judo', 'How often you throw partners of similar size and grade in randori (1–10).'),
  rating('judo_grips', 'Grip fighting rating', 'judo.grip_fighting', 'judo', 'Winning your grips and denying theirs (1–10).'),
  rating('judo_newaza', 'Newaza rating', 'judo.newaza', 'judo', 'Pins, turnovers, chokes and armlocks on the ground (1–10).'),
  rating('judo_fight_iq', 'Fight IQ rating', 'judo.fight_iq', 'judo', 'Tactics, penalties, scoring and pacing a contest (1–10).'),
  rating('wrestling_takedowns', 'Takedown rating', 'wrestling.takedowns', 'wrestling', 'Shots, finishes and sprawls against resisting partners (1–10).'),
  rating('wrestling_mat_control', 'Mat control rating', 'wrestling.mat_control', 'wrestling', 'Riding, turning and escaping on the mat (1–10).'),
  rating('wrestling_hand_fighting', 'Hand fighting rating', 'wrestling.hand_fighting', 'wrestling', 'Ties, pummelling and controlling position on the feet (1–10).'),
  {
    key: 'karate_belt', name: 'Karate grade', unit: 'level', inputKind: 'number', better: 'higher',
    protocol: 'Recorded as a specialization milestone. Informs Technical Mastery only. A grade is never converted into any physical attribute.',
    indicators: [{ key: 'karate.technical_mastery' }],
    standardized: false,
    // Black belt is 7 (1st dan), +0.1 a dan above it.
    anchors: [[0, 15], [1, 25], [2, 34], [3, 43], [4, 52], [5, 61], [6, 72], [7, 90], [7.9, 97]],
    bounds: { min: 0, max: 8 }, selfReportCap: 80, selfReportMode: 'scale', disciplineKey: 'karate', retestDays: 180,
  },
  rating('karate_kumite', 'Kumite rating', 'karate.kumite', 'karate', 'Distance, timing and scoring in controlled sparring (1–10).'),
  rating('karate_kata', 'Kata rating', 'karate.kata', 'karate', 'Precision, power and rhythm in your current kata (1–10).'),

  // ───────────── Adaptive / seated alternatives (A14) ─────────────
  // Same indicators as the standing tests they stand in for, so a wheelchair
  // user or amputee can evidence the same attributes. Anchors are PLACEHOLDERS
  // pending review with para-sport coaches.
  {
    key: 'push_6min', name: '6-minute push', unit: 'm', inputKind: 'number', better: 'higher',
    protocol: 'Everyday or sports wheelchair on a flat, measured loop. Push as far as you can in 6 minutes at a steady hard effort. Record metres.',
    indicators: [{ key: 'core.endurance.aerobic' }],
    standardized: true,
    anchors: [[300, 10], [500, 25], [700, 42], [900, 58], [1100, 72], [1300, 84], [1600, 96]],
    bounds: { min: 50, max: 2500 }, suspiciousBeyond: 2000, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'arm_crank_6min', name: '6-minute arm crank', unit: 'm', inputKind: 'number', better: 'higher',
    protocol: 'Arm-crank ergometer or handbike on a trainer, moderate resistance. Record the distance shown after 6 minutes at a steady hard effort.',
    indicators: [{ key: 'core.endurance.aerobic' }, { key: 'core.endurance.muscular', weight: 0.5 }],
    standardized: true,
    anchors: [[400, 10], [700, 25], [1000, 42], [1300, 58], [1600, 72], [1900, 84], [2400, 96]],
    bounds: { min: 50, max: 4000 }, suspiciousBeyond: 3200, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'wheelchair_sprint_20m', name: '20 m wheelchair sprint', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'From a standstill, sprint 20 m on a flat hard surface. Best of three, two minutes apart.',
    indicators: [{ key: 'core.speed.acceleration' }, { key: 'core.explosiveness.power', weight: 0.4 }],
    standardized: true,
    anchors: [[14, 10], [11, 25], [9, 42], [7.5, 58], [6.5, 72], [5.8, 84], [5, 96]],
    bounds: { min: 3.5, max: 40 }, suspiciousBeyond: 4.6, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'seated_med_ball_throw', name: 'Seated medicine-ball chest throw (3 kg)', unit: 'm', inputKind: 'number', better: 'higher',
    protocol: 'Seated upright, back against a wall or chair back, 3 kg ball at the chest. Throw as far as you can. Best of three, measured to where it lands.',
    indicators: [{ key: 'core.explosiveness.power' }],
    standardized: true,
    anchors: [[1.5, 10], [2.5, 25], [3.3, 42], [4, 58], [4.7, 72], [5.4, 84], [6.4, 96]],
    femaleFactor: 0.72, bounds: { min: 0.3, max: 12 }, suspiciousBeyond: 8.5, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'back_scratch', name: 'Back scratch (shoulder reach)', unit: 'cm', inputKind: 'number', better: 'higher',
    protocol: 'One hand over the shoulder, the other up the back; reach the fingertips toward each other. Record the overlap in cm (negative for a gap). Best side.',
    indicators: [{ key: 'core.mobility.shoulders' }],
    standardized: true,
    anchors: [[-30, 5], [-20, 18], [-10, 35], [0, 52], [5, 65], [10, 78], [16, 92]],
    bounds: { min: -60, max: 30 }, selfReportCap: 75, retestDays: 21,
  },
  {
    key: 'seated_balance_reach', name: 'Seated forward reach', unit: 'cm', inputKind: 'number', better: 'higher',
    protocol: 'Seated without back support, arm raised to shoulder height. Reach forward as far as you can without losing balance; record cm travelled by the fingertips.',
    indicators: [{ key: 'core.coordination.balance' }],
    standardized: true,
    anchors: [[5, 10], [12, 25], [20, 42], [28, 58], [35, 72], [42, 84], [50, 96]],
    bounds: { min: 0, max: 90 }, selfReportCap: 75, retestDays: 21,
  },

  // ───────────── Hybrid / general fitness ─────────────
  {
    key: 'row_2k', name: '2 km row', unit: 'sec', inputKind: 'duration', better: 'lower',
    protocol: 'Indoor rower, damper 3–5, maximal 2000 m.',
    indicators: [{ key: 'hybrid.work_capacity' }, { key: 'core.endurance.anaerobic', weight: 0.6 }],
    standardized: true,
    anchors: [[600, 10], [510, 30], [465, 45], [435, 58], [410, 70], [390, 80], [370, 90], [350, 97]],
    femaleFactor: 1.12, bounds: { min: 330, max: 1200 }, suspiciousBeyond: 345, selfReportCap: 75, retestDays: 28,
  },
  {
    key: 'burpees_5min', name: 'Burpees in 5 minutes', unit: 'reps', inputKind: 'number', better: 'higher',
    protocol: 'Chest to floor, jump and clap overhead. Count the reps completed in five minutes.',
    indicators: [{ key: 'hybrid.work_capacity' }, { key: 'core.endurance.muscular', weight: 0.6 }],
    standardized: true,
    anchors: [[20, 10], [35, 28], [50, 45], [65, 60], [80, 74], [95, 86], [110, 95]],
    femaleFactor: 0.88, bounds: { min: 0, max: 200 }, suspiciousBeyond: 125, selfReportCap: 75, retestDays: 21,
  },
];

const BY_KEY = new Map(ASSESSMENT_TYPES.map((t) => [t.key, t]));

export function getAssessmentType(key: string): AssessmentTypeDef | undefined {
  return BY_KEY.get(key);
}

/** Assessment types that inform a given indicator. */
export function assessmentTypesForIndicator(indicatorKey: string): AssessmentTypeDef[] {
  return ASSESSMENT_TYPES.filter((t) => t.indicators.some((i) => i.key === indicatorKey));
}
