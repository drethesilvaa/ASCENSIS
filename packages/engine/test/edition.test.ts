import { afterEach, describe, expect, it } from 'vitest';
import {
  CLASSES, DEFAULT_ACHIEVEMENTS, DEFAULT_HEROES, DEFAULT_LORE, DEFAULT_QUESTS, DEFAULT_UNIVERSES, RACES, RANK_BRACKETS, RANKS,
  editionContent, editionCopy, getClass, getEdition, getRace, getRank, setEdition,
} from '../src/index.js';
import { REALITY_HEROES, REALITY_LORE, REALITY_TEXT, REALITY_UNIVERSES } from '../src/edition/reality.js';

describe('editions', () => {
  afterEach(() => setEdition('fantasy'));

  it('defaults to fantasy, and unknown values fall back to it', () => {
    expect(getEdition()).toBe('fantasy');
    expect(setEdition('nonsense')).toBe('fantasy');
    expect(getRank('dormant')?.name).toBe('Dormant');
  });

  it('reality renames catalogue entries without touching keys or rules', () => {
    const before = RANKS.map((r) => ({ key: r.key, tier: r.tier, requirements: r.requirements }));
    setEdition('reality');
    expect(getRank('dormant')?.name).toBe('Beginner');
    expect(getRank('apex_ascendant')?.name).toBe('World Class');
    expect(getRace('wakened')?.name).toBe('Trained Athlete');
    expect(getClass('vanguard')?.name).toBe('Powerhouse');
    expect(RANKS.map((r) => ({ key: r.key, tier: r.tier, requirements: r.requirements }))).toEqual(before);
    expect(editionCopy().heroesNotice).toMatch(/archetypes/);
  });

  it('switching back restores every fantasy word', () => {
    const snapshot = JSON.stringify([RANKS, RANK_BRACKETS, RACES, CLASSES, DEFAULT_QUESTS, DEFAULT_ACHIEVEMENTS]);
    setEdition('reality');
    setEdition('fantasy');
    expect(JSON.stringify([RANKS, RANK_BRACKETS, RACES, CLASSES, DEFAULT_QUESTS, DEFAULT_ACHIEVEMENTS])).toBe(snapshot);
  });

  it('every reality overlay names a real entry', () => {
    const keys = (list: readonly { key: string }[]) => new Set(list.map((e) => e.key));
    const catalogues = { ranks: RANKS, brackets: RANK_BRACKETS, races: RACES, classes: CLASSES, quests: DEFAULT_QUESTS, achievements: DEFAULT_ACHIEVEMENTS };
    for (const [kind, list] of Object.entries(catalogues)) {
      const known = keys(list);
      for (const key of Object.keys(REALITY_TEXT[kind as keyof typeof REALITY_TEXT])) expect(known.has(key), `${kind}.${key}`).toBe(true);
    }
    // Ranks, brackets, races and classes are renamed in full.
    for (const kind of ['ranks', 'brackets', 'races', 'classes'] as const) {
      expect(Object.keys(REALITY_TEXT[kind]).sort()).toEqual([...keys(catalogues[kind])].sort());
    }
  });

  it('reality seed content keeps the same keys and references valid catalogue entries', () => {
    // Reality keeps every fantasy hero key and adds the club-level benchmark.
    expect(REALITY_HEROES.filter((h) => h.tier !== 'club').map((h) => h.key)).toEqual(DEFAULT_HEROES.map((h) => h.key));
    expect(REALITY_UNIVERSES.map((u) => u.key)).toEqual(DEFAULT_UNIVERSES.map((u) => u.key));
    expect(REALITY_LORE.map((l) => l.key)).toEqual(DEFAULT_LORE.map((l) => l.key));
    for (const h of REALITY_HEROES) {
      expect(getRace(h.raceKey)).toBeDefined();
      expect(getClass(h.classKey)).toBeDefined();
      expect(getRank(h.rankKey)).toBeDefined();
    }
    setEdition('reality');
    expect(editionContent().heroes).toBe(REALITY_HEROES);
  });

  it('no fantasy setting words survive in reality text', () => {
    setEdition('reality');
    const { heroes, universes, lore } = editionContent();
    // Only what people read: keys, conditions and cosmetic trait codes are identifiers, not text.
    const hidden = new Set(['key', 'raceKey', 'classKey', 'rankKey', 'minRankKey', 'disciplineKey', 'condition', 'traits', 'objective']);
    const text = JSON.stringify([RANKS, RANK_BRACKETS, RACES, CLASSES, DEFAULT_QUESTS, DEFAULT_ACHIEVEMENTS, heroes, universes, lore, editionCopy().rivalryPlaces], (k, v: unknown) => (hidden.has(k) ? undefined : v));
    for (const word of ['Lume', 'Ilvaren', 'Concord', 'Warden', 'Spire', 'Vael', 'Wakened', 'attune']) expect(text, word).not.toContain(word);
  });
});
