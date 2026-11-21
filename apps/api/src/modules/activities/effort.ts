/**
 * Per-set effort. The app asks for effort on a 0–100 scale; the engine and the
 * database keep RPE on 1–10 (`ActivitySet.rpe`). These helpers are the only
 * place the two scales meet.
 *
 * effort 0–100 → rpe = effort / 10, never below 1 (the engine's floor), one decimal.
 * rpe 1–10     → effort = rpe × 10, rounded.
 *
 * So 10–100 round-trips exactly; 0–9 is stored as RPE 1 and reads back as 10.
 */
export const effortToRpe = (effort: number): number => Math.min(10, Math.max(1, Math.round(effort) / 10));

export const rpeToEffort = (rpe: number | null | undefined): number | null => (rpe == null ? null : Math.round(rpe * 10));

/** Adds `effort` (0–100) next to the stored `rpe` on each set, for responses. */
export const withEffort = <S extends { rpe: number | null }>(sets: S[]): (S & { effort: number | null })[] => sets.map((s) => ({ ...s, effort: rpeToEffort(s.rpe) }));
