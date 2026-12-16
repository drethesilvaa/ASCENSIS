/**
 * A WOD's score: the format, whether it was done as prescribed, and what was
 * reached. The time is the session's duration and full rounds are
 * `metrics.rounds`; this holds the rest.
 */
import { BENCHMARK_WODS } from '../content/signature.js';

export const WOD_FORMATS = ['for_time', 'amrap', 'emom', 'tabata', 'intervals', 'max_load', 'other'] as const;
export type WodFormat = (typeof WOD_FORMATS)[number];
export const WOD_DIVISIONS = ['rx_plus', 'rx', 'scaled'] as const;
export type WodDivision = (typeof WOD_DIVISIONS)[number];

export interface WodResult {
  format: WodFormat;
  /** Not chosen = no benchmark record: an unknown scaling cannot be compared. */
  division?: WodDivision | null;
  /** For time: the cap ran out before the work did. */
  capped?: boolean | null;
  /** AMRAP: reps into the unfinished round. */
  extraReps?: number | null;
  /** Reps completed: a capped WOD, EMOM, Tabata, intervals. */
  totalReps?: number | null;
  /** Max load. */
  loadKg?: number | null;
  /** What was changed ("banded pull-ups", "30 kg"). */
  scalingNote?: string | null;
  /** The WOD's own time. Without it there is no time record: a session may include warm-up and lifting. */
  timeSec?: number | null;
  /** What was prescribed: runs and stations. */
  blocks?: WodBlock[] | null;
}

/** The same shape as a coach's hybrid block. */
export interface WodBlock {
  kind: 'run' | 'station';
  name?: string;
  exerciseKey?: string;
  reps?: number;
  weightKg?: number;
  distanceM?: number;
  durationSec?: number;
  calories?: number;
}

export const WOD_LIMITS = { extraRepsMax: 999, totalRepsMax: 100_000, loadKgMax: 1000, noteMax: 120, roundsMax: 500, timeSecMax: 4 * 3600, blocksMax: 30 } as const;

/** Session types that are logged as a WOD. */
export const WOD_SCORE_TYPES: readonly string[] = ['wod', 'crossfit'];
export const hasWodScore = (typeKey: string): boolean => WOD_SCORE_TYPES.includes(typeKey);

const whole = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/** The score as stored: only the fields its format uses. Null when there is none. */
export function cleanWod(typeKey: string, input: WodResult | null | undefined): WodResult | null {
  if (!input) return null;
  if (!hasWodScore(typeKey)) throw new Error('This activity has no WOD score.');
  if (!WOD_FORMATS.includes(input.format)) throw new Error('Unknown WOD format.');
  const { format } = input;
  const out: WodResult = { format };
  if (input.division && WOD_DIVISIONS.includes(input.division)) out.division = input.division;
  if (format === 'for_time' && input.capped) out.capped = true;
  const extra = format === 'amrap' ? whole(input.extraReps, WOD_LIMITS.extraRepsMax) : null;
  if (extra !== null) out.extraReps = extra;
  const total = format === 'amrap' || format === 'max_load' || (format === 'for_time' && !out.capped) ? null : whole(input.totalReps, WOD_LIMITS.totalRepsMax);
  if (total !== null) out.totalReps = total;
  if (format === 'max_load' && typeof input.loadKg === 'number' && input.loadKg > 0 && input.loadKg <= WOD_LIMITS.loadKgMax) out.loadKg = input.loadKg;
  const note = input.scalingNote?.trim().slice(0, WOD_LIMITS.noteMax);
  if (note) out.scalingNote = note;
  const time = whole(input.timeSec, WOD_LIMITS.timeSecMax);
  if (time && format === 'for_time' && !out.capped) out.timeSec = time;
  if (input.blocks?.length) out.blocks = input.blocks.slice(0, WOD_LIMITS.blocksMax);
  return out;
}

/** The benchmark a WOD is named after ("Fran", "fran rx"), or null. "Murph half" is not Murph. */
export function benchmarkName(label: string | null | undefined): string | null {
  const name = (label ?? '').toLowerCase().replace(/\brx\+?|\bscaled\b/g, ' ').replace(/[^a-z]+/g, ' ').trim();
  return BENCHMARK_WODS.includes(name) ? name : null;
}

/** An AMRAP score as one comparable number: rounds, with the extra reps as thousandths. */
export const amrapValue = (rounds: number, extraReps: number): number => (rounds * 1000 + Math.min(extraReps, 999)) / 1000;

/** "18 + 5" for 18 rounds and 5 reps. */
export function formatAmrap(value: number): string {
  const thousandths = Math.round(value * 1000);
  const extra = thousandths % 1000;
  const rounds = (thousandths - extra) / 1000;
  return extra ? `${rounds} + ${extra}` : String(rounds);
}

const DIVISION_LABEL: Record<WodDivision, string> = { rx_plus: 'Rx+', rx: 'Rx', scaled: 'Scaled' };
const titleCase = (name: string) => (name === 'dt' ? 'DT' : name.replace(/\b[a-z]/g, (c) => c.toUpperCase()));

/** The personal record a benchmark WOD stands for, kept per format and division. */
export function wodRecord(label: string | null | undefined, wod: WodResult | null | undefined, rounds: number | null | undefined): { key: string; label: string; value: number; unit: string; better: 'higher' | 'lower' } | null {
  const name = benchmarkName(label);
  if (!name || !wod?.division) return null;
  const base = { key: `wod:${name.replace(/ /g, '_')}:${wod.division}:${wod.format}`, label: `${titleCase(name)} (${DIVISION_LABEL[wod.division]})` };
  // A capped attempt has no finishing time.
  if (wod.format === 'for_time') return !wod.capped && wod.timeSec ? { ...base, value: wod.timeSec, unit: 'sec', better: 'lower' } : null;
  if (wod.format === 'amrap') return rounds != null && (rounds > 0 || (wod.extraReps ?? 0) > 0) ? { ...base, value: amrapValue(rounds, wod.extraReps ?? 0), unit: 'rounds', better: 'higher' } : null;
  if (wod.format === 'max_load') return wod.loadKg ? { ...base, value: wod.loadKg, unit: 'kg', better: 'higher' } : null;
  return wod.totalReps ? { ...base, value: wod.totalReps, unit: 'reps', better: 'higher' } : null;
}
