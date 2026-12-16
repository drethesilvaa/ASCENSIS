import type { ClassAffinity, EvolutionPathStep } from '@ascensis/engine';

/**
 * What a free account sees of the class list: every class with its name and score, but the full
 * path (drivers and requirement) only for the current class, the ones already unlocked and the
 * closest locked one. The rest are flagged `locked: 'pro'`. Mirrors the app's own ordering.
 */
export function trimClassesForFree<T extends ClassAffinity>(classes: T[], currentKey: string | null): (T & { locked?: 'pro'; measured?: boolean; unlockAffinity?: number })[] {
  const threshold = (c: ClassAffinity) => c.requirement?.unlockAffinity ?? 0;
  const closeness = (c: ClassAffinity) => (threshold(c) > 0 ? c.affinity / threshold(c) : c.affinity / 100);
  const next = classes
    .filter((c) => c.classKey !== currentKey && !c.unlocked)
    .reduce<T | null>((best, c) => (!best || closeness(c) > closeness(best) ? c : best), null);
  return classes.map((c) =>
    c.classKey === currentKey || c.unlocked || c === next ? c : {
      ...c,
      drivers: [],
      requirement: undefined,
      locked: 'pro' as const,
      // Enough for the row to show its score honestly, without the path itself.
      measured: c.drivers.some((d) => d.assessed !== false),
      unlockAffinity: c.requirement?.unlockAffinity,
    },
  );
}

/** A free account sees the profiles it can take from where it is now; the rest of the tree is Pro. */
export function trimEvolutionPathForFree<T extends EvolutionPathStep>(path: T[]): T[] {
  return path.filter((p) => p.reachable);
}

/**
 * Profile history for a free account: what is still current (profile, class, ranks held) plus
 * anything from the last `since` days. Older, finished entries are Pro.
 */
export function trimCharacterHistoryForFree<E extends { createdAt: Date }, R extends { achievedAt: Date; revokedAt: Date | null }, C extends { selectedAt: Date; endedAt: Date | null }>(
  history: { evolutions: E[]; ranks: R[]; classes: C[] },
  since: Date,
): { evolutions: E[]; ranks: R[]; classes: C[] } {
  const last = history.evolutions.at(-1);
  return {
    evolutions: history.evolutions.filter((e) => e === last || e.createdAt >= since),
    ranks: history.ranks.filter((r) => !r.revokedAt || r.achievedAt >= since || r.revokedAt >= since),
    classes: history.classes.filter((c) => !c.endedAt || c.selectedAt >= since || c.endedAt >= since),
  };
}
