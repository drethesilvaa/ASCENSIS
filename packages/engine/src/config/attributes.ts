import type { AttributeLayer } from '../types.js';

/**
 * Attribute catalogue.
 *
 * Three layers:
 *  - core:           general physical capacities, assessable across disciplines;
 *  - specialization: discipline-specific qualities (declared in config/disciplines.ts);
 *  - lifestyle:      consistency of habits — never presented as athletic performance;
 *  - mind:           games played in the app (config/games.ts) — never feeds power.
 *
 * Adding, removing or re-weighting an attribute is a configuration change:
 * the calculation code iterates over these definitions and has no attribute
 * names hard-coded.
 */

export interface IndicatorDef {
  /** Globally unique indicator key, e.g. "core.endurance.aerobic". */
  key: string;
  name: string;
  description: string;
  /** Relative weight inside its attribute. */
  weight: number;
}

export interface AttributeDef {
  key: string;
  name: string;
  layer: AttributeLayer;
  description: string;
  /** Weight of this attribute inside its power formula (physical or specialization). */
  weight: number;
  indicators: IndicatorDef[];
  disciplineKey?: string;
}

export const CORE_ATTRIBUTES: readonly AttributeDef[] = [
  {
    key: 'strength',
    name: 'Strength',
    layer: 'core',
    weight: 1,
    description: 'Force you can produce — against a bar, against your own bodyweight and in static holds.',
    indicators: [
      { key: 'core.strength.max', name: 'Maximal strength', weight: 0.45, description: 'Estimated one-rep max on compound lifts, relative to bodyweight.' },
      { key: 'core.strength.relative', name: 'Bodyweight strength', weight: 0.3, description: 'Pull-ups and push-ups: moving your own mass.' },
      { key: 'core.strength.isometric', name: 'Isometric strength', weight: 0.25, description: 'Holding tension: plank, dead hang, trunk stability.' },
    ],
  },
  {
    key: 'endurance',
    name: 'Endurance',
    layer: 'core',
    weight: 1,
    description: 'How long you can sustain work. Split into four qualities that are never merged into one test.',
    indicators: [
      { key: 'core.endurance.aerobic', name: 'Aerobic endurance', weight: 0.4, description: 'Sustained efforts of 12 minutes and beyond.' },
      { key: 'core.endurance.anaerobic', name: 'Anaerobic endurance', weight: 0.2, description: 'Hard efforts of roughly one to seven minutes.' },
      { key: 'core.endurance.muscular', name: 'Muscular endurance', weight: 0.2, description: 'Repeating a movement to local fatigue.' },
      { key: 'core.endurance.sport_specific', name: 'Sport-specific endurance', weight: 0.2, description: 'Intermittent work as it appears in your sport.' },
    ],
  },
  {
    key: 'speed',
    name: 'Speed',
    layer: 'core',
    weight: 1,
    description: 'Four distinct expressions of speed. A sprint and a half marathon are never treated as the same measurement.',
    indicators: [
      { key: 'core.speed.acceleration', name: 'Acceleration', weight: 0.25, description: 'First 20 metres from a standing start.' },
      { key: 'core.speed.max_sprint', name: 'Maximum sprint speed', weight: 0.25, description: 'Top-end speed over 100 metres.' },
      { key: 'core.speed.sustained', name: 'Sustained pace', weight: 0.3, description: 'Fast pace held for one to five kilometres.' },
      { key: 'core.speed.repeated_sprint', name: 'Repeated sprint ability', weight: 0.2, description: 'Reproducing sprints with short recovery.' },
    ],
  },
  {
    key: 'agility',
    name: 'Agility',
    layer: 'core',
    weight: 1,
    description: 'Changing direction quickly and under control.',
    indicators: [
      { key: 'core.agility.change_of_direction', name: 'Change of direction', weight: 1, description: 'T-test and 5-10-5 shuttle.' },
    ],
  },
  {
    key: 'mobility',
    name: 'Mobility',
    layer: 'core',
    weight: 1,
    description: 'Usable range of motion at the joints that matter most.',
    indicators: [
      { key: 'core.mobility.posterior_chain', name: 'Posterior chain', weight: 0.35, description: 'Hamstrings and lower back — sit and reach.' },
      { key: 'core.mobility.hips_ankles', name: 'Hips & ankles', weight: 0.35, description: 'Deep squat position.' },
      { key: 'core.mobility.shoulders', name: 'Shoulders', weight: 0.3, description: 'Overhead and behind-the-back reach.' },
    ],
  },
  {
    key: 'explosiveness',
    name: 'Explosiveness',
    layer: 'core',
    weight: 1,
    description: 'Producing force fast: jumps and power movements.',
    indicators: [
      { key: 'core.explosiveness.jump', name: 'Jump power', weight: 0.6, description: 'Vertical and broad jump.' },
      { key: 'core.explosiveness.power', name: 'Loaded / sprint power', weight: 0.4, description: 'Olympic lifts and peak sprint power.' },
    ],
  },
  {
    key: 'coordination',
    name: 'Coordination',
    layer: 'core',
    weight: 1,
    description: 'Balance, rhythm and body control.',
    indicators: [
      { key: 'core.coordination.balance', name: 'Balance', weight: 0.5, description: 'Single-leg stance, eyes closed.' },
      { key: 'core.coordination.rhythm', name: 'Rhythm & timing', weight: 0.5, description: 'Jump-rope turns in one minute.' },
    ],
  },
  {
    key: 'recovery',
    name: 'Recovery',
    layer: 'core',
    weight: 1,
    description: 'How well your body returns to baseline. Physiological markers only — recovery *habits* live in the lifestyle layer.',
    indicators: [
      { key: 'core.recovery.resting_hr', name: 'Resting heart rate', weight: 0.35, description: 'Morning resting pulse.' },
      { key: 'core.recovery.hrv', name: 'Heart-rate variability', weight: 0.3, description: 'RMSSD trend from a wearable.' },
      { key: 'core.recovery.hr_recovery', name: 'Heart-rate recovery', weight: 0.35, description: 'Drop in the first minute after hard effort.' },
    ],
  },
];

export interface LifestyleAttributeDef {
  key: string;
  name: string;
  layer: 'lifestyle';
  description: string;
  weight: number;
}

export const LIFESTYLE_ATTRIBUTES: readonly LifestyleAttributeDef[] = [
  { key: 'discipline', name: 'Discipline', layer: 'lifestyle', weight: 1.2, description: 'Showing up week after week. Saturates at a sustainable rhythm — more is not rewarded, and rest days cost nothing.' },
  { key: 'sleep_consistency', name: 'Sleep Consistency', layer: 'lifestyle', weight: 1, description: 'Regular bedtimes and nights inside a healthy 7–9 hour band.' },
  { key: 'recovery_habits', name: 'Recovery Habits', layer: 'lifestyle', weight: 0.9, description: 'Rest days, mobility work and deliberate recovery sessions.' },
  { key: 'nutrition_consistency', name: 'Nutrition Consistency', layer: 'lifestyle', weight: 0.9, description: 'Logging meals and staying hydrated regularly. Never scored on eating less.' },
];

export interface MindAttributeDef {
  key: string;
  name: string;
  layer: 'mind';
  description: string;
}

/** Scored from games played in the app (see config/games.ts and games/mind.ts). */
export const MIND_ATTRIBUTES: readonly MindAttributeDef[] = [
  { key: 'logic', name: 'Logic', layer: 'mind', description: 'Sudoku solved in the app over the last four weeks. Harder puzzles count for more. Not part of your power.' },
  { key: 'quickness', name: 'Quickness', layer: 'mind', description: 'Math sprints passed in the app over the last four weeks. Harder levels count for more. Not part of your power.' },
  { key: 'focus', name: 'Focus', layer: 'mind', description: 'How regularly you play: days with any game in the last four weeks, three a week for full marks. Not part of your power.' },
];

export const LIFESTYLE_CONFIG = {
  /** Window, in days, lifestyle attributes are computed over. */
  windowDays: 28,
  /** Weeks of training history considered for Discipline. */
  disciplineWeeks: 8,
  /** Training days per week at which Discipline saturates. Training more adds nothing. */
  targetActiveDaysPerWeek: 3,
  /** Healthy sleep band, hours. Outside the band scores lower on *both* sides. */
  sleepBandHours: [7, 9] as const,
  /** Bedtime spread (circular SD, minutes) considered fully regular / fully irregular. */
  bedtimeStdBest: 30,
  bedtimeStdWorst: 120,
  /** Nights logged in the window for full confidence. */
  sleepNightsForConfidence: 14,
  /** Recovery sessions per week at which Recovery Habits saturates. */
  recoverySessionsPerWeek: 2,
  /** Most consecutive training days before the rest-pattern component starts dropping. */
  maxConsecutiveHardDays: 6,
  /** Days per week with a nutrition log at which Nutrition Consistency saturates. */
  nutritionDaysPerWeek: 5,
  /** Daily water target, ml per kg of bodyweight (default bodyweight 70 kg). */
  hydrationMlPerKg: 30,
  defaultHydrationMl: 2000,
  /** Lifestyle attributes blend toward this prior when data is thin. */
  prior: 25,
} as const;

export const MASTERY_TIERS: readonly { minHours: number; name: string }[] = [
  { minHours: 0, name: 'Untested' },
  { minHours: 1, name: 'Novice' },
  { minHours: 20, name: 'Initiate' },
  { minHours: 100, name: 'Adept' },
  { minHours: 400, name: 'Veteran' },
  { minHours: 1000, name: 'Master' },
  { minHours: 2500, name: 'Grandmaster' },
];

export function masteryTier(hours: number): string {
  let tier = MASTERY_TIERS[0]!.name;
  for (const t of MASTERY_TIERS) if (hours >= t.minHours) tier = t.name;
  return tier;
}

export const MASTERY_CONFIG = {
  /** Minutes of one activity that can be credited toward mastery. */
  maxCreditedMinutesPerActivity: 150,
  /** Minutes per discipline per day that can be credited. */
  maxCreditedMinutesPerDay: 210,
} as const;
