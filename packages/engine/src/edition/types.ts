/** The two products built from this codebase. Same rules; different words. */
export type Edition = 'fantasy' | 'reality';

export const EDITIONS: readonly Edition[] = ['fantasy', 'reality'];

type Text<F extends string> = Partial<Record<F, string>>;

/** Display text that replaces the fantasy wording of keyed catalogue entries. */
export interface EditionText {
  ranks: Record<string, Text<'name' | 'epithet' | 'lore'>>;
  brackets: Record<string, Text<'name'>>;
  races: Record<string, Text<'name' | 'aspect' | 'tagline' | 'lore'>>;
  classes: Record<string, Text<'name' | 'archetype' | 'tagline' | 'lore'>>;
  quests: Record<string, Text<'title' | 'description' | 'lore'>>;
  achievements: Record<string, Text<'title' | 'description'>>;
}

/** Sentences produced by the engine and the API that mention the setting. */
export interface EditionCopy {
  formUnreachable: string;
  reattuneCooldown: (days: number) => string;
  loreStage: (stage: number) => string;
  rivalryPlaces: readonly string[];
  rivalryNarrative: (a: string, b: string, metric: string, days: number, place: string) => string;
  heroesNotice: string;
}
