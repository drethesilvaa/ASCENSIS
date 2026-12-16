type Sex = 'male' | 'female' | 'unspecified';

export interface BoardRecord { userId: string; key: string; label: string; value: number; unit: string; better: string }

/**
 * One table per benchmark key: each listed athlete's best, ranked (ties share
 * a position). The caller is included even when not listed to others.
 */
export function wodBoards(records: readonly BoardRecord[], shown: ReadonlySet<string>, callerId: string, size: number, sexOf: ReadonlyMap<string, Sex>) {
  const byKey = new Map<string, { category: Sex; label: string; unit: string; better: string; best: Map<string, number> }>();
  for (const r of records) {
    if (!shown.has(r.userId) && r.userId !== callerId) continue;
    // Rx loads differ by sex, so each has its own table.
    const category = sexOf.get(r.userId) ?? 'unspecified';
    const key = `${r.key}:${category}`;
    const board = byKey.get(key) ?? { category, label: r.label, unit: r.unit, better: r.better, best: new Map<string, number>() };
    const prev = board.best.get(r.userId);
    if (prev === undefined || (r.better === 'lower' ? r.value < prev : r.value > prev)) board.best.set(r.userId, r.value);
    byKey.set(key, board);
  }
  return [...byKey]
    .map(([key, { category, label, unit, better, best }]) => {
      const sorted = [...best].sort(([, a], [, b]) => (better === 'lower' ? a - b : b - a));
      const ranked = sorted.map(([userId, value]) => ({ userId, value, position: sorted.findIndex(([, v]) => v === value) + 1 }));
      return { key, category, label, unit, better, entries: ranked.filter((e) => e.position <= size || e.userId === callerId) };
    })
    .sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
}
