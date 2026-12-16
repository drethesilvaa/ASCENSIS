import type { WodResult } from '@ascensis/engine';

/** What "Repeat last session" copies from a WOD: the workout, never the result. */
export function repeatWod(metrics: { label?: string | null; rounds?: number | null; wod?: WodResult | null }) {
  const { wod } = metrics;
  return {
    label: metrics.label ?? '',
    // An AMRAP's rounds are its score; in the other formats they are part of the workout.
    rounds: wod?.format === 'amrap' ? null : metrics.rounds ?? null,
    wod: wod ? { format: wod.format, division: wod.division ?? null, blocks: wod.blocks ?? null, scalingNote: wod.scalingNote ?? null } : {},
  };
}
