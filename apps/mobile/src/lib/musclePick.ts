import { MAX_CUSTOM_MUSCLES, MAX_CUSTOM_SECONDARY_MUSCLES, type Muscle } from '@ascensis/engine';

/** What an athlete picked for a custom exercise: the muscles it mainly works, and the ones that help. */
export interface MusclePick {
  primary: Muscle[];
  secondary: Muscle[];
}

export const emptyPick = (): MusclePick => ({ primary: [], secondary: [] });

export type MuscleRole = 'primary' | 'secondary' | null;

export const roleOf = (pick: MusclePick, k: Muscle): MuscleRole => (pick.primary.includes(k) ? 'primary' : pick.secondary.includes(k) ? 'secondary' : null);

/**
 * One tap on a muscle: off, then main, then helping, then off again. A full
 * list is skipped (a muscle goes to helping when main is full, and straight
 * off when helping is full), so a tap never does nothing unless both are full.
 */
export function cycleMuscle(pick: MusclePick, k: Muscle): MusclePick {
  const without = { primary: pick.primary.filter((m) => m !== k), secondary: pick.secondary.filter((m) => m !== k) };
  const role = roleOf(pick, k);
  const mainRoom = pick.primary.length < MAX_CUSTOM_MUSCLES;
  const helpRoom = pick.secondary.length < MAX_CUSTOM_SECONDARY_MUSCLES;
  if (role === null) {
    if (mainRoom) return { ...without, primary: [...without.primary, k] };
    if (helpRoom) return { ...without, secondary: [...without.secondary, k] };
    return pick;
  }
  if (role === 'primary') return helpRoom ? { ...without, secondary: [...without.secondary, k] } : without;
  return without;
}

/** True when a tap on this muscle would change nothing. */
export const isStuck = (pick: MusclePick, k: Muscle): boolean => cycleMuscle(pick, k) === pick;
