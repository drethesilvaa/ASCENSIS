/**
 * Classes (specializations of the character) — original to Ascensis.
 *
 * A class is offered when the athlete's *measured* attribute profile matches
 * it. It cannot be picked as a label: affinity is a weighted mean of the
 * confidence-adjusted attributes below, and the class unlocks only above
 * `unlockAffinity` with at least `minAssessed` of its drivers actually assessed.
 */

export interface ClassDef {
  key: string;
  name: string;
  archetype: string;
  tagline: string;
  lore: string;
  color: string;
  /** Attribute key → weight. Core, lifestyle or mind attribute keys. */
  drivers: Record<string, number>;
  unlockAffinity: number;
  minAssessed: number;
  /** Drivers that must be assessed for the class to unlock, whatever the others say. */
  requires?: readonly string[];
}

export const CLASSES: readonly ClassDef[] = [
  {
    key: 'vanguard', name: 'Vanguard', archetype: 'Warrior', color: '#D9534F',
    tagline: 'First through the gap.',
    lore: 'Vanguards are built on force delivered fast. Where a line must break, the Concord sends them first.',
    drivers: { strength: 0.55, explosiveness: 0.45 },
    unlockAffinity: 40, minAssessed: 2,
  },
  {
    key: 'bulwark', name: 'Bulwark', archetype: 'Guardian', color: '#5B8DEF',
    tagline: 'Still standing at the end.',
    lore: 'A Bulwark does not win quickly. They win by being there, unbroken, when everything else has spent itself.',
    drivers: { strength: 0.4, endurance: 0.35, recovery: 0.25 },
    unlockAffinity: 40, minAssessed: 2,
  },
  {
    key: 'shadeblade', name: 'Shadeblade', archetype: 'Assassin', color: '#8E6BD8',
    tagline: 'Gone before the sound arrives.',
    lore: 'Shadeblades train the short, exact burst: the first step, the turn, the hand that is already past the guard.',
    drivers: { speed: 0.4, agility: 0.35, coordination: 0.25 },
    unlockAffinity: 40, minAssessed: 2,
  },
  {
    key: 'pathfinder', name: 'Pathfinder', archetype: 'Ranger', color: '#4CAF7A',
    tagline: 'The horizon is a suggestion.',
    lore: 'Pathfinders carry word between the valley and the heights. Their craft is the long effort, held at a pace that would break others.',
    drivers: { endurance: 0.6, speed: 0.25, recovery: 0.15 },
    unlockAffinity: 40, minAssessed: 2,
  },
  {
    key: 'lumenweaver', name: 'Lumenweaver', archetype: 'Mage', color: '#F2C94C',
    tagline: 'Power is what you do every day.',
    lore: 'Lumenweavers shape the Lume through ritual rather than force: sleep kept like a vow, food and water as craft, the same hour honoured daily.',
    drivers: { discipline: 0.35, sleep_consistency: 0.25, nutrition_consistency: 0.2, recovery_habits: 0.2 },
    unlockAffinity: 55, minAssessed: 3,
  },
  {
    key: 'stillhand', name: 'Stillhand', archetype: 'Monk', color: '#3FB6B2',
    tagline: 'Nothing wasted, nothing forced.',
    lore: 'A Stillhand has range in every joint and balance on any footing. Their strength is that nothing in them resists itself.',
    drivers: { mobility: 0.45, coordination: 0.3, recovery: 0.25 },
    unlockAffinity: 40, minAssessed: 2,
  },
  {
    key: 'seer', name: 'Seer', archetype: 'Sage', color: '#C77DBA',
    tagline: 'The move is made before the hand moves.',
    lore: 'Seers keep the mind as trained as the body. They read the board, the pattern and the week ahead, and show up for all three.',
    // A mind class: the Mind traits, held to a steady training rhythm. It is a badge, never a source of power.
    drivers: { focus: 0.4, logic: 0.15, quickness: 0.15, discipline: 0.3 },
    // Games alone never unlock it: Discipline must rest on real training.
    unlockAffinity: 50, minAssessed: 2, requires: ['discipline'],
  },
];

const BY_KEY = new Map(CLASSES.map((c) => [c.key, c]));

export function getClass(key: string): ClassDef | undefined {
  return BY_KEY.get(key);
}
