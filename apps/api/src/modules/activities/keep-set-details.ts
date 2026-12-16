import type { StrengthSet } from '@ascensis/engine';

const DETAILS = ['distanceM', 'calories', 'style', 'tempo', 'percent1rm', 'heightCm', 'complex'] as const;
type Details = Pick<StrengthSet, (typeof DETAILS)[number]>;

/**
 * An app from before these fields sends a set without any of them, which must
 * not erase them. Current apps always send every one, null when empty.
 * A set is matched to the stored one with the same exercise and numbers; a
 * distance or calorie set that no longer matches falls back to the same place
 * within its exercise, so editing it in an old app still saves.
 */
export function keepSetDetails(incoming: readonly StrengthSet[], stored: readonly (StrengthSet & Details)[]): StrengthSet[] {
  const used = new Set<number>();
  const seen = new Map<string, number>();
  const unaware = (s: StrengthSet) => DETAILS.every((k) => s[k] === undefined);
  const same = (a: StrengthSet, b: StrengthSet) => a.exerciseKey === b.exerciseKey && a.reps === b.reps && (a.weightKg ?? 0) === (b.weightKg ?? 0) && (a.holdSec ?? 0) === (b.holdSec ?? 0) && !!a.isWarmup === !!b.isWarmup;
  const exact = incoming.map((s) => {
    if (!unaware(s)) return -1;
    const i = stored.findIndex((old, at) => !used.has(at) && same(s, old));
    if (i >= 0) used.add(i);
    return i;
  });
  return incoming.map((s, n) => {
    const nth = seen.get(s.exerciseKey) ?? 0;
    seen.set(s.exerciseKey, nth + 1);
    if (!unaware(s)) return s;
    let old = stored[exact[n]!];
    if (!old) {
      const place = stored.map((o, at) => ({ o, at })).filter((x) => x.o.exerciseKey === s.exerciseKey)[nth];
      if (place && !used.has(place.at) && (place.o.distanceM || place.o.calories)) {
        used.add(place.at);
        old = place.o;
      }
    }
    return old ? { ...s, ...Object.fromEntries(DETAILS.map((k) => [k, old[k] ?? null])) } : s;
  });
}

/**
 * An app that does not know about WOD sets sends them back as ordinary ones
 * (without any detail field). Drop one for each, so they are not stored twice.
 */
export function withoutEchoed(incoming: readonly StrengthSet[], fromWod: readonly StrengthSet[]): StrengthSet[] {
  const left = [...fromWod];
  return incoming.filter((s) => {
    if (!DETAILS.every((k) => s[k] === undefined)) return true;
    const i = left.findIndex((w) => w.exerciseKey === s.exerciseKey && w.reps === s.reps && (w.weightKg ?? 0) === (s.weightKg ?? 0));
    if (i < 0) return true;
    left.splice(i, 1);
    return false;
  });
}
