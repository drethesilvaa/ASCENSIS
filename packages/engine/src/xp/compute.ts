import { ACTIVITY_LIMITS, getActivityType } from '../config/activities.js';
import { isBackdatedForXp } from '../activities/sources.js';
import { LIFESTYLE_CONFIG } from '../config/attributes.js';
import { XP_RULES as R } from '../config/xp.js';
import { hydrationTargetMl, sleepBand } from '../lifestyle/compute.js';
import type { ActivityRecord, AthleteProfile, LevelInfo } from '../types.js';
import { clamp, DAY_MS, toMs } from '../util/math.js';

export interface XpAward {
  activityId: string;
  kind: 'activity' | 'habit';
  amount: number;
  reason: string;
  /** How the amount was reached — stored with the ledger entry for auditability. */
  detail: Record<string, number | string | boolean>;
}

export interface DayXpInput {
  /** Every activity whose localDate is this day (any status). */
  activities: readonly ActivityRecord[];
  profile: AthleteProfile;
  /** Discipline key → XP multiplier while a rediscovery window is open. */
  rediscovery?: Readonly<Record<string, number>>;
}

function rpeMultiplier(rpe: number | null | undefined): number {
  if (rpe == null) return R.rpeMultiplier.default;
  const t = clamp((rpe - 1) / 9, 0, 1);
  return R.rpeMultiplier.min + t * (R.rpeMultiplier.max - R.rpeMultiplier.min);
}

/**
 * XP for one calendar day, computed from scratch.
 *
 * The result is a pure function of the day's activities, so editing or
 * deleting an activity is handled by simply recomputing the day and
 * replacing its ledger entries — nothing is patched incrementally.
 *
 * Anti-abuse rules applied here:
 *  - only `accepted` activities earn XP (flagged ones wait for review);
 *  - entries logged more than 7 days after the fact earn nothing;
 *  - minutes beyond the per-session cap earn nothing;
 *  - the second session of a day earns half, the third and later nothing;
 *  - activity XP is capped per day, lifestyle XP is capped per day.
 */
export function computeDayXp(input: DayXpInput): XpAward[] {
  const awards: XpAward[] = [];
  const day = [...input.activities].sort((a, b) => toMs(a.startedAt) - toMs(b.startedAt));
  const eligible = day.filter((a) => a.validationStatus === 'accepted');

  // ── movement ──
  let activityTotal = 0;
  let trainingIndex = 0;
  let lightIndex = 0;
  const groupSlots = new Map<string, number>();
  for (const a of eligible) {
    const type = getActivityType(a.typeKey);
    if (!type || type.xpPerMinute <= 0) continue;

    const backdatedDays = (toMs(a.loggedAt) - toMs(a.startedAt)) / DAY_MS;
    if (isBackdatedForXp(a.source, backdatedDays, ACTIVITY_LIMITS.xpBackdateDays)) {
      awards.push({ activityId: a.id, kind: 'activity', amount: 0, reason: 'Logged more than 7 days after it happened — kept in history, no XP', detail: { backdatedDays: Math.round(backdatedDays) } });
      continue;
    }

    let minutes = a.durationSec / 60;
    if (minutes <= 0 && a.metrics.sets?.length) minutes = a.metrics.sets.filter((s) => !s.isWarmup).length * 2.5;
    const credited = Math.min(minutes, type.xpCapMinutes);

    // Legs of one brick / multi-sport session share a slot: a swim-bike-run is one session, not three (D08).
    let slot: number;
    if (!type.isTraining) slot = lightIndex++;
    else if (a.sessionGroupId && groupSlots.has(a.sessionGroupId)) slot = groupSlots.get(a.sessionGroupId)!;
    else {
      slot = trainingIndex++;
      if (a.sessionGroupId) groupSlots.set(a.sessionGroupId, slot);
    }
    const sessionMultiplier = R.sessionMultipliers[Math.min(slot, R.sessionMultipliers.length - 1)]!;
    const rpe = rpeMultiplier(a.metrics.rpe);
    const rediscovery = type.disciplineKey
      ? clamp(input.rediscovery?.[type.disciplineKey] ?? 1, 1, R.maxRediscoveryMultiplier)
      : 1;

    const raw = Math.round(credited * type.xpPerMinute * rpe * sessionMultiplier * rediscovery);
    const amount = Math.max(0, Math.min(raw, R.dailyActivityCap - activityTotal));
    activityTotal += amount;

    let reason = `${type.name}: ${Math.round(credited)} min`;
    if (sessionMultiplier === 0) reason = `${type.name}: beyond two sessions in a day — recorded, no XP`;
    else if (amount < raw) reason += ' (daily XP cap reached)';
    else if (rediscovery > 1) reason += ' (rediscovery bonus)';
    awards.push({
      activityId: a.id,
      kind: 'activity',
      amount,
      reason,
      detail: { creditedMinutes: Math.round(credited), xpPerMinute: type.xpPerMinute, rpeMultiplier: Number(rpe.toFixed(3)), sessionMultiplier, rediscoveryMultiplier: rediscovery, uncapped: raw },
    });
  }

  // ── lifestyle ──
  let lifestyleTotal = 0;
  const grant = (activityId: string, wanted: number, reason: string, detail: XpAward['detail'] = {}) => {
    const amount = Math.max(0, Math.min(wanted, R.lifestyle.dailyCap - lifestyleTotal));
    lifestyleTotal += amount;
    awards.push({ activityId, kind: 'habit', amount, reason, detail: { ...detail, uncapped: wanted } });
  };

  const sleeps = eligible.filter((a) => a.typeKey === 'sleep');
  if (sleeps.length > 0) {
    const main = sleeps.reduce((longest, s) => (s.durationSec > longest.durationSec ? s : longest));
    const hours = main.durationSec / 3600;
    const [lo, hi] = sleepBand(input.profile);
    const inBand = hours >= lo && hours <= hi;
    const bandLabel = `${lo}–${hi} h`;
    grant(main.id, inBand ? R.lifestyle.sleepInBand : R.lifestyle.sleepLogged, inBand ? `A full night inside your ${bandLabel} band` : `Sleep logged (your band is ${bandLabel})`, { hours: Number(hours.toFixed(2)), inBand, bandLow: lo, bandHigh: hi });
  }

  // Daily steps (A8, D16): the light-activity tier. One award a day, from the highest count.
  const stepDays = eligible.filter((a) => (a.metrics.steps ?? 0) > 0);
  if (stepDays.length > 0) {
    const best = stepDays.reduce((top, a) => ((a.metrics.steps ?? 0) > (top.metrics.steps ?? 0) ? a : top));
    const steps = best.metrics.steps ?? 0;
    const tier = [...R.lifestyle.steps].reverse().find((t) => steps >= t.steps);
    if (tier) grant(best.id, tier.xp, `Daily steps: ${tier.steps.toLocaleString('en-US')}+`, { steps });
  }

  const firstNutrition = eligible.find((a) => a.typeKey === 'nutrition');
  if (firstNutrition) grant(firstNutrition.id, R.lifestyle.nutritionLogged, 'Meals logged today');

  const target = hydrationTargetMl(input.profile);
  let water = 0;
  for (const a of eligible) {
    const ml = a.metrics.waterMl ?? 0;
    if (ml <= 0) continue;
    const before = water;
    water += ml;
    if (before < target && water >= target) {
      grant(a.id, R.lifestyle.hydrationGoal, 'Daily water target reached', { targetMl: target, totalMl: water });
    }
  }

  const firstRecovery = eligible.find((a) => a.typeKey === 'recovery');
  if (firstRecovery) grant(firstRecovery.id, R.lifestyle.recoverySession, 'Recovery session');

  eligible
    .filter((a) => a.typeKey === 'habit')
    .slice(0, R.lifestyle.maxHabitsPerDay)
    .forEach((a) => grant(a.id, R.lifestyle.habit, `Habit kept: ${a.metrics.label ?? 'habit'}`));

  return awards;
}

/** XP needed to advance from `level` to `level + 1`. */
export function xpToAdvance(level: number): number {
  return Math.round((R.level.base * level ** R.level.exponent) / 10) * 10;
}

/** Total XP needed to *reach* `level` from level 1. */
export function xpForLevel(level: number): number {
  let total = 0;
  for (let l = 1; l < level; l++) total += xpToAdvance(l);
  return total;
}

export function levelFromXp(totalXp: number): LevelInfo {
  const xp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let floor = 0;
  while (level < R.level.max) {
    const need = xpToAdvance(level);
    if (xp < floor + need) break;
    floor += need;
    level++;
  }
  const xpForNextLevel = level >= R.level.max ? 0 : xpToAdvance(level);
  const xpIntoLevel = xp - floor;
  return {
    level,
    totalXp: xp,
    xpIntoLevel,
    xpForNextLevel,
    progress: xpForNextLevel > 0 ? clamp(xpIntoLevel / xpForNextLevel, 0, 1) : 1,
  };
}

/** Whether an assessment of a type that last paid XP at `lastAwardedAt` may pay again. */
export function assessmentXpDue(lastAwardedAt: string | null | undefined, now: string): boolean {
  if (!lastAwardedAt) return true;
  return (toMs(now) - toMs(lastAwardedAt)) / DAY_MS >= R.assessment.cooldownDays;
}
