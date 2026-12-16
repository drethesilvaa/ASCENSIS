/**
 * The sets a WOD's movements stand for, so they count toward volume and muscles.
 * They are what was prescribed, not a test: never a max, a record or evidence.
 */
import { EXERCISES, getExercise, type ExerciseDef } from '../config/exercises.js';
import { ACTIVITY_LIMITS } from '../config/activities.js';
import type { StrengthSet } from '../types.js';
import type { WodBlock, WodResult } from './wod.js';

function exerciseFor(block: WodBlock): ExerciseDef | undefined {
  if (block.kind === 'run') return getExercise('run');
  if (block.exerciseKey) return getExercise(block.exerciseKey);
  const name = (block.name ?? '').trim().toLowerCase();
  if (!name) return undefined;
  const is = (n: string) => n === name || `${n}s` === name;
  return EXERCISES.find((e) => is(e.name.toLowerCase()) || (e.aliases ?? []).some((a) => is(a.toLowerCase())));
}

/** How many times the blocks were done. 0 when the score does not say. */
function timesThrough(wod: WodResult, rounds: number | null | undefined): number {
  const done = Math.floor(rounds ?? 0);
  switch (wod.format) {
    // A capped attempt stopped somewhere unknown.
    case 'for_time': return wod.capped ? 0 : 1;
    case 'other': return 1;
    case 'max_load': return 0;
    default: return done;
  }
}

/** Movements already logged as sets (`logged`) are left out, so nothing counts twice. */
export function wodSets(wod: WodResult | null | undefined, rounds: number | null | undefined, logged: readonly { exerciseKey: string }[] = []): StrengthSet[] {
  if (!wod?.blocks?.length) return [];
  const done = new Set(logged.map((s) => s.exerciseKey));
  const once: StrengthSet[] = [];
  for (const block of wod.blocks) {
    const exercise = exerciseFor(block);
    if (!exercise || done.has(exercise.key)) continue;
    const set: StrengthSet = { exerciseKey: exercise.key, reps: block.reps ?? 0, weightKg: block.weightKg ?? 0, fromWod: true };
    if (exercise.mode === 'cardio') {
      if (!block.distanceM && !block.calories) continue;
      Object.assign(set, { reps: 1, weightKg: 0, distanceM: block.distanceM ?? null, calories: block.calories ?? null });
    } else if (exercise.mode === 'hold') {
      if (!block.durationSec) continue;
      Object.assign(set, { reps: 1, holdSec: block.durationSec });
    } else if (exercise.carry && block.distanceM) {
      Object.assign(set, { reps: block.reps || 1, distanceM: block.distanceM });
    } else if (!block.reps) continue;
    once.push(set);
  }
  const room = Math.max(0, ACTIVITY_LIMITS.maxSetsPerSession - logged.length);
  const out: StrengthSet[] = [];
  for (let i = 0; i < timesThrough(wod, rounds) && once.length && out.length < room; i++) out.push(...once.map((s) => ({ ...s })));
  return out.slice(0, room);
}
