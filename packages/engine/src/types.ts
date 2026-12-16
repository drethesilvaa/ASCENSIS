import type { BjjSession } from './bjj/bjj.js';
import type { ProtectedDates } from './lifestyle/protected.js';

/**
 * Shared domain types for the Ascensis progression engine.
 * Nothing here depends on a database, a transport or a UI framework.
 */

// ───────────────────────── Athlete ─────────────────────────

export type Sex = 'male' | 'female' | 'unspecified';

export interface AthleteProfile {
  sex: Sex;
  birthYear?: number | null;
  bodyweightKg?: number | null;
  heightCm?: number | null;
  /** Personal sleep target in hours (A8); the healthy band follows it. */
  sleepTargetHours?: number | null;
  /** Personal daily water target in ml; the bodyweight formula applies when null. */
  hydrationTargetMl?: number | null;
}

// ───────────────────────── Activities ─────────────────────────

export type ActivityCategory = 'fitness' | 'sport' | 'lifestyle';
/**
 * `import`: an uploaded file (CSV history, edition transfer), trusted like `manual`.
 * `live`: recorded on the app's live screen, also trusted like `manual`. See activities/sources.ts.
 */
export type ActivitySource = 'manual' | 'live' | 'import' | 'apple_health' | 'health_connect' | 'wearable';
export type ActivityValidationStatus = 'accepted' | 'flagged' | 'rejected' | 'duplicate';

export interface StrengthSet {
  exerciseKey: string;
  reps: number;
  weightKg: number;
  /** Seconds, for isometric holds (plank, dead hang). */
  holdSec?: number | null;
  /** Metres covered: rowing, running, carries, sleds. A cardio or carry set stores 1 rep. */
  distanceM?: number | null;
  /** Calories on an erg or bike. */
  calories?: number | null;
  /** How the set was done (SET_STYLES). */
  style?: string | null;
  /** Tempo, "31X1". */
  tempo?: string | null;
  /** Load as a percentage of the athlete's one-rep max, as prescribed. */
  percent1rm?: number | null;
  /** Box or target height. */
  heightCm?: number | null;
  /** The rest of a barbell complex ("+ 2 front squats + 1 jerk"). */
  complex?: string | null;
  rpe?: number | null;
  /**
   * Effort on the app's 0–100 scale. The API converts it to `rpe` on write and
   * adds it back from `rpe` on read; the engine itself only reads `rpe`.
   */
  effort?: number | null;
  restSec?: number | null;
  isWarmup?: boolean;
  /** Written by the server from a WOD's movements (activities/wod-sets.ts). */
  fromWod?: boolean;
}

export interface FoodEntry {
  name: string;
  kcal?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
}

export interface Meal {
  name: string;
  items?: FoodEntry[];
}

export interface ActivityMetrics {
  /** Total steps recorded for a standalone Health Connect day summary. */
  steps?: number | null;
  distanceKm?: number | null;
  avgHeartRate?: number | null;
  maxHeartRate?: number | null;
  /** Heart rate through the session, [seconds from start, bpm], at most 180 averaged points (activities/heartRate.ts). */
  hrSeries?: ReadonlyArray<readonly [number, number]> | null;
  /** Time spent across the pitch, from the GPS samples (geo/heatmap.ts). Private to the athlete. */
  heatmap?: import('./geo/heatmap.js').Heatmap | null;
  /** Players a side the athlete says was played, for the drawn football pitch (geo/pitch.ts). */
  pitchFormat?: import('./geo/pitch.js').FootballFormat | null;
  /** How a match went, for team and racket sports (activities/match.ts). */
  match?: import('./activities/match.js').MatchDetails | null;
  /** Rate of perceived exertion, 1–10. */
  rpe?: number | null;
  elevationGainM?: number | null;
  avgPowerW?: number | null;
  /** Active energy the recording device measured. Shown to the athlete; never scored. */
  caloriesKcal?: number | null;
  /** Per-kilometre split times in seconds (running). */
  splitsSecPerKm?: number[] | null;
  sets?: StrengthSet[] | null;
  /** Sleep quality 1–5 (optional). */
  sleepQuality?: number | null;
  meals?: Meal[] | null;
  waterMl?: number | null;
  /** Free label for "other sport", recovery modality or a custom habit. */
  label?: string | null;
  /** Climbing: the hardest grade of the session, as the athlete writes it. */
  grade?: string | null;
  rounds?: number | null;
  /** WOD format, scaling and score (activities/wod.ts). */
  wod?: import('./activities/wod.js').WodResult | null;
  /** Brazilian Jiu-Jitsu: rolls, gi or no-gi, technique of the day, competition (bjj/bjj.ts). */
  bjj?: BjjSession | null;
}

/** An activity as submitted (before validation). */
export interface ActivityInput {
  typeKey: string;
  /** ISO-8601 instant. */
  startedAt: string;
  durationSec: number;
  source: ActivitySource;
  metrics: ActivityMetrics;
  /** Indoor: treadmill, trainer, pool. Indoor rides have no real distance, so they make no distance evidence. */
  indoor?: boolean;
  /** Motor- or machine-assisted (e-bike, assisted machine): recorded and paid XP, but never evidence or records. */
  assisted?: boolean;
  /** Legs of one brick / multi-sport session share an id and count as a single session for XP. */
  sessionGroupId?: string | null;
}

/** An activity as stored and fed back into the engine. */
export interface ActivityRecord extends ActivityInput {
  id: string;
  /** Calendar day in the athlete's own timezone, YYYY-MM-DD. */
  localDate: string;
  /** When the record was created in Ascensis (ISO). */
  loggedAt: string;
  validationStatus: ActivityValidationStatus;
}

export type IssueSeverity = 'error' | 'warning';

export interface ValidationIssue {
  code: string;
  severity: IssueSeverity;
  message: string;
  field?: string;
}

export interface ActivityValidationResult {
  status: Exclude<ActivityValidationStatus, 'duplicate'>;
  issues: ValidationIssue[];
}

// ───────────────────────── Evidence / assessments ─────────────────────────

/**
 * Where a measurement came from. Ordered roughly by how much the engine
 * trusts it (see config/confidence.ts for the actual weights).
 */
export type EvidenceSource =
  | 'verified_competition'
  | 'standardized_test'
  | 'wearable_import'
  | 'workout_record'
  | 'manual_activity'
  | 'self_reported';

export type EvidenceValidationStatus = 'pending' | 'accepted' | 'flagged' | 'rejected' | 'verified';

/** A scored measurement attached to exactly one assessment type. */
export interface Evidence {
  id: string;
  assessmentType: string;
  rawValue: number;
  unit: string;
  /** Normalised game score, 0–100. */
  score: number;
  /** ISO-8601 instant of the measurement. */
  measuredAt: string;
  source: EvidenceSource;
  validationStatus: EvidenceValidationStatus;
  disciplineKey?: string | null;
  /** Activity that produced this evidence, when it was derived automatically. */
  activityId?: string | null;
}

export type ConfidenceLevel = 'none' | 'provisional' | 'developing' | 'established';
export type Freshness = 'none' | 'fresh' | 'aging' | 'stale' | 'expired';

// ───────────────────────── Attributes ─────────────────────────

export type AttributeLayer = 'core' | 'specialization' | 'lifestyle' | 'mind';

/** A game played in the app (config/games.ts). */
export interface GameResultRecord {
  gameKey: string;
  level: string;
  /** Points it was credited with (a math sprint below the pass mark earns 0). Absent on older records: the level's points. */
  points?: number;
  /** The athlete's calendar day of the solve (YYYY-MM-DD). */
  localDate: string;
  /** ISO instant of the solve. */
  solvedAt: string;
}

export interface IndicatorResult {
  key: string;
  name: string;
  weight: number;
  /** null when there is no usable evidence. */
  current: number | null;
  peak: number | null;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  freshness: Freshness;
  lastEvidenceAt: string | null;
  /** Evidence ids that determined the current value. */
  evidenceIds: string[];
  /** Best evidence source feeding the current value. */
  bestSource: EvidenceSource | null;
  /** Confidence of the peak value (evidence quality only, no freshness). */
  peakConfidence: number;
  peakAt: string | null;
  /** Two recent test results of the same kind disagree strongly. */
  conflicting: boolean;
}

export interface AttributeResult {
  key: string;
  name: string;
  layer: AttributeLayer;
  disciplineKey: string | null;
  /** Estimated current capability, 0–100. null = not yet assessed. */
  current: number | null;
  /** Highest validated capability ever demonstrated, 0–100. */
  peak: number | null;
  peakAt: string | null;
  /** Accumulated practice. Never decreases with time. */
  masteryHours: number;
  /** Unit of `masteryHours`: credited hours (core/specialization) or logged days (lifestyle, mind). */
  masteryUnit: 'hours' | 'days';
  masteryTier: string;
  /** 0–1. Separate from the score itself. */
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  freshness: Freshness;
  lastEvidenceAt: string | null;
  needsReassessment: boolean;
  /** Share of indicator weight that has evidence, 0–1. */
  coverage: number;
  /** Confidence-adjusted value used inside the power formula. */
  effective: number;
  /** Confidence-adjusted peak value, used for rank power. */
  peakEffective: number;
  indicators: IndicatorResult[];
}

// ───────────────────────── Power ─────────────────────────

export interface PowerTerm {
  key: string;
  label: string;
  value: number;
  weight: number;
  contribution: number;
  note?: string;
}

export interface SpecializationPower {
  disciplineKey: string;
  name: string;
  /** 0–1000. */
  power: number;
  index: number;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  terms: PowerTerm[];
}

export interface PowerResult {
  formulaVersion: string;
  /** 0–10 000. RPG composite; not a universal measure of athletic ability. */
  overall: number;
  /** 0–1000. */
  physical: number;
  specializations: SpecializationPower[];
  /** 0–100 indices before scaling. */
  physicalIndex: number;
  specializationIndex: number;
  lifestyleIndex: number;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  /** Human-readable trace of how the numbers were produced. */
  breakdown: {
    physical: PowerTerm[];
    specialization: PowerTerm[];
    lifestyle: PowerTerm[];
    overall: PowerTerm[];
  };
}

// ───────────────────────── Ranks / evolution / classes ─────────────────────────

export interface RequirementCheck {
  key: string;
  label: string;
  met: boolean;
  current: number | string;
  required: number | string;
}

export interface RankEvaluation {
  rankKey: string;
  rankIndex: number;
  /** Peak-based power the rank is judged on (see docs/PROGRESSION.md). */
  rankPower: number;
  next: {
    rankKey: string;
    name: string;
    requirements: RequirementCheck[];
    /** 0–1 share of requirements satisfied. */
    progress: number;
  } | null;
}

export interface EvolutionOption {
  raceKey: string;
  name: string;
  stage: number;
  eligible: boolean;
  requirements: RequirementCheck[];
}

/** One profile on the full path, whether or not it can be taken from where the athlete is now. */
export interface EvolutionPathStep extends EvolutionOption {
  /** True when it can be taken from the current profile (the same as being in `evolutions`). */
  reachable: boolean;
}

export interface ClassAffinity {
  classKey: string;
  name: string;
  /** 0–100. */
  affinity: number;
  unlocked: boolean;
  /** `assessed` is missing on snapshots made before it existed. */
  drivers: { attributeKey: string; value: number; weight: number; assessed?: boolean }[];
  /** What the class still needs, so a locked class can say why. Missing on snapshots made before it existed. */
  requirement?: {
    unlockAffinity: number;
    /** Drivers that must be assessed, capped at how many apply. */
    minAssessed: number;
    assessed: number;
    /** Drivers that must be assessed whatever the others say, and are not yet. */
    missingRequired: string[];
  };
}

// ───────────────────────── Potential ─────────────────────────

export interface PotentialEstimate {
  /** 0–100, estimated room for improvement, not a biological ceiling. */
  score: number;
  band: 'uncharted' | 'vast' | 'high' | 'steady' | 'refined';
  /** Projected Overall Power in 12 weeks if the recent trend holds. */
  projectedOverall: number;
  confidence: number;
  drivers: { key: string; label: string; impact: number }[];
  disclaimer: string;
}

// ───────────────────────── Reassessment / rediscovery ─────────────────────────

export type ReassessmentReason =
  | 'never_assessed'
  | 'stale_evidence'
  | 'discipline_shift'
  | 'returning_discipline'
  | 'conflicting_evidence'
  | 'user_requested';

export interface ReassessmentPrompt {
  attributeKey: string;
  reason: ReassessmentReason;
  message: string;
  suggestedAssessments: string[];
  priority: number;
}

export interface RediscoveryState {
  disciplineKey: string;
  active: boolean;
  /** XP multiplier while the rediscovery window is open (never a stat boost). */
  xpMultiplier: number;
  startedAt: string | null;
  endsAt: string | null;
  masteryHours: number;
  gapDays: number;
}

// ───────────────────────── Milestones ─────────────────────────

export type MilestoneVerification = 'self_reported' | 'pending' | 'verified' | 'rejected';

export interface MilestoneRecord {
  id: string;
  disciplineKey: string;
  kind: 'belt' | 'competition' | 'certification' | 'event';
  key: string;
  achievedAt: string;
  verification: MilestoneVerification;
  data?: Record<string, unknown>;
}

// ───────────────────────── Progression (orchestrator) ─────────────────────────

export interface DisciplineEnrollment {
  key: string;
  isPrimary: boolean;
  /** Self-declared years of prior practice (recognised, never converted to power). */
  declaredYears?: number | null;
}

export interface ProgressionInput {
  /** ISO instant the calculation is evaluated at. Makes runs reproducible. */
  now: string;
  /** The athlete's current calendar day (YYYY-MM-DD, their timezone). */
  today: string;
  /** Current race of the character, for evolution eligibility. */
  currentRaceKey?: string;
  profile: AthleteProfile;
  disciplines: DisciplineEnrollment[];
  activities: ActivityRecord[];
  evidence: Evidence[];
  milestones: MilestoneRecord[];
  totalXp: number;
  /** Overall power history, oldest first, used for trend estimation. */
  powerHistory?: { at: string; overall: number }[];
  /** Attribute keys the user explicitly asked to reassess. */
  requestedReassessments?: string[];
  /** Pause periods (A10): time inside them does not age evidence. */
  pauses?: { from: string; to: string | null }[];
  /**
   * Attributes marked not applicable (A14, adaptive athletes): left out of
   * power, rank and evolution requirements and class affinities instead of
   * being counted at the neutral prior, and never prompted for retests.
   */
  notApplicable?: string[];
  /** Puzzles solved in the app; they feed the Mind layer only. */
  gameResults?: GameResultRecord[];
  /**
   * Protected days (`YYYY-MM-DD`): intentional rest for Recovery Habits. Discipline is
   * unchanged. Never shown or returned; results look like those of ordinary rest days.
   */
  protectedDates?: ProtectedDates;
}

export interface LevelInfo {
  level: number;
  totalXp: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progress: number;
}

export interface ProgressionResult {
  engineVersion: string;
  evaluatedAt: string;
  level: LevelInfo;
  attributes: AttributeResult[];
  power: PowerResult;
  rank: RankEvaluation;
  potential: PotentialEstimate;
  classes: ClassAffinity[];
  evolutions: EvolutionOption[];
  /** Every profile except the starting one, with its requirements checked. Missing on snapshots made before it existed. */
  evolutionPath?: EvolutionPathStep[];
  reassessments: ReassessmentPrompt[];
  rediscovery: RediscoveryState[];
  disciplineMastery: { disciplineKey: string; name: string; hours: number; tier: string; lastActivityAt: string | null }[];
}
