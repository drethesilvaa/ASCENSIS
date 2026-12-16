/**
 * Named CrossFit benchmarks with their Rx prescription (men's / women's loads
 * in kg), so an athlete can pick one instead of typing it.
 */
import type { WodBlock, WodFormat } from '../activities/wod.js';

export interface WodBenchmark {
  /** Matches BENCHMARK_WODS once lower-cased, so it earns records. */
  name: string;
  format: WodFormat;
  /** AMRAP and EMOM length. */
  timeCapSec?: number;
  /** The prescription in one line. */
  scheme: string;
  blocks: WodBlock[];
}

/** The women's Rx load for each of the men's loads above, in kg. */
const WOMEN_KG: Record<number, number> = { 9: 6, 24: 16, 43: 30, 61: 43, 70: 47, 102: 70 };

/** The prescription with the loads for this athlete's division. */
export const benchmarkBlocks = (benchmark: WodBenchmark, sex: string | null | undefined): WodBlock[] =>
  benchmark.blocks.map((block) => (sex === 'female' && block.weightKg ? { ...block, weightKg: WOMEN_KG[block.weightKg] ?? block.weightKg } : { ...block }));

const rounds = (n: number, ...blocks: WodBlock[]): WodBlock[] => Array.from({ length: n }, () => blocks).flat();

const st = (name: string, reps: number, weightKg?: number, exerciseKey?: string): WodBlock => ({ kind: 'station', name, reps, ...(weightKg ? { weightKg } : {}), ...(exerciseKey ? { exerciseKey } : {}) });
const run = (distanceM: number): WodBlock => ({ kind: 'run', distanceM });
const ladder = (reps: number[], ...moves: [string, number?, string?][]): WodBlock[] => reps.flatMap((r) => moves.map(([n, kg, key]) => st(n, r, kg, key)));

export const WOD_BENCHMARKS: readonly WodBenchmark[] = [
  { name: 'Fran', format: 'for_time', scheme: '21-15-9: thrusters 43/30 kg, pull-ups', blocks: ladder([21, 15, 9], ['Thruster', 43, 'thruster'], ['Pull-up', undefined, 'pull_up']) },
  { name: 'Grace', format: 'for_time', scheme: '30 clean & jerks 61/43 kg', blocks: [st('Clean & jerk', 30, 61, 'clean_and_jerk')] },
  { name: 'Isabel', format: 'for_time', scheme: '30 snatches 61/43 kg', blocks: [st('Snatch', 30, 61, 'snatch')] },
  { name: 'Cindy', format: 'amrap', timeCapSec: 1200, scheme: '20 min: 5 pull-ups, 10 push-ups, 15 air squats', blocks: [st('Pull-up', 5, undefined, 'pull_up'), st('Push-up', 10, undefined, 'push_up'), st('Air squat', 15, undefined, 'air_squat')] },
  { name: 'Chelsea', format: 'emom', timeCapSec: 1800, scheme: 'Every minute for 30: 5 pull-ups, 10 push-ups, 15 air squats', blocks: [st('Pull-up', 5, undefined, 'pull_up'), st('Push-up', 10, undefined, 'push_up'), st('Air squat', 15, undefined, 'air_squat')] },
  { name: 'Mary', format: 'amrap', timeCapSec: 1200, scheme: '20 min: 5 handstand push-ups, 10 pistols, 15 pull-ups', blocks: [st('Handstand push-up', 5, undefined, 'handstand_push_up'), st('Pistol squat', 10, undefined, 'pistol_squat'), st('Pull-up', 15, undefined, 'pull_up')] },
  { name: 'Annie', format: 'for_time', scheme: '50-40-30-20-10: double-unders, sit-ups', blocks: ladder([50, 40, 30, 20, 10], ['Double-under', undefined, 'double_under'], ['Sit-up', undefined, 'sit_up']) },
  { name: 'Angie', format: 'for_time', scheme: '100 pull-ups, push-ups, sit-ups, air squats', blocks: [st('Pull-up', 100, undefined, 'pull_up'), st('Push-up', 100, undefined, 'push_up'), st('Sit-up', 100, undefined, 'sit_up'), st('Air squat', 100, undefined, 'air_squat')] },
  { name: 'Diane', format: 'for_time', scheme: '21-15-9: deadlifts 102/70 kg, handstand push-ups', blocks: ladder([21, 15, 9], ['Deadlift', 102, 'deadlift'], ['Handstand push-up', undefined, 'handstand_push_up']) },
  { name: 'Elizabeth', format: 'for_time', scheme: '21-15-9: cleans 61/43 kg, ring dips', blocks: ladder([21, 15, 9], ['Clean', 61, 'clean'], ['Ring dip', undefined, 'ring_dip']) },
  { name: 'Helen', format: 'for_time', scheme: '3 rounds: 400 m run, 21 kettlebell swings 24/16 kg, 12 pull-ups', blocks: rounds(3, run(400), st('Kettlebell swing', 21, 24, 'kettlebell_swing'), st('Pull-up', 12, undefined, 'pull_up')) },
  { name: 'Karen', format: 'for_time', scheme: '150 wall balls 9/6 kg', blocks: [st('Wall ball', 150, 9, 'wall_ball')] },
  { name: 'Nancy', format: 'for_time', scheme: '5 rounds: 400 m run, 15 overhead squats 43/30 kg', blocks: rounds(5, run(400), st('Overhead squat', 15, 43, 'overhead_squat')) },
  { name: 'Kelly', format: 'for_time', scheme: '5 rounds: 400 m run, 30 box jumps, 30 wall balls 9/6 kg', blocks: rounds(5, run(400), st('Box jump', 30, undefined, 'box_jump'), st('Wall ball', 30, 9, 'wall_ball')) },
  { name: 'DT', format: 'for_time', scheme: '5 rounds: 12 deadlifts, 9 hang power cleans, 6 push jerks, 70/47 kg', blocks: rounds(5, st('Deadlift', 12, 70, 'deadlift'), st('Hang power clean', 9, 70, 'hang_power_clean'), st('Push jerk', 6, 70, 'push_jerk')) },
  { name: 'Murph', format: 'for_time', scheme: '1.6 km run, 100 pull-ups, 200 push-ups, 300 air squats, 1.6 km run', blocks: [run(1600), st('Pull-up', 100, undefined, 'pull_up'), st('Push-up', 200, undefined, 'push_up'), st('Air squat', 300, undefined, 'air_squat'), run(1600)] },
];

/**
 * Beyond these a benchmark result is held for review: faster than, or more
 * rounds or reps than, the best athletes manage. Keyed by `benchmarkName`.
 * Set generously for Rx; a scaled result gets twice the room.
 */
export const WOD_PLAUSIBLE = {
  minSec: { fran: 100, grace: 45, isabel: 45, karen: 210, annie: 200, angie: 420, diane: 60, elizabeth: 100, helen: 360, nancy: 420, kelly: 900, dt: 150, murph: 1800 } as Record<string, number>,
  /** Any other benchmark for time. */
  defaultMinSec: 45,
  maxRounds: { cindy: 45, mary: 35 } as Record<string, number>,
  defaultMaxRounds: 60,
  maxReps: { chelsea: 900 } as Record<string, number>,
  defaultMaxReps: 2000,
  maxLoadKg: 350,
  /** The WOD's time may pass the session's by this much (rounding). */
  timeSlackSec: 60,
} as const;
