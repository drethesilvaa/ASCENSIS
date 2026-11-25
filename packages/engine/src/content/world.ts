/**
 * World content for Ilvaren: heroes, realms and lore. All original.
 *
 * This is seed data: it is loaded into the database, where new chapters,
 * heroes, realms and events can be added or edited without a release.
 */

// ───────────────────────── Heroes (benchmarks) ─────────────────────────

export interface HeroDefinition {
  key: string;
  name: string;
  epithet: string;
  archetype: string;
  raceKey: string;
  classKey: string;
  rankKey: string;
  lore: string;
  quote: string;
  /** Core attribute key → benchmark score (0–100). Fictional reference values. */
  attributes: Record<string, number>;
  /** Discipline most associated with the hero, if any. */
  disciplineKey?: string;
  palette: { primary: string; secondary: string };
  /** `club`: a reachable stepping stone; `elite` (default): the top of a sport. */
  tier?: 'elite' | 'club';
  /** Real-world figures that make the scores concrete ("Marathon: 2:03–2:10"). */
  anchors?: readonly string[];
}

export const DEFAULT_HEROES: readonly HeroDefinition[] = [
  {
    key: 'brannoch', name: 'Brannoch Ironvale', epithet: 'The Unmoved', archetype: 'Exceptional strength',
    raceKey: 'stoneblood', classKey: 'vanguard', rankKey: 'zenithbound', disciplineKey: 'strength',
    lore: 'A quarryman\'s son who carried the gate-stone of Hollin Pass back onto its hinges after the slide. He trains at dawn, alone, and never the same lift two days running.',
    quote: 'The stone does not care how you feel. Lift it anyway. Tomorrow, rest.',
    attributes: { strength: 96, endurance: 58, speed: 52, agility: 48, mobility: 55, explosiveness: 84, coordination: 62, recovery: 70 },
    palette: { primary: '#C9A36B', secondary: '#3B2E22' },
  },
  {
    key: 'ysolde', name: 'Ysolde Fenmarrow', epithet: 'The Long Road', archetype: 'Exceptional endurance',
    raceKey: 'galeborn', classKey: 'pathfinder', rankKey: 'zenithbound', disciplineKey: 'running',
    lore: 'Courier of the Concord. She once ran the whole ridge line from Vael to the Spire in a single day and night to carry a warning, and slept two days after without apology.',
    quote: 'Anyone can go fast. Go far, and arrive able to go again.',
    attributes: { strength: 54, endurance: 97, speed: 78, agility: 62, mobility: 66, explosiveness: 50, coordination: 68, recovery: 90 },
    palette: { primary: '#7FD6C2', secondary: '#173B3A' },
  },
  {
    key: 'tavi', name: 'Tavi Quillon', epithet: 'Quickwater', archetype: 'Exceptional speed and agility',
    raceKey: 'duskstrider', classKey: 'shadeblade', rankKey: 'skyreach', disciplineKey: 'striking',
    lore: 'A lamp-lighter from the river quarter who learned footwork dodging carts. Nobody in the Open Hand halls has touched her cleanly in three seasons.',
    quote: 'I am not faster than you. I just start sooner.',
    attributes: { strength: 56, endurance: 68, speed: 95, agility: 96, mobility: 74, explosiveness: 86, coordination: 90, recovery: 66 },
    palette: { primary: '#A78BFA', secondary: '#231A47' },
  },
  {
    key: 'mirelle', name: 'Mirelle Dawnsedge', epithet: 'Stillwater', archetype: 'Exceptional mobility and control',
    raceKey: 'tidewoven', classKey: 'stillhand', rankKey: 'skyreach',
    lore: 'Keeper of the Terrace of Quiet. She teaches that range is strength you have not loaded yet, and that the best recovery is the day you did not waste.',
    quote: 'Give way, and return. That is the whole of it.',
    attributes: { strength: 62, endurance: 70, speed: 60, agility: 78, mobility: 97, explosiveness: 58, coordination: 94, recovery: 92 },
    palette: { primary: '#6FA8F0', secondary: '#162A4D' },
  },
  {
    key: 'dagna', name: 'Dagna Ruskhold', epithet: 'The Knot', archetype: 'Grappling and positional control',
    raceKey: 'stoneblood', classKey: 'bulwark', rankKey: 'skyreach', disciplineKey: 'bjj',
    lore: 'Champion of the Binding Art. Smaller than most she faces. She has never hurried a round in her life and has rarely needed a second one.',
    quote: 'I do not need to be stronger than you. I need you to be tired, and wrong.',
    attributes: { strength: 82, endurance: 80, speed: 58, agility: 70, mobility: 84, explosiveness: 64, coordination: 86, recovery: 78 },
    palette: { primary: '#D98C5F', secondary: '#3A2418' },
  },
  {
    key: 'oryn', name: 'Oryn Halvespar', epithet: 'The Even Flame', archetype: 'Balanced excellence',
    raceKey: 'solari', classKey: 'bulwark', rankKey: 'apex_ascendant',
    lore: 'First of the living Solari. Oryn was never the strongest, the fastest or the most enduring of any year\'s climbers, only close to all three, every year, for thirty years.',
    quote: 'I had no great gift. I had no great gap either. It turned out to be the same thing.',
    attributes: { strength: 86, endurance: 86, speed: 84, agility: 85, mobility: 86, explosiveness: 85, coordination: 87, recovery: 88 },
    palette: { primary: '#F2C94C', secondary: '#4A3A12' },
  },
];

// ───────────────────────── Realms (universes) ─────────────────────────

export interface UniverseDefinition {
  key: string;
  name: string;
  tagline: string;
  description: string;
  /** null = every discipline. */
  disciplineKeys: string[] | null;
  /** Default leaderboard metric for this realm. */
  defaultMetric: string;
  palette: { primary: string; secondary: string };
  isDefault?: boolean;
}

export const DEFAULT_UNIVERSES: readonly UniverseDefinition[] = [
  {
    key: 'common_realm', name: 'The Common Realm', tagline: 'Everyone who climbs.', isDefault: true,
    description: 'The whole of Ilvaren. Ranked on Overall Power inside your rank bracket, and on Ascent Rate: progress relative to your own starting point.',
    disciplineKeys: null, defaultMetric: 'overall_power', palette: { primary: '#C9D1E3', secondary: '#2A3142' },
  },
  {
    key: 'ironhold', name: 'Ironhold', tagline: 'Where weight is the only language.',
    description: 'The fortress-forge under Hollin Pass. A realm for the Iron Vigil: ranked on Strength Training power.',
    disciplineKeys: ['strength'], defaultMetric: 'specialization_power', palette: { primary: '#C9A36B', secondary: '#3B2E22' },
  },
  {
    key: 'the_long_road', name: 'The Long Road', tagline: 'Distance keeps its own counsel.',
    description: 'The courier routes and coast paths. A realm for runners, riders and swimmers.',
    disciplineKeys: ['running', 'cycling', 'swimming'], defaultMetric: 'specialization_power', palette: { primary: '#7FD6C2', secondary: '#173B3A' },
  },
  {
    key: 'the_circle', name: 'The Circle', tagline: 'Two enter. Both leave better.',
    description: 'The sparring halls of the Binding Art and the Open Hand.',
    disciplineKeys: ['bjj', 'striking', 'judo', 'wrestling', 'karate'], defaultMetric: 'specialization_power', palette: { primary: '#D9667E', secondary: '#3D1820' },
  },
  {
    key: 'the_high_court', name: 'The High Court', tagline: 'The game is the teacher.',
    description: 'Fields, courts and nets: football, basketball, tennis and padel.',
    disciplineKeys: ['football', 'basketball', 'racket'], defaultMetric: 'specialization_power', palette: { primary: '#5B8DEF', secondary: '#162447' },
  },
];

// ───────────────────────── Lore ─────────────────────────

export interface LoreUnlock {
  minLevel?: number;
  minRankTier?: number;
  minEvolutionStage?: number;
}

export interface LoreEntryDefinition {
  key: string;
  kind: 'chapter' | 'codex' | 'character' | 'event';
  title: string;
  subtitle?: string;
  body: string;
  order: number;
  unlock?: LoreUnlock;
}

export const DEFAULT_LORE: readonly LoreEntryDefinition[] = [
  {
    key: 'chapter_1_the_foot_of_the_spire', kind: 'chapter', order: 1, title: 'The Foot of the Spire', subtitle: 'Chapter I',
    body:
      'You arrive in the valley town of Vael the way everyone does: on your own feet, with nothing proven.\n\nAbove the rooftops stands the Spire, the mountain at the centre of Ilvaren. Long ago a light fell on its summit and ran down into the world like meltwater. The people here call it the Lume. It is in the rivers, in the stone, and, asleep, in you.\n\nA Warden of the Concord looks you over at the gate. She does not ask what you can do. She hands you a blank ledger.\n\n"We do not write what climbers tell us," she says. "We write what they show us. Start whenever you like."',
  },
  {
    key: 'chapter_2_the_stirring', kind: 'chapter', order: 2, title: 'The Stirring', subtitle: 'Chapter II', unlock: { minRankTier: 2 },
    body:
      'It happens on an ordinary day. You finish something hard, and in the quiet after there is a warmth behind your ribs that is not only breath.\n\nThe Warden only nods when you describe it. "The Stirring. It means the Lume has noticed you." She turns your ledger to a fresh page. "It answers effort, and it answers rest. It does not answer wishing. Most who feel it once never feel it twice, because they stop. Do not stop, and do not rush either."',
  },
  {
    key: 'chapter_3_the_valley_behind', kind: 'chapter', order: 3, title: 'The Valley Behind', subtitle: 'Chapter III', unlock: { minRankTier: 3 },
    body:
      'From the first switchback you can see all of Vael at once, small enough to cover with your hand.\n\nOther climbers pass you going up and coming down. Some carry banners: guilds, the Warden explains, who climb together and answer for each other. Some walk in pairs that are plainly not friends, each watching the other\'s pace. "Rivals," she says. "A good one is worth a year of training. Choose someone who makes you honest."',
  },
  {
    key: 'chapter_4_first_light', kind: 'chapter', order: 4, title: 'First Light', subtitle: 'Chapter IV', unlock: { minEvolutionStage: 1 },
    body:
      'You wake before dawn and your wrists are faintly lit.\n\nThin threads of Lume run under the skin to the collarbone, steady as a pulse. You are Wakened. Nothing about you is easier than it was yesterday. But the mountain, which never looked at you before, is looking now.\n\nIn the Concord hall five doors stand open that were shut to you before: Weight, Distance, Flow, Burst and Edge. "Not yet," says the Warden. "They open to what you become, not what you choose. Keep climbing and one of them will know you."',
  },
  {
    key: 'chapter_5_the_five_doors', kind: 'chapter', order: 5, title: 'The Five Doors', subtitle: 'Chapter V', unlock: { minEvolutionStage: 2 },
    body:
      'The form you took was not a reward. It was a recognition: the Lume settling into the shape your work had already made.\n\n"You may come to another door later," the Warden tells you. "People change. A lifter takes to the roads; a runner finds the mat. The mountain does not hold it against you, and nothing you earned is struck from the ledger. What you were stays written. What you are must be shown again."',
  },
  {
    key: 'codex_lume', kind: 'codex', order: 10, title: 'The Lume',
    body:
      'The Lume is the living light of Ilvaren. It cannot be taken, bought or inherited in any useful measure. It wakes in answer to honest effort and settles during rest, which is why the Wardens teach both with equal seriousness.\n\nA person\'s Lume takes the shape of how they train. This is the origin of the forms (Stoneblood, Galeborn, Tidewoven, Emberheart, Duskstrider) and of the two Exalted forms beyond them.',
  },
  {
    key: 'codex_concord', kind: 'codex', order: 11, title: 'The Concord of Summits',
    body:
      'The Concord keeps the ledgers and grants the ten ranks of the Ascent, from Dormant to Apex Ascendant. Its only law is the Rule of the Shown: a rank rests on what a climber has demonstrated under a fair measure, and never on hours spent or on their own account of themselves.\n\nThe Concord also keeps the Hall of Legacy, where long service to a craft is honoured separately from present standing.',
  },
  {
    key: 'codex_power', kind: 'codex', order: 12, title: 'On Power',
    body:
      'Wardens speak of three powers. Physical Power is the body\'s general capacity. Specialization Power is depth in a craft. Overall Power braids the two with the steadiness of a climber\'s habits.\n\nNone of them says one person is "better" than another. A runner and a grappler are measured on different roads. Power is a way of seeing your own climb clearly, and the Concord will always show you how the number was reached.',
  },
  {
    key: 'codex_rekindling', kind: 'codex', order: 13, title: 'Rekindling',
    body:
      'A climber who returns to a craft they once practised is said to be Rekindling. The Lume remembers: the first weeks back are met with favour, and the old mastery still stands in the ledger.\n\nWhat Rekindling never does is pretend. Today\'s strength is shown today.',
  },
  {
    key: 'event_thousand_fires', kind: 'event', order: 20, title: 'A Thousand Fires',
    body:
      'Once each month the Concord asks the whole realm for a single thing: a thousand honest efforts, counted together. On the last night, if the count is met, the Wardens light the beacon on the first ridge, and every climber in the valley can see what they helped build.',
  },
];
