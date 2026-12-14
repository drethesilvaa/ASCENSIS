/**
 * Display-only grouping of the discipline catalogue, for scanning the editor.
 * It never changes a discipline's identity, power or leaderboard.
 */
export interface DisciplineFamily { key: string; title: string; disciplines: readonly string[] }

export const DISCIPLINE_FAMILIES: readonly DisciplineFamily[] = [
  { key: 'combat', title: 'Combat', disciplines: ['bjj', 'judo', 'wrestling', 'karate', 'striking'] },
  { key: 'endurance', title: 'Endurance', disciplines: ['running', 'cycling', 'swimming'] },
  { key: 'strength', title: 'Strength and conditioning', disciplines: ['strength', 'crossfit', 'hybrid'] },
  { key: 'team', title: 'Team sports', disciplines: ['football', 'basketball'] },
  { key: 'racket', title: 'Racket sports', disciplines: ['racket'] },
];

/** Families in order, with any discipline not listed above under "Other", so a new one is never hidden. */
export function groupDisciplines<D extends { key: string }>(all: readonly D[]): { key: string; title: string; items: D[] }[] {
  const listed = new Set(DISCIPLINE_FAMILIES.flatMap((f) => f.disciplines));
  const groups = DISCIPLINE_FAMILIES.map((f) => ({ key: f.key, title: f.title, items: f.disciplines.map((k) => all.find((d) => d.key === k)).filter((d): d is D => !!d) }));
  const rest = all.filter((d) => !listed.has(d.key));
  if (rest.length) groups.push({ key: 'other', title: 'Other', items: rest });
  return groups.filter((g) => g.items.length > 0);
}
