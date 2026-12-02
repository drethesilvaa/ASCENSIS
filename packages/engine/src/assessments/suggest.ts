import { BASELINE_BATTERY, BASELINE_BATTERY_ADAPTIVE, STARTER_TEST, STARTER_TEST_ADAPTIVE } from '../config/assessment-guide.js';
import { assessmentTypesForIndicator, getAssessmentType } from '../config/assessments.js';
import { CORE_ATTRIBUTES, type AttributeDef } from '../config/attributes.js';
import { isLadderAssessment, SPECIALIZATION_ATTRIBUTES } from '../config/disciplines.js';
import { XP_RULES } from '../config/xp.js';
import { addDays } from '../util/math.js';
import { RUN_DISTANCES } from '../activities/derive.js';
import { POTENTIAL_CONFIG } from '../potential/estimate.js';
import type { RankEvaluation } from '../types.js';

/**
 * Suggesting tests and saying what they are worth, before the athlete takes one.
 *
 * Pure functions over data the app already has (the overview, the catalogue),
 * so the phone and the server describe a test the same way. Nothing here
 * scores, pays or changes anything.
 */

const DAY_MS = 86_400_000;

const ALL_ATTRIBUTES: readonly AttributeDef[] = [...CORE_ATTRIBUTES, ...SPECIALIZATION_ATTRIBUTES];

/** Core and specialization attributes a test informs, in catalogue order. */
export function attributesForAssessment(typeKey: string): AttributeDef[] {
  const def = getAssessmentType(typeKey);
  if (!def) return [];
  const keys = new Set(def.indicators.map((i) => i.key));
  return ALL_ATTRIBUTES.filter((a) => a.indicators.some((i) => keys.has(i.key)));
}

/** A test the athlete can actually take from the form: not a belt ladder, not measured only from training. */
function takeable(typeKey: string): boolean {
  const def = getAssessmentType(typeKey);
  if (!def || isLadderAssessment(def.key)) return false;
  return def.standardized || def.inputKind === 'rating' || def.inputKind === 'load';
}

export interface StarterOptions {
  adaptive?: boolean;
  /** Attributes the athlete marked not applicable: no test is suggested for them. */
  notApplicable?: readonly string[];
}

/**
 * The one test to open for an attribute: the fixed starter for core
 * attributes (seated for adaptive athletes), otherwise the first standardized
 * test that measures it, then the first rating. Null when there is none, or
 * the attribute is not applicable.
 */
export function starterTestFor(attributeKey: string, options: StarterOptions = {}): string | null {
  if (options.notApplicable?.includes(attributeKey)) return null;
  const fixed = (options.adaptive ? STARTER_TEST_ADAPTIVE[attributeKey] : undefined) ?? STARTER_TEST[attributeKey];
  if (fixed) return fixed;
  const attribute = ALL_ATTRIBUTES.find((a) => a.key === attributeKey);
  if (!attribute) return null;
  const types = [...new Map(attribute.indicators.flatMap((i) => assessmentTypesForIndicator(i.key)).map((t) => [t.key, t])).values()].filter((t) => takeable(t.key));
  return (types.find((t) => t.standardized) ?? types[0])?.key ?? null;
}

/** The baseline tests for this athlete, without any for attributes they marked not applicable. */
export function baselineBattery(options: StarterOptions = {}): string[] {
  const battery = options.adaptive ? BASELINE_BATTERY_ADAPTIVE : BASELINE_BATTERY;
  const skip = new Set(options.notApplicable ?? []);
  return battery.filter((key) => {
    const core = attributesForAssessment(key).filter((a) => a.layer === 'core');
    return core.length === 0 || core.some((a) => !skip.has(a.key));
  });
}

export interface RankTestGap {
  rankKey: string;
  name: string;
  /** Distinct standardized tests on record, and how many the next rank needs. */
  have: number;
  need: number;
  /** True when tests are the only thing between the athlete and the next rank. */
  onlyBlocker: boolean;
}

/** The next rank's test requirement, when it is not met yet. */
export function rankTestGap(next: RankEvaluation['next'] | null | undefined): RankTestGap | null {
  const req = next?.requirements.find((r) => r.key === 'standardized_assessments');
  if (!next || !req || req.met) return null;
  return {
    rankKey: next.rankKey,
    name: next.name,
    have: Number(req.current),
    need: Number(req.required),
    onlyBlocker: next.requirements.every((r) => r.met || r.key === 'standardized_assessments'),
  };
}

export interface RewardPreviewInput {
  typeKey: string;
  /** ISO instant. */
  now: string;
  /** When XP was last paid for this test type (ISO), if ever. */
  lastPaidAt?: string | null;
  /** Assessment XP payments already made today. */
  paidToday?: number;
  /** The athlete's current attributes (from the overview). */
  attributes: readonly { key: string; name: string; layer: string; current: number | null }[];
  /** The next rank, from the overview. */
  nextRank?: RankEvaluation['next'] | null;
  /** This type is already on record as a standardized result, so it does not add to the rank count. */
  alreadyStandardized?: boolean;
}

export interface RewardPreview {
  /** XP the next result would earn (0 when on cooldown or over today's cap). */
  xp: number;
  /** Days until XP is paid again for this type; null when it is paid now or the cap is only today's. */
  xpInDays: number | null;
  /** Attributes it fills in (`current` null) or updates. */
  attributes: { key: string; name: string; current: number | null }[];
  /** The next rank's test requirement, and whether this test would count toward it. */
  rankGate: (RankTestGap & { counts: boolean }) | null;
  /** Core attributes still to assess before potential is shown, after this test (0 when shown). */
  potentialLeft: number;
}

/** What taking a test is worth, worked out before the athlete takes it. */
export function testRewardPreview(input: RewardPreviewInput): RewardPreview {
  const def = getAssessmentType(input.typeKey);
  const R = XP_RULES.assessment;
  let xp = 0;
  let xpInDays: number | null = null;
  const elapsedDays = input.lastPaidAt ? (Date.parse(input.now) - Date.parse(input.lastPaidAt)) / DAY_MS : Infinity;
  if (elapsedDays < R.cooldownDays) xpInDays = Math.max(1, Math.ceil(R.cooldownDays - elapsedDays));
  else if ((input.paidToday ?? 0) < R.maxPerDay) xp = R.xp;

  const informed = attributesForAssessment(input.typeKey);
  const byKey = new Map(input.attributes.map((a) => [a.key, a]));
  const attributes = informed
    .filter((a) => byKey.has(a.key))
    .map((a) => ({ key: a.key, name: byKey.get(a.key)!.name, current: byKey.get(a.key)!.current }));

  const gap = rankTestGap(input.nextRank);
  const rankGate = gap ? { ...gap, counts: !!def?.standardized && !input.alreadyStandardized } : null;

  const core = input.attributes.filter((a) => a.layer === 'core');
  const assessed = new Set(core.filter((a) => a.current !== null).map((a) => a.key));
  for (const a of informed) if (a.layer === 'core' && byKey.has(a.key)) assessed.add(a.key);
  const potentialLeft = Math.max(0, POTENTIAL_CONFIG.minAssessedForBand - assessed.size);

  return { xp, xpInDays, attributes, rankGate, potentialLeft };
}

/**
 * The 10-minute baseline's XP exemption: open on the athlete's first baseline
 * day (no baseline payment yet, or the first one was today), closed after.
 * `firstBaselineDay` is the local date of the first XP entry paid under it.
 */
export function baselineExemptionOpen(firstBaselineDay: string | null | undefined, today: string): boolean {
  return !firstBaselineDay || firstBaselineDay === today;
}

/** How many assessment XP payments a day allows for this result. */
export function assessmentDailyCap(inBaseline: boolean, exemptionOpen: boolean): number {
  return inBaseline && exemptionOpen ? XP_RULES.assessment.baselineMaxPerDay : XP_RULES.assessment.maxPerDay;
}

// ───────────────────────── Due tests (quests, reminders) ─────────────────────────

/** An explicit result the athlete recorded (not derived from an activity). */
export interface TakenTest {
  typeKey: string;
  /** The result's local date (YYYY-MM-DD). */
  localDate: string;
  source?: string;
}

/** Sources that count as a standardized result. Wearable imports refresh on their own and are left out. */
const STANDARDIZED_SOURCES = new Set(['standardized_test', 'verified_competition']);
const TAKEN_SOURCES = new Set(['standardized_test', 'verified_competition', 'self_reported']);

/** The key of the weekly quest "take a test". */
export const TEST_QUEST_KEY = 'weekly_assessment';

export interface DueRetest {
  typeKey: string;
  /** Days since the latest result. */
  days: number;
  /** Days past the type's retest interval (0 = due today). */
  overdue: number;
}

/**
 * Tests the athlete has taken (standardized protocols only) whose retest
 * interval has passed, most overdue first.
 */
export function dueRetests(taken: readonly TakenTest[], today: string): DueRetest[] {
  const latest = new Map<string, string>();
  for (const t of taken) {
    if (t.source && !TAKEN_SOURCES.has(t.source)) continue;
    const def = getAssessmentType(t.typeKey);
    if (!def?.standardized) continue;
    const seen = latest.get(t.typeKey);
    if (!seen || t.localDate > seen) latest.set(t.typeKey, t.localDate);
  }
  const due: DueRetest[] = [];
  for (const [typeKey, last] of latest) {
    const def = getAssessmentType(typeKey)!;
    const dueOn = addDays(last, def.retestDays);
    if (dueOn > today) continue;
    const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last}T12:00:00Z`)) / 86_400_000);
    due.push({ typeKey, days, overdue: days - def.retestDays });
  }
  return due.sort((a, b) => b.overdue - a.overdue || a.typeKey.localeCompare(b.typeKey));
}

/**
 * Whether this week's quests should include "take a test" (R6): the athlete
 * has no standardized result yet, or a test they took is ready to retest.
 */
export function testQuestDue(taken: readonly TakenTest[], today: string): boolean {
  const hasStandardized = taken.some((t) => !t.source || STANDARDIZED_SOURCES.has(t.source));
  return !hasStandardized || dueRetests(taken, today).length > 0;
}


// ───────────────────────── Confirm a training result (R8) ─────────────────────────

/** A result derived from a logged session, as the activity detail lists it. */
export interface DerivedResult {
  typeKey: string;
  rawValue: number;
  source?: string;
}

export interface ConfirmableResult {
  typeKey: string;
  rawValue: number;
  /** Short name for the sentence: "5 km", "400 m", or the test's name. */
  label: string;
  /** Distance tests ask "all-out on a flat course"; the others "a max effort". */
  kind: 'distance' | 'effort';
}

const SWIM_LABELS: Record<string, string> = { swim_400m: '400 m', swim_100m: '100 m' };
/** Which derived result to offer first: the race distance, then the swim, then the rest. */
const CONFIRM_ORDER = [...RUN_DISTANCES.map((d) => d.type).reverse(), 'swim_400m', 'swim_100m', 'ftp_wkg', 'max_pullups', 'max_pushups', 'dead_hang', 'plank_hold'];

/**
 * The one result from a logged session worth recording as a test: a training
 * value that has a standardized test of its own (a 5 km time from a run, max
 * push-ups from a set). Estimated 1RMs are left out: a typed-in lift is never
 * standardized, so confirming one would not change its weight.
 */
export function confirmableResult(results: readonly DerivedResult[]): ConfirmableResult | null {
  const candidates = results
    .filter((r) => getAssessmentType(r.typeKey)?.standardized && r.source !== 'standardized_test' && r.source !== 'verified_competition')
    .filter((r) => CONFIRM_ORDER.includes(r.typeKey))
    .sort((a, b) => CONFIRM_ORDER.indexOf(a.typeKey) - CONFIRM_ORDER.indexOf(b.typeKey));
  const pick = candidates[0];
  if (!pick) return null;
  const run = RUN_DISTANCES.find((d) => d.type === pick.typeKey);
  const label = run?.label ?? SWIM_LABELS[pick.typeKey] ?? getAssessmentType(pick.typeKey)!.name;
  return { typeKey: pick.typeKey, rawValue: pick.rawValue, label, kind: run || SWIM_LABELS[pick.typeKey] ? 'distance' : 'effort' };
}
