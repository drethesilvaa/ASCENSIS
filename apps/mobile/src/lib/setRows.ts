/**
 * Pure helpers for the strength set list (SetsEditor): where a new set goes and
 * which row should take keyboard focus once it has mounted.
 */

/**
 * Inserts `next` right after the last set of the same exercise (sets of one
 * exercise stay together), or at the end for a new exercise. Returns the new
 * list and the index the new set landed at, so the editor can focus that row.
 */
export function insertSet<S extends { exerciseKey: string }>(sets: readonly S[], next: S): { sets: S[]; index: number } {
  const lastIndex = sets.map((s) => s.exerciseKey).lastIndexOf(next.exerciseKey);
  if (lastIndex === -1) return { sets: [...sets, next], index: sets.length };
  return { sets: [...sets.slice(0, lastIndex + 1), next, ...sets.slice(lastIndex + 1)], index: lastIndex + 1 };
}

/** A row that should take focus once it exists: set only by "add" actions, never on first render or a template fill. */
export type FocusRequest = {
  index: number;
  exerciseKey: string;
  /** Hold until the exercise sheet over the list has closed. */
  afterSheet?: boolean;
  /** Wait this long first (the sheet sliding away where its close is not reported). */
  delayMs?: number;
} | null;

/**
 * Whether a pending focus request can be served by the current list: the row is
 * there and still holds the exercise it was asked for. Otherwise keep waiting
 * (the parent has not re-rendered with the new set yet) or drop it (the row is gone).
 */
export function focusTarget<S extends { exerciseKey: string }>(request: FocusRequest, sets: readonly S[]): 'focus' | 'wait' | 'drop' {
  if (!request) return 'drop';
  const row = sets[request.index];
  if (row?.exerciseKey === request.exerciseKey) return 'focus';
  // No row there yet: the parent has not passed the new list down. Another set there: it was removed.
  return sets.length <= request.index ? 'wait' : 'drop';
}
