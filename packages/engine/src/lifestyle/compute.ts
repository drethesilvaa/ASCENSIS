import { getActivityType } from '../config/activities.js';
import { LIFESTYLE_ATTRIBUTES, LIFESTYLE_CONFIG as C, masteryTier } from '../config/attributes.js';
import { confidenceLevel } from '../config/confidence.js';
import type { ActivityRecord, AthleteProfile, AttributeResult } from '../types.js';
import type { ProtectedDates } from './protected.js';
import { addDays, circularStdMinutes, clamp, localDateToMs, mean, round, toMs, DAY_MS } from '../util/math.js';

const counted = (a: ActivityRecord): boolean => a.validationStatus === 'accepted' || a.validationStatus === 'flagged';

/** Bounds for a personal water target, in ml. */
export const MIN_HYDRATION_TARGET_ML = 500;
export const MAX_HYDRATION_TARGET_ML = 6000;

export function hydrationTargetMl(profile: AthleteProfile): number {
  const own = profile.hydrationTargetMl;
  if (own) return clamp(Math.round(own), MIN_HYDRATION_TARGET_ML, MAX_HYDRATION_TARGET_ML);
  return profile.bodyweightKg ? Math.round(profile.bodyweightKg * C.hydrationMlPerKg) : C.defaultHydrationMl;
}

/** Lowest personal sleep target accepted: below this the band would reward chronic short sleep. */
export const MIN_SLEEP_TARGET_HOURS = 6;
export const MAX_SLEEP_TARGET_HOURS = 10;

/**
 * The athlete's sleep band (A8, D13). Default 7–9 h; with a personal target
 * (shift work, new parents) it is target − 0.5 h to target + 1.5 h, with the
 * target kept between 6 and 10 h.
 */
export function sleepBand(profile?: Pick<AthleteProfile, 'sleepTargetHours'> | null): readonly [number, number] {
  const t = profile?.sleepTargetHours;
  if (!t) return C.sleepBandHours;
  const target = clamp(t, MIN_SLEEP_TARGET_HOURS, MAX_SLEEP_TARGET_HOURS);
  return [target - 0.5, target + 1.5] as const;
}

/** Score for one night: 1 inside the healthy band, falling off on both sides. */
export function sleepDurationScore(hours: number, band: readonly [number, number] = C.sleepBandHours): number {
  const [lo, hi] = band;
  if (hours >= lo && hours <= hi) return 1;
  if (hours < lo) return clamp((hours - 4) / (lo - 4), 0, 1);
  return clamp((12 - hours) / (12 - hi), 0, 1);
}

interface LifestyleValue {
  value: number | null;
  confidence: number;
  days: number;
  lastAt: string | null;
}

/** Seven-day windows ending today, most recent first: [today-6 … today], [today-13 … today-7], … */
function windows(today: string, count: number): { start: string; end: string }[] {
  return Array.from({ length: count }, (_, k) => ({ start: addDays(today, -7 * k - 6), end: addDays(today, -7 * k) }));
}

const inRange = (date: string, start: string, end: string): boolean => date >= start && date <= end;

function lastOf(activities: readonly ActivityRecord[]): string | null {
  return activities.reduce<string | null>((l, a) => (!l || a.startedAt > l ? a.startedAt : l), null);
}

/**
 * Discipline: training regularity over up to eight weeks.
 * Each 7-day window scores min(1, activeDays / 3). Training a fourth, fifth
 * or seventh day adds nothing, and a week with three sessions and four rest
 * days is a perfect week. Only windows since the first logged session count,
 * so a new athlete is not marked down for the time before they started.
 */
function discipline(activities: readonly ActivityRecord[], today: string): LifestyleValue {
  const training = activities.filter((a) => counted(a) && getActivityType(a.typeKey)?.isTraining);
  if (training.length === 0) return { value: null, confidence: 0, days: 0, lastAt: null };
  const dates = new Set(training.map((a) => a.localDate));
  const first = [...dates].sort()[0]!;
  const recency = [1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4];

  let weightSum = 0;
  let scoreSum = 0;
  windows(today, C.disciplineWeeks).forEach((w, k) => {
    if (w.end < first) return;
    let active = 0;
    for (const d of dates) if (inRange(d, w.start, w.end)) active++;
    const weight = recency[k] ?? 0.4;
    weightSum += weight;
    scoreSum += weight * Math.min(1, active / C.targetActiveDaysPerWeek);
  });
  const weeksOfHistory = (localDateToMs(today) - localDateToMs(first)) / (7 * DAY_MS) + 1;
  return {
    value: weightSum > 0 ? (scoreSum / weightSum) * 100 : null,
    confidence: clamp(weeksOfHistory / 4, 0.25, 1),
    days: dates.size,
    lastAt: lastOf(training),
  };
}

/**
 * Sleep Consistency: half duration (inside 7–9 h), half bedtime regularity.
 * Sleeping less is never rewarded: the duration score peaks inside the band.
 */
function sleepConsistency(activities: readonly ActivityRecord[], today: string, band: readonly [number, number]): LifestyleValue {
  const start = addDays(today, -(C.windowDays - 1));
  const all = activities.filter((a) => counted(a) && a.typeKey === 'sleep');
  const nights = all.filter((a) => inRange(a.localDate, start, today));
  if (nights.length === 0) return { value: null, confidence: 0, days: new Set(all.map((a) => a.localDate)).size, lastAt: lastOf(all) };

  const durationScore = mean(nights.map((n) => sleepDurationScore(n.durationSec / 3600, band)));
  let regularity = durationScore;
  if (nights.length >= 3) {
    // Circular SD is unaffected by timezone offset, so UTC minutes are fine.
    const minutes = nights.map((n) => {
      const d = new Date(toMs(n.startedAt));
      return d.getUTCHours() * 60 + d.getUTCMinutes();
    });
    const sd = circularStdMinutes(minutes);
    regularity = clamp((C.bedtimeStdWorst - sd) / (C.bedtimeStdWorst - C.bedtimeStdBest), 0, 1);
  }
  return {
    value: (0.5 * durationScore + 0.5 * regularity) * 100,
    confidence: clamp(nights.length / C.sleepNightsForConfidence, 0, 1),
    days: new Set(all.map((a) => a.localDate)).size,
    lastAt: lastOf(all),
  };
}

/**
 * Recovery Habits: rest is part of training.
 * Per 7-day window: half for taking at least one rest day and not stringing
 * together more than six hard days, half for deliberate recovery sessions
 * (mobility, stretching, recovery), saturating at two a week.
 */
function recoveryHabits(activities: readonly ActivityRecord[], today: string, protectedDates?: ProtectedDates): LifestyleValue {
  const start = addDays(today, -(C.windowDays - 1));
  const recent = activities.filter((a) => counted(a) && inRange(a.localDate, start, today));
  // A protected day is an intentional rest day, even with a light session logged on it:
  // it never counts as a hard day in a run of hard days. It only ever prevents a loss;
  // it scores exactly like an ordinary rest day and is never a reason for extra points.
  const trainingDates = new Set(recent.filter((a) => getActivityType(a.typeKey)?.isTraining).map((a) => a.localDate));
  const hardDates = new Set([...trainingDates].filter((d) => !protectedDates?.has(d)));
  const recoverySessions = recent.filter((a) => getActivityType(a.typeKey)?.isRecovery);
  const allRecovery = activities.filter((a) => counted(a) && getActivityType(a.typeKey)?.isRecovery);
  if (trainingDates.size === 0 && recoverySessions.length === 0) {
    return { value: null, confidence: 0, days: new Set(allRecovery.map((a) => a.localDate)).size, lastAt: lastOf(allRecovery) };
  }

  // Longest run of consecutive training days inside the window.
  let longest = 0;
  let run = 0;
  for (let i = C.windowDays - 1; i >= 0; i--) {
    if (hardDates.has(addDays(today, -i))) {
      run++;
      longest = Math.max(longest, run);
    } else run = 0;
  }
  const streakOk = longest <= C.maxConsecutiveHardDays;

  const scores = windows(today, 4).map((w) => {
    let trainingDays = 0;
    for (const d of hardDates) if (inRange(d, w.start, w.end)) trainingDays++;
    const rest = trainingDays <= 6 && streakOk ? 1 : 0;
    const sessions = recoverySessions.filter((a) => inRange(a.localDate, w.start, w.end)).length;
    return 0.5 * rest + 0.5 * Math.min(1, sessions / C.recoverySessionsPerWeek);
  });
  return {
    value: mean(scores) * 100,
    confidence: clamp((trainingDates.size + recoverySessions.length) / 8, 0, 1),
    days: new Set(allRecovery.map((a) => a.localDate)).size,
    lastAt: lastOf(allRecovery.length ? allRecovery : recent),
  };
}

/**
 * Nutrition Consistency: showing up, not eating less.
 * 60% logging meals on at least five days a week, 40% reaching the water
 * target on at least five days a week. Calories are never scored.
 */
function nutritionConsistency(activities: readonly ActivityRecord[], today: string, profile: AthleteProfile): LifestyleValue {
  const start = addDays(today, -(C.windowDays - 1));
  const all = activities.filter((a) => counted(a) && (a.typeKey === 'nutrition' || a.typeKey === 'hydration'));
  const recent = all.filter((a) => inRange(a.localDate, start, today));
  const allDays = new Set(all.map((a) => a.localDate)).size;
  if (recent.length === 0) return { value: null, confidence: 0, days: allDays, lastAt: lastOf(all) };

  const target = hydrationTargetMl(profile);
  const mealDays = new Set(recent.filter((a) => a.typeKey === 'nutrition' && (a.metrics.meals?.length ?? 0) > 0).map((a) => a.localDate));
  const water = new Map<string, number>();
  for (const a of recent) if (a.metrics.waterMl) water.set(a.localDate, (water.get(a.localDate) ?? 0) + a.metrics.waterMl);
  const hydratedDays = new Set([...water].filter(([, ml]) => ml >= target).map(([d]) => d));

  const scores = windows(today, 4).map((w) => {
    let meals = 0;
    let hydrated = 0;
    for (const d of mealDays) if (inRange(d, w.start, w.end)) meals++;
    for (const d of hydratedDays) if (inRange(d, w.start, w.end)) hydrated++;
    return 0.6 * Math.min(1, meals / C.nutritionDaysPerWeek) + 0.4 * Math.min(1, hydrated / C.nutritionDaysPerWeek);
  });
  const loggedDays = new Set(recent.map((a) => a.localDate)).size;
  return { value: mean(scores) * 100, confidence: clamp(loggedDays / 10, 0, 1), days: allDays, lastAt: lastOf(all) };
}

export interface LifestyleResult {
  attributes: AttributeResult[];
  /** 0–100, confidence-blended toward the lifestyle prior. */
  index: number;
}

/**
 * Lifestyle attributes describe consistency of habits. They are reported
 * separately from physical attributes and never feed one.
 */
export function computeLifestyle(activities: readonly ActivityRecord[], today: string, profile: AthleteProfile, now: string, protectedDates?: ProtectedDates): LifestyleResult {
  const values: Record<string, LifestyleValue> = {
    discipline: discipline(activities, today),
    sleep_consistency: sleepConsistency(activities, today, sleepBand(profile)),
    recovery_habits: recoveryHabits(activities, today, protectedDates),
    nutrition_consistency: nutritionConsistency(activities, today, profile),
  };

  let weightSum = 0;
  let effSum = 0;
  const attributes: AttributeResult[] = LIFESTYLE_ATTRIBUTES.map((def) => {
    const v = values[def.key] ?? { value: null, confidence: 0, days: 0, lastAt: null };
    const effective = v.value === null ? C.prior : C.prior + (v.value - C.prior) * v.confidence;
    weightSum += def.weight;
    effSum += def.weight * effective;
    const ageDays = v.lastAt ? Math.max(0, (toMs(now) - toMs(v.lastAt)) / DAY_MS) : null;
    const freshness = ageDays === null ? 'none' : ageDays <= 14 ? 'fresh' : ageDays <= 28 ? 'aging' : ageDays <= 120 ? 'stale' : 'expired';
    return {
      key: def.key,
      name: def.name,
      layer: 'lifestyle',
      disciplineKey: null,
      current: v.value === null ? null : round(v.value, 1),
      // The engine reports the current value; the store keeps the running maximum.
      peak: v.value === null ? null : round(v.value, 1),
      peakAt: v.value === null ? null : now,
      masteryHours: v.days,
      masteryUnit: 'days',
      masteryTier: masteryTier(v.days),
      confidence: round(v.confidence, 3),
      confidenceLevel: confidenceLevel(v.confidence, v.value !== null),
      freshness,
      lastEvidenceAt: v.lastAt,
      needsReassessment: false,
      coverage: v.value === null ? 0 : 1,
      effective: round(effective, 2),
      peakEffective: round(effective, 2),
      indicators: [],
    } satisfies AttributeResult;
  });

  return { attributes, index: weightSum > 0 ? round(effSum / weightSum, 2) : C.prior };
}
