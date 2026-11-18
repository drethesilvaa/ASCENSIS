import type { AttributeDef } from './attributes.js';

/**
 * Discipline catalogue.
 *
 * A discipline bundles its own specialization attributes, the activity types
 * that count as practising it, and (optionally) a milestone ladder such as
 * belts. New disciplines are added here — no engine code changes.
 */

export interface MilestoneLadderStep {
  key: string;
  name: string;
  /** Numeric level fed to the ladder's assessment type. */
  level: number;
}

export interface DisciplineDef {
  key: string;
  name: string;
  /** In-universe name of the path. */
  pathName: string;
  description: string;
  activityTypes: string[];
  attributes: AttributeDef[];
  milestoneLadder?: {
    kind: 'belt';
    assessmentType: string;
    /** Extra level per stripe/degree. */
    stripeIncrement: number;
    maxStripes: number;
    steps: MilestoneLadderStep[];
  };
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
      steps: [
        { key: 'white', name: 'White belt', level: 0 },
        { key: 'blue', name: 'Blue belt', level: 1 },
        { key: 'purple', name: 'Purple belt', level: 2 },
        { key: 'brown', name: 'Brown belt', level: 3 },
        { key: 'black', name: 'Black belt', level: 4 },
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
    description: 'Association football — matches and training.',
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
        { key: 'white', name: 'White belt', level: 0 },
        { key: 'yellow', name: 'Yellow belt', level: 1 },
        { key: 'orange', name: 'Orange belt', level: 2 },
        { key: 'green', name: 'Green belt', level: 3 },
        { key: 'blue', name: 'Blue belt', level: 4 },
        { key: 'brown', name: 'Brown belt', level: 5 },
        { key: 'black', name: 'Black belt (1st dan +)', level: 6 },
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
        { key: 'white', name: 'White belt', level: 0 },
        { key: 'yellow', name: 'Yellow belt', level: 1 },
        { key: 'orange', name: 'Orange belt', level: 2 },
        { key: 'green', name: 'Green belt', level: 3 },
        { key: 'blue', name: 'Blue belt', level: 4 },
        { key: 'purple', name: 'Purple belt', level: 5 },
        { key: 'brown', name: 'Brown belt', level: 6 },
        { key: 'black', name: 'Black belt (1st dan +)', level: 7 },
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
];

const BY_KEY = new Map(DISCIPLINES.map((d) => [d.key, d]));

export function getDiscipline(key: string): DisciplineDef | undefined {
  return BY_KEY.get(key);
}

export const SPECIALIZATION_ATTRIBUTES: readonly AttributeDef[] = DISCIPLINES.flatMap((d) => d.attributes);

/** Convert a ladder step + stripes into the numeric level its assessment type expects. */
export function ladderLevel(discipline: DisciplineDef, stepKey: string, stripes = 0): number | null {
  const ladder = discipline.milestoneLadder;
  if (!ladder) return null;
  const step = ladder.steps.find((s) => s.key === stepKey);
  if (!step) return null;
  const s = Math.max(0, Math.min(ladder.maxStripes, Math.floor(stripes)));
  return step.level + s * ladder.stripeIncrement;
}

/** Assessment types that are fed only by a discipline's belt/grade ladder (recorded as milestones). */
export const LADDER_ASSESSMENT_TYPES: ReadonlySet<string> = new Set(DISCIPLINES.flatMap((d) => (d.milestoneLadder ? [d.milestoneLadder.assessmentType] : [])));
export const isLadderAssessment = (typeKey: string): boolean => LADDER_ASSESSMENT_TYPES.has(typeKey);
