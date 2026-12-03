import type { AttributeDef } from './attributes.js';

/**
 * Discipline catalogue.
 *
 * A discipline bundles its own specialization attributes, the activity types
 * that count as practising it, and (optionally) a milestone ladder such as
 * belts. New disciplines are added here: no engine code changes.
 */

/** How a belt is drawn. Colours are hex; the app renders them, the engine never reads them. */
export interface BeltLook {
  /** Main colour of the belt. */
  base: string;
  /** A band along the middle of the belt (the youth "-white" and "-black" belts). */
  centre?: string;
  /** Alternating blocks over the base (coral belts). */
  blocks?: string;
  /** The bar near the end of the belt, where stripes or degrees go. */
  bar: string;
  /** Colour of the stripes or degrees on the bar. */
  mark: string;
}

/** What the marks on a grade are called. `dan`: stored marks 0… mean 1st dan… */
export type GradeMarks = 'stripe' | 'degree' | 'dan';

export interface MilestoneLadderStep {
  key: string;
  name: string;
  /** Numeric level fed to the ladder's assessment type. */
  level: number;
  /** `youth` belts are offered to athletes under 16 (default `adult`). */
  track?: 'adult' | 'youth';
  /** Stripes or degrees this grade can carry (default: the ladder's). */
  maxStripes?: number;
  /** Extra level per stripe or degree (default: the ladder's). */
  stripeIncrement?: number;
  /** Default `stripe`. */
  marks?: GradeMarks;
  look?: BeltLook;
  /** Federation minimum age for the grade (checked, never enforced: a breach is flagged for review). */
  minAge?: number;
  /** Oldest age the grade is held at (youth belts end at 15). */
  maxAge?: number;
  /** Minimum months at the grade below before this one, per the federation. */
  minMonthsAtPrevious?: number;
  /** Minimum months between degrees: index 0 is the wait for the 1st degree. */
  degreeMinMonths?: readonly number[];
}

export interface MilestoneLadder {
  kind: 'belt';
  assessmentType: string;
  /** Default extra level per stripe/degree. */
  stripeIncrement: number;
  /** Default number of stripes a grade can carry. */
  maxStripes: number;
  /** Whose rules the ages and times come from, shown next to them. */
  rulesSource?: string;
  steps: MilestoneLadderStep[];
}

export interface DisciplineDef {
  key: string;
  name: string;
  /** In-universe name of the path. */
  pathName: string;
  description: string;
  activityTypes: string[];
  attributes: AttributeDef[];
  milestoneLadder?: MilestoneLadder;
}

function spec(
  disciplineKey: string,
  key: string,
  name: string,
  description: string,
  weight = 1,
): AttributeDef {
  const fullKey = `${disciplineKey}.${key}`;
  return {
    key: fullKey,
    name,
    layer: 'specialization',
    description,
    weight,
    disciplineKey,
    indicators: [{ key: fullKey, name, description, weight: 1 }],
  };
}


const INK = '#141414';
const BELT_RED = '#C8102E';
const WHITE = '#F2F0EA';
const bar = (base: string, centre?: string): BeltLook => ({ base, centre, bar: INK, mark: WHITE });

/**
 * IBJJF youth belts (under 16): grey from 4, yellow from 7, orange from 10,
 * green from 13; each colour has a "-white", plain and "-black" stage. They
 * sit between white (0) and blue (1) on the level scale.
 */
function youthBelts(): MilestoneLadderStep[] {
  const groups = [
    { key: 'grey', name: 'Grey', colour: '#8C9096', minAge: 4 },
    { key: 'yellow', name: 'Yellow', colour: '#E3BD1C', minAge: 7 },
    { key: 'orange', name: 'Orange', colour: '#E6761E', minAge: 10 },
    { key: 'green', name: 'Green', colour: '#2F8A3F', minAge: 13 },
  ];
  const steps: MilestoneLadderStep[] = [];
  let i = 0;
  for (const g of groups) {
    for (const variant of ['white', null, 'black'] as const) {
      i++;
      steps.push({
        key: variant ? `${g.key}_${variant}` : g.key,
        name: variant ? `${g.name} and ${variant} belt` : `${g.name} belt`,
        level: Math.round(i * 0.075 * 1000) / 1000,
        track: 'youth',
        stripeIncrement: 0.015,
        look: bar(g.colour, variant === 'white' ? WHITE : variant === 'black' ? INK : undefined),
        minAge: g.minAge,
        maxAge: 15,
      });
    }
  }
  return steps;
}

export const DISCIPLINES: readonly DisciplineDef[] = [
  {
    key: 'running',
    name: 'Running',
    pathName: 'The Long Road',
    description: 'From the first unbroken kilometre to the marathon and beyond.',
    activityTypes: ['running'],
    attributes: [
      spec('running', 'aerobic_performance', 'Aerobic Performance', 'Race results from 5 km to the marathon.', 1.3),
      spec('running', 'running_economy', 'Running Economy', 'Speed produced per heartbeat on steady runs.'),
      spec('running', 'sprint_performance', 'Sprint Performance', 'Short, maximal efforts: 100 m and 400 m.', 0.7),
      spec('running', 'pace_consistency', 'Pace Consistency', 'How evenly you hold your splits.', 0.8),
      spec('running', 'distance_performance', 'Distance Performance', 'The longest distances you can cover.'),
    ],
  },
  {
    key: 'strength',
    name: 'Strength Training',
    pathName: 'The Iron Vigil',
    description: 'Powerlifting, weightlifting and general barbell training.',
    activityTypes: ['strength_training', 'bodyweight_training'],
    attributes: [
      spec('strength', 'maximum_strength', 'Maximum Strength', 'Absolute load moved on the main lifts.', 1.2),
      spec('strength', 'relative_strength', 'Relative Strength', 'Load moved relative to bodyweight.', 1.2),
      spec('strength', 'strength_endurance', 'Strength Endurance', 'Repeating submaximal efforts.', 0.8),
      spec('strength', 'technical_lifting', 'Technical Lifting', 'Lift mechanics and the Olympic lifts.', 0.8),
    ],
  },
  {
    key: 'bjj',
    name: 'Brazilian Jiu-Jitsu',
    pathName: 'The Binding Art',
    description: 'Ground fighting, leverage and control.',
    activityTypes: ['bjj'],
    attributes: [
      spec('bjj', 'grappling', 'Grappling', 'Live rolling against resisting partners.', 1.2),
      spec('bjj', 'technical_mastery', 'Technical Mastery', 'Depth of technique; belt milestones inform it.', 1.2),
      spec('bjj', 'takedown_ability', 'Takedown Ability', 'Standing exchanges and takedown defence.'),
      spec('bjj', 'positional_control', 'Positional Control', 'Holding, advancing and escaping positions.'),
      spec('bjj', 'submission_ability', 'Submission Ability', 'Finishing and defending submissions.'),
      spec('bjj', 'fight_iq', 'Fight IQ', 'Strategy, timing and energy management.'),
    ],
    milestoneLadder: {
      kind: 'belt',
      assessmentType: 'bjj_belt',
      stripeIncrement: 0.2,
      maxStripes: 4,
      // Ages and minimum times are the IBJJF graduation rules. Academies differ, so they are
      // only ever checked: a promotion that breaks them is recorded and held for review.
      rulesSource: 'IBJJF',
      steps: [
        { key: 'white', name: 'White belt', level: 0, track: 'adult', look: bar(WHITE) },
        ...youthBelts(),
        { key: 'blue', name: 'Blue belt', level: 1, look: bar('#1F4FA8'), minAge: 16 },
        { key: 'purple', name: 'Purple belt', level: 2, look: bar('#64309C'), minAge: 16, minMonthsAtPrevious: 24 },
        { key: 'brown', name: 'Brown belt', level: 3, look: bar('#6A4127'), minAge: 18, minMonthsAtPrevious: 18 },
        {
          key: 'black', name: 'Black belt', level: 4, look: { base: INK, bar: BELT_RED, mark: WHITE }, minAge: 19, minMonthsAtPrevious: 12,
          marks: 'degree', maxStripes: 6, stripeIncrement: 0.1, degreeMinMonths: [36, 36, 36, 60, 60, 60],
        },
        // 7th and 8th degree: the coral belts. 9th and 10th: the red belt.
        { key: 'coral_7', name: 'Coral belt (7th degree)', level: 4.7, maxStripes: 0, look: { base: INK, blocks: BELT_RED, bar: INK, mark: WHITE }, minMonthsAtPrevious: 84 },
        { key: 'coral_8', name: 'Coral belt (8th degree)', level: 4.8, maxStripes: 0, look: { base: WHITE, blocks: BELT_RED, bar: WHITE, mark: INK }, minMonthsAtPrevious: 84 },
        { key: 'red_9', name: 'Red belt (9th degree)', level: 4.9, maxStripes: 0, look: { base: BELT_RED, bar: BELT_RED, mark: WHITE }, minMonthsAtPrevious: 120 },
        { key: 'red_10', name: 'Red belt (10th degree)', level: 5, maxStripes: 0, look: { base: BELT_RED, bar: BELT_RED, mark: WHITE } },
      ],
    },
  },
  {
    key: 'cycling',
    name: 'Cycling',
    pathName: 'The Wheelbound Way',
    description: 'Road, gravel, mountain and indoor riding.',
    activityTypes: ['cycling'],
    attributes: [
      spec('cycling', 'threshold_power', 'Threshold Power', 'Sustainable power per kilogram.', 1.3),
      spec('cycling', 'sprint_power', 'Sprint Power', 'Peak five-second power per kilogram.', 0.7),
      spec('cycling', 'endurance_capacity', 'Endurance Capacity', 'The longest rides you can complete.'),
    ],
  },
  {
    key: 'swimming',
    name: 'Swimming',
    pathName: 'The Tidecall',
    description: 'Pool and open-water swimming.',
    activityTypes: ['swimming'],
    attributes: [
      spec('swimming', 'sprint', 'Sprint', '100 m freestyle.', 0.8),
      spec('swimming', 'aerobic', 'Aerobic Swimming', '400 m freestyle.', 1.2),
      spec('swimming', 'distance', 'Distance', 'The longest continuous swims you complete.'),
      spec('swimming', 'technique', 'Technique', 'Stroke efficiency and turns.'),
    ],
  },
  {
    key: 'football',
    name: 'Football',
    pathName: 'The Field of Eleven',
    description: 'Association football: matches and training.',
    activityTypes: ['football'],
    attributes: [
      spec('football', 'match_fitness', 'Match Fitness', 'Intermittent running capacity (Yo-Yo test).', 1.1),
      spec('football', 'sprint', 'Sprint', 'Acceleration over 20 metres.'),
      spec('football', 'ball_mastery', 'Ball Mastery', 'Touch, passing and control under pressure.'),
      spec('football', 'game_intelligence', 'Game Intelligence', 'Positioning and decisions.'),
    ],
  },
  {
    key: 'basketball',
    name: 'Basketball',
    pathName: 'The High Court',
    description: 'Games, scrimmages and skill work.',
    activityTypes: ['basketball'],
    attributes: [
      spec('basketball', 'vertical', 'Vertical', 'Jump height.'),
      spec('basketball', 'lane_agility', 'Lane Agility', 'Movement around the key.'),
      spec('basketball', 'shooting', 'Shooting', 'Free-throw accuracy over 50 attempts.', 1.1),
      spec('basketball', 'conditioning', 'Conditioning', 'Intermittent running capacity.'),
      spec('basketball', 'game_intelligence', 'Game Intelligence', 'Reads and decisions in live play.'),
    ],
  },
  {
    key: 'racket',
    name: 'Racket Sports',
    pathName: 'The Strung Blade',
    description: 'Tennis and padel.',
    activityTypes: ['tennis', 'padel'],
    attributes: [
      spec('racket', 'court_movement', 'Court Movement', 'Change of direction over short distances.'),
      spec('racket', 'stroke_technique', 'Stroke Technique', 'Consistency and control of strokes.', 1.1),
      spec('racket', 'match_play', 'Match Play', 'Tactics and composure in sets.', 1.1),
      spec('racket', 'endurance', 'Match Endurance', 'Intermittent running capacity.', 0.8),
    ],
  },
  {
    key: 'striking',
    name: 'Striking Arts',
    pathName: 'The Open Hand',
    description: 'Boxing, kickboxing, Muay Thai, taekwondo and other striking arts.',
    activityTypes: ['martial_arts'],
    attributes: [
      spec('striking', 'technique', 'Technique', 'Mechanics, combinations and defence.', 1.2),
      spec('striking', 'ring_iq', 'Ring IQ', 'Distance, feints and counters.'),
      spec('striking', 'conditioning', 'Fight Conditioning', 'Round capacity at competitive pace.'),
    ],
  },
  // ── A11 (report D04, D19): judo, wrestling and karate as their own paths ──
  {
    key: 'judo',
    name: 'Judo',
    pathName: 'The Gentle Way',
    description: 'Throws, pins and grip fighting.',
    activityTypes: ['judo'],
    attributes: [
      spec('judo', 'throws', 'Throwing', 'Entries, kuzushi and finishing throws in randori.', 1.2),
      spec('judo', 'technical_mastery', 'Technical Mastery', 'Depth of technique; grade milestones inform it.', 1.2),
      spec('judo', 'grip_fighting', 'Grip Fighting', 'Winning and breaking grips.'),
      spec('judo', 'newaza', 'Newaza', 'Pins, turnovers and submissions on the ground.'),
      spec('judo', 'fight_iq', 'Fight IQ', 'Tactics, scoring and energy management.'),
    ],
    milestoneLadder: {
      kind: 'belt',
      assessmentType: 'judo_belt',
      stripeIncrement: 0.2,
      maxStripes: 0,
      // A common kyū progression; federations differ in colours (flag for review).
      steps: [
        { key: 'white', name: 'White belt', level: 0, look: bar(WHITE) },
        { key: 'yellow', name: 'Yellow belt', level: 1, look: bar('#E3BD1C') },
        { key: 'orange', name: 'Orange belt', level: 2, look: bar('#E6761E') },
        { key: 'green', name: 'Green belt', level: 3, look: bar('#2F8A3F') },
        { key: 'blue', name: 'Blue belt', level: 4, look: bar('#1F4FA8') },
        { key: 'brown', name: 'Brown belt', level: 5, look: bar('#6A4127') },
        { key: 'black', name: 'Black belt', level: 6, look: { base: INK, bar: INK, mark: '#C9A646' }, marks: 'dan', maxStripes: 9, stripeIncrement: 0.1 },
      ],
    },
  },
  {
    key: 'wrestling',
    name: 'Wrestling',
    pathName: 'The Clinch',
    description: 'Freestyle, Greco-Roman and folkstyle wrestling.',
    activityTypes: ['wrestling'],
    attributes: [
      spec('wrestling', 'takedowns', 'Takedowns', 'Shots, finishes and takedown defence.', 1.2),
      spec('wrestling', 'mat_control', 'Mat Control', 'Rides, turns and escapes.', 1.1),
      spec('wrestling', 'hand_fighting', 'Hand Fighting', 'Ties, pummelling and position on the feet.'),
      spec('wrestling', 'conditioning', 'Mat Conditioning', 'Holding pace through full periods.'),
    ],
  },
  {
    key: 'karate',
    name: 'Karate',
    pathName: 'The Empty Hand',
    description: 'Kihon, kata and kumite.',
    activityTypes: ['karate'],
    attributes: [
      spec('karate', 'kumite', 'Kumite', 'Sparring: distance, timing and scoring.', 1.2),
      spec('karate', 'kata', 'Kata', 'Precision, power and rhythm in forms.', 1.1),
      spec('karate', 'technical_mastery', 'Technical Mastery', 'Depth of technique; grade milestones inform it.', 1.1),
    ],
    milestoneLadder: {
      kind: 'belt',
      assessmentType: 'karate_belt',
      stripeIncrement: 0.2,
      maxStripes: 0,
      // Kyū colours vary by style and dojo; levels are what count (flag for review).
      steps: [
        { key: 'white', name: 'White belt', level: 0, look: bar(WHITE) },
        { key: 'yellow', name: 'Yellow belt', level: 1, look: bar('#E3BD1C') },
        { key: 'orange', name: 'Orange belt', level: 2, look: bar('#E6761E') },
        { key: 'green', name: 'Green belt', level: 3, look: bar('#2F8A3F') },
        { key: 'blue', name: 'Blue belt', level: 4, look: bar('#1F4FA8') },
        { key: 'purple', name: 'Purple belt', level: 5, look: bar('#64309C') },
        { key: 'brown', name: 'Brown belt', level: 6, look: bar('#6A4127') },
        { key: 'black', name: 'Black belt', level: 7, look: { base: INK, bar: INK, mark: '#C9A646' }, marks: 'dan', maxStripes: 9, stripeIncrement: 0.1 },
      ],
    },
  },
  {
    key: 'hybrid',
    name: 'Hybrid Fitness',
    pathName: 'The Many-Fold Path',
    description: 'General fitness, circuits, HIIT and mixed training.',
    activityTypes: ['hiit', 'core_training'],
    attributes: [
      spec('hybrid', 'work_capacity', 'Work Capacity', 'Mixed, sustained hard work: rowing and burpee tests.', 1.1),
      spec('hybrid', 'functional_strength', 'Functional Strength', 'Pull-ups and push-ups.'),
      spec('hybrid', 'conditioning', 'Conditioning', 'General aerobic base: 5 km and Cooper test.'),
    ],
  },
  {
    key: 'crossfit',
    name: 'CrossFit',
    pathName: 'The Box',
    description: 'Mixed-modal training built around repeatable benchmarks, scaling and movement quality.',
    activityTypes: ['crossfit'],
    attributes: [
      spec('crossfit', 'benchmark_capacity', 'Benchmark Capacity', 'Repeatable benchmark workouts across time, rounds and reps.', 1.1),
      spec('crossfit', 'olympic_lifting', 'Olympic Lifting', 'Technique and power in the snatch and clean & jerk.'),
      spec('crossfit', 'gymnastics_endurance', 'Gymnastics Endurance', 'Strict and kipping gymnastics work under fatigue.'),
      spec('crossfit', 'mixed_modal_pacing', 'Mixed-Modal Pacing', 'Managing effort across running, rowing, lifting and bodyweight work.', 1.1),
    ],
  },
];

const BY_KEY = new Map(DISCIPLINES.map((d) => [d.key, d]));

export function getDiscipline(key: string): DisciplineDef | undefined {
  return BY_KEY.get(key);
}

export const SPECIALIZATION_ATTRIBUTES: readonly AttributeDef[] = DISCIPLINES.flatMap((d) => d.attributes);

export function ladderStep(discipline: DisciplineDef, stepKey: string): MilestoneLadderStep | undefined {
  return discipline.milestoneLadder?.steps.find((s) => s.key === stepKey);
}

/** Stripes or degrees a grade can carry. */
export function maxStripesFor(discipline: DisciplineDef, stepKey: string): number {
  const step = ladderStep(discipline, stepKey);
  return step?.maxStripes ?? discipline.milestoneLadder?.maxStripes ?? 0;
}

/** Convert a ladder step + stripes into the numeric level its assessment type expects. */
export function ladderLevel(discipline: DisciplineDef, stepKey: string, stripes = 0): number | null {
  const ladder = discipline.milestoneLadder;
  const step = ladderStep(discipline, stepKey);
  if (!ladder || !step) return null;
  const s = Math.max(0, Math.min(maxStripesFor(discipline, stepKey), Math.floor(stripes)));
  return Math.round((step.level + s * (step.stripeIncrement ?? ladder.stripeIncrement)) * 1000) / 1000;
}

const ordinal = (n: number): string => {
  const v = n % 100;
  const suffix = v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
};

/** What one mark is called on this grade ("stripe", "degree", "dan"). */
export function marksFor(discipline: DisciplineDef, stepKey: string): GradeMarks {
  return ladderStep(discipline, stepKey)?.marks ?? 'stripe';
}

/** A grade in words: "Blue belt, 2 stripes", "Black belt, 3rd degree", "Black belt, 2nd dan". */
export function gradeLabel(discipline: DisciplineDef, stepKey: string, stripes = 0): string {
  const step = ladderStep(discipline, stepKey);
  if (!step) return stepKey;
  const n = Math.max(0, Math.min(maxStripesFor(discipline, stepKey), Math.floor(stripes)));
  switch (step.marks ?? 'stripe') {
    case 'dan': return `${step.name}, ${ordinal(n + 1)} dan`;
    case 'degree': return n > 0 ? `${step.name}, ${ordinal(n)} degree` : step.name;
    default: return n > 0 ? `${step.name}, ${n} stripe${n === 1 ? '' : 's'}` : step.name;
  }
}

/** Assessment types that are fed only by a discipline's belt/grade ladder (recorded as milestones). */
export const LADDER_ASSESSMENT_TYPES: ReadonlySet<string> = new Set(DISCIPLINES.flatMap((d) => (d.milestoneLadder ? [d.milestoneLadder.assessmentType] : [])));
export const isLadderAssessment = (typeKey: string): boolean => LADDER_ASSESSMENT_TYPES.has(typeKey);
