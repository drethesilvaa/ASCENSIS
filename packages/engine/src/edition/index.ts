/**
 * Editions: one codebase, two products.
 *
 * - `fantasy` — the world of Ilvaren: Lume, forms, the Concord.
 * - `reality` — the same game told in real-world sport terms.
 *
 * The edition is process-wide: each API deployment and each app build runs
 * exactly one. Call `setEdition` once at startup, before serving requests or
 * rendering. Keys never change between editions, so stored data, rules and
 * the API contract are identical; only display text and seeded content differ.
 */
import { DEFAULT_ACHIEVEMENTS } from '../content/achievements.js';
import { DEFAULT_QUESTS } from '../content/quests.js';
import { DEFAULT_HEROES, DEFAULT_LORE, DEFAULT_UNIVERSES } from '../content/world.js';
import { CLASSES } from '../config/classes.js';
import { RACES } from '../config/races.js';
import { RANK_BRACKETS, RANKS } from '../config/ranks.js';
import { REALITY_COPY, REALITY_HEROES, REALITY_LORE, REALITY_TEXT, REALITY_UNIVERSES } from './reality.js';
import { EDITIONS, type Edition, type EditionCopy, type EditionText } from './types.js';

export * from './types.js';

const FIELDS = {
  ranks: ['name', 'epithet', 'lore'],
  brackets: ['name'],
  races: ['name', 'aspect', 'tagline', 'lore'],
  classes: ['name', 'archetype', 'tagline', 'lore'],
  quests: ['title', 'description', 'lore'],
  achievements: ['title', 'description'],
} as const satisfies Record<keyof EditionText, readonly string[]>;

type Entry = { key: string } & Record<string, unknown>;
const CATALOGUES: Record<keyof EditionText, readonly Entry[]> = {
  ranks: RANKS as unknown as Entry[],
  brackets: RANK_BRACKETS as unknown as Entry[],
  races: RACES as unknown as Entry[],
  classes: CLASSES as unknown as Entry[],
  quests: DEFAULT_QUESTS as unknown as Entry[],
  achievements: DEFAULT_ACHIEVEMENTS as unknown as Entry[],
};

/** The fantasy wording, captured before anything is changed, so an edition can always be switched back. */
const FANTASY_TEXT = Object.fromEntries(
  (Object.keys(CATALOGUES) as (keyof EditionText)[]).map((kind) => [
    kind,
    Object.fromEntries(CATALOGUES[kind].map((entry) => [entry.key, Object.fromEntries(FIELDS[kind].filter((f) => typeof entry[f] === 'string').map((f) => [f, entry[f]]))])),
  ]),
) as unknown as EditionText;

const FANTASY_COPY: EditionCopy = {
  formUnreachable: 'That form cannot be reached from your current one.',
  reattuneCooldown: (days) => `Re-attunement is possible ${days} days from now.`,
  loreStage: (stage) => (stage === 1 ? 'Become Wakened' : stage === 2 ? 'Take an Attuned form' : 'Take an Exalted form'),
  rivalryPlaces: ['the Hollin Pass', 'the first ridge', 'the Terrace of Quiet', 'the courier road out of Vael', 'the Concord stair'],
  rivalryNarrative: (a, b, metric, days, place) => `${a} and ${b} met on ${place} and agreed to a contest of ${metric}: ${days} days, each against their own measure, and the ledger decides.`,
  heroesNotice: 'Heroes are fictional characters of Ilvaren. Their attributes are reference points for the game, not real people or real records.',
};

let current: Edition = 'fantasy';

export function isEdition(value: unknown): value is Edition {
  return typeof value === 'string' && (EDITIONS as readonly string[]).includes(value);
}

export function getEdition(): Edition {
  return current;
}

/** Switch the process to an edition. Unknown values fall back to fantasy. */
export function setEdition(value: unknown): Edition {
  const edition: Edition = isEdition(value) ? value : 'fantasy';
  const text = edition === 'reality' ? REALITY_TEXT : FANTASY_TEXT;
  for (const kind of Object.keys(CATALOGUES) as (keyof EditionText)[]) {
    for (const entry of CATALOGUES[kind]) {
      // Fantasy text is restored first so a partial overlay never leaves stale wording behind.
      Object.assign(entry, FANTASY_TEXT[kind][entry.key], edition === 'reality' ? text[kind][entry.key] : undefined);
    }
  }
  current = edition;
  return edition;
}

/** Sentences that mention the setting, for the current edition. */
export function editionCopy(): EditionCopy {
  return current === 'reality' ? REALITY_COPY : FANTASY_COPY;
}

/** Seed content (heroes, realms, lore, quests, achievements) for the current edition. */
export function editionContent() {
  const reality = current === 'reality';
  return {
    heroes: reality ? REALITY_HEROES : DEFAULT_HEROES,
    universes: reality ? REALITY_UNIVERSES : DEFAULT_UNIVERSES,
    lore: reality ? REALITY_LORE : DEFAULT_LORE,
    quests: DEFAULT_QUESTS,
    achievements: DEFAULT_ACHIEVEMENTS,
  };
}
