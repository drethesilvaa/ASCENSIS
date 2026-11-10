/**
 * Races and evolutionary forms — original to Ascensis.
 *
 * Everyone starts Human. Forms are *expressions* of how a person has
 * trained, not power tiers: no form grants a stat bonus, and an Attuned form
 * can be changed (re-attunement) once the athlete qualifies for another, so
 * an early choice never locks anyone out. What a form changes is identity:
 * appearance, lore, titles and the quest lines offered.
 */

export interface EvolutionRequirements {
  minLevel?: number;
  minRankKey?: string;
  /** Each listed core attribute must have a peak ≥ minScore. */
  attributes?: { key: string; minScore: number }[];
  /** At least `count` core attributes with peak ≥ minScore. */
  anyCoreAttributes?: { count: number; minScore: number };
  /** Any single discipline with at least this many credited mastery hours. */
  minDisciplineMasteryHours?: number;
  /** Best specialization power (peak-based). */
  minSpecializationPower?: number;
  /** Lifestyle index (0–100) at the time of evolution. */
  minLifestyleIndex?: number;
}

export interface RaceDef {
  key: string;
  name: string;
  /** 0 = Human, 1 = Wakened, 2 = Attuned forms, 3 = Exalted forms. */
  stage: number;
  /** Race keys this form can evolve from. */
  from: string[];
  aspect: string;
  tagline: string;
  lore: string;
  /** Visual identity used by the art pipeline and UI accents. */
  palette: { primary: string; secondary: string; glow: string };
  /** Cosmetic traits of the form, as described in docs/ART_PIPELINE.md ("The forms"). */
  traits: string[];
  requirements: EvolutionRequirements;
}

export const RACES: readonly RaceDef[] = [
  {
    key: 'human', name: 'Human', stage: 0, from: [], aspect: 'Unlit',
    tagline: 'Where every Ascent begins.',
    lore: 'The people of the valleys of Ilvaren. The Lume runs in every human, quiet and unlit, waiting on effort to wake it.',
    palette: { primary: '#8A93A6', secondary: '#3A4152', glow: '#C9D1E3' },
    traits: [],
    requirements: {},
  },
  {
    key: 'wakened', name: 'Wakened', stage: 1, from: ['human'], aspect: 'First Light',
    tagline: 'The Lume has opened its eyes.',
    lore: 'A Wakened carries a visible thread of Lume at the wrists and collarbone. It is the mark of someone who has trained long enough for the body to answer.',
    palette: { primary: '#9BD8E8', secondary: '#27475A', glow: '#D6F4FF' },
    traits: ['lume_threads'],
    requirements: { minLevel: 6, minRankKey: 'wayfarer', anyCoreAttributes: { count: 2, minScore: 25 } },
  },
  {
    key: 'stoneblood', name: 'Stoneblood', stage: 2, from: ['wakened'], aspect: 'Weight',
    tagline: 'The mountain lends its patience.',
    lore: 'Those who spend their Lume against heavy things take on something of the stone: dense, calm, slow to tire of standing firm.',
    palette: { primary: '#C9A36B', secondary: '#3B2E22', glow: '#F3D9A6' },
    traits: ['veined_forearms', 'lifting_belt'],
    requirements: { minLevel: 14, minRankKey: 'cragsworn', attributes: [{ key: 'strength', minScore: 55 }] },
  },
  {
    key: 'galeborn', name: 'Galeborn', stage: 2, from: ['wakened'], aspect: 'Distance',
    tagline: 'The wind keeps pace with you.',
    lore: 'Runners of the high passes say the wind learns your name after enough miles. Galeborn move as if something is always at their back.',
    palette: { primary: '#7FD6C2', secondary: '#173B3A', glow: '#C8FFF2' },
    traits: ['wind_lifted_shell', 'race_vest'],
    requirements: { minLevel: 14, minRankKey: 'cragsworn', attributes: [{ key: 'endurance', minScore: 55 }] },
  },
  {
    key: 'tidewoven', name: 'Tidewoven', stage: 2, from: ['wakened'], aspect: 'Flow',
    tagline: 'Give way, and return.',
    lore: 'The Tidewoven train suppleness and return. Their Lume moves like water through a body that never fights itself.',
    palette: { primary: '#6FA8F0', secondary: '#162A4D', glow: '#CFE3FF' },
    traits: ['tide_markings', 'swim_parka'],
    requirements: { minLevel: 14, minRankKey: 'cragsworn', attributes: [{ key: 'mobility', minScore: 55 }], minLifestyleIndex: 50 },
  },
  {
    key: 'emberheart', name: 'Emberheart', stage: 2, from: ['wakened'], aspect: 'Burst',
    tagline: 'All of it, at once.',
    lore: 'An Emberheart spends Lume in sudden, total efforts — the leap, the strike, the sprint — and has learned to bank the coals between.',
    palette: { primary: '#F08A5D', secondary: '#4A1F16', glow: '#FFD2B8' },
    traits: ['ember_veins', 'taped_hands'],
    requirements: { minLevel: 14, minRankKey: 'cragsworn', attributes: [{ key: 'explosiveness', minScore: 55 }] },
  },
  {
    key: 'duskstrider', name: 'Duskstrider', stage: 2, from: ['wakened'], aspect: 'Edge',
    tagline: 'Already somewhere else.',
    lore: 'Duskstriders are made in the hour when shadows are longest: quick feet, quick hands, balance on any footing.',
    palette: { primary: '#A78BFA', secondary: '#231A47', glow: '#E0D4FF' },
    traits: ['hooded_tech_jacket', 'shadow_trail'],
    requirements: { minLevel: 14, minRankKey: 'cragsworn', anyCoreAttributes: { count: 2, minScore: 55 }, attributes: [{ key: 'agility', minScore: 50 }] },
  },
  {
    key: 'solari', name: 'Solari', stage: 3, from: ['stoneblood', 'galeborn', 'tidewoven', 'emberheart', 'duskstrider'], aspect: 'Wholeness',
    tagline: 'No weak side left to face away.',
    lore: 'The Solari are those whose Lume burns evenly through every part of them. It is the rarest form, because it asks for everything a little and nothing in excess.',
    palette: { primary: '#F2C94C', secondary: '#4A3A12', glow: '#FFF1BF' },
    traits: ['ring_of_light', 'tailored_gold_kit'],
    requirements: { minLevel: 30, minRankKey: 'highwarden', anyCoreAttributes: { count: 6, minScore: 60 }, minLifestyleIndex: 60 },
  },
  {
    key: 'nocturne', name: 'Nocturne', stage: 3, from: ['stoneblood', 'galeborn', 'tidewoven', 'emberheart', 'duskstrider'], aspect: 'Depth',
    tagline: 'One craft, followed all the way down.',
    lore: 'A Nocturne has gone so far into a single craft that the Lume has taken its shape. They are not complete. They are profound.',
    palette: { primary: '#5C6BC0', secondary: '#12142E', glow: '#C5CAFF' },
    traits: ['star_lined_kit', 'craft_sigil'],
    requirements: { minLevel: 30, minRankKey: 'highwarden', minSpecializationPower: 720, minDisciplineMasteryHours: 400 },
  },
];

const BY_KEY = new Map(RACES.map((r) => [r.key, r]));

export function getRace(key: string): RaceDef | undefined {
  return BY_KEY.get(key);
}

/** Days that must pass between re-attunements (changing between same-stage forms). */
export const REATTUNE_COOLDOWN_DAYS = 60;
