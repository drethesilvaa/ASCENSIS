import { getActivityType } from '../config/activities.js';
import { MASTERY_CONFIG } from '../config/attributes.js';
import type { ActivityRecord, DisciplineEnrollment, RediscoveryState } from '../types.js';
import { DAY_MS, localDateToMs, round, toMs } from '../util/math.js';

export interface DisciplineMastery {
  hours: number;
  sessions: number;
  firstActivityAt: string | null;
  lastActivityAt: string | null;
  /** Local dates with credited practice, ascending. */
  activeDates: string[];
}

export interface MasteryResult {
  /** Core attribute key → credited hours. */
  byAttribute: Record<string, number>;
  byDiscipline: Record<string, DisciplineMastery>;
}

/**
 * Historical mastery: accumulated, validated practice.
 *
 * Mastery only ever grows with more practice — it does not decay when the
 * athlete stops or changes sport. It is also deliberately *not* an input to
 * any power rating: hours on the mat are recognised as experience, never
 * converted into capability.
 *
 * Caps (per activity and per discipline per day) keep volume from being
 * farmed: a ten-hour entry credits the same as a 2.5-hour one.
 */
export function computeMastery(activities: readonly ActivityRecord[]): MasteryResult {
  const byAttribute: Record<string, number> = {};
  const byDiscipline: Record<string, DisciplineMastery> = {};
  const dayBudget = new Map<string, number>();

  const sorted = [...activities]
    .filter((a) => a.validationStatus === 'accepted')
    .sort((a, b) => toMs(a.startedAt) - toMs(b.startedAt));

  for (const activity of sorted) {
    const type = getActivityType(activity.typeKey);
    if (!type) continue;
    const hasAffinity = Object.keys(type.affinity).length > 0;
    if (!hasAffinity && !type.disciplineKey) continue;

    // A set-only strength log has no duration: estimate 2.5 min per working set.
    let minutes = activity.durationSec / 60;
    if (minutes <= 0 && activity.metrics.sets?.length) minutes = activity.metrics.sets.length * 2.5;
    minutes = Math.min(minutes, MASTERY_CONFIG.maxCreditedMinutesPerActivity);

    const budgetKey = `${type.disciplineKey ?? type.key}:${activity.localDate}`;
    const used = dayBudget.get(budgetKey) ?? 0;
    const credited = Math.max(0, Math.min(minutes, MASTERY_CONFIG.maxCreditedMinutesPerDay - used));
    if (credited <= 0) continue;
    dayBudget.set(budgetKey, used + credited);
    const hours = credited / 60;

    for (const [attributeKey, share] of Object.entries(type.affinity)) {
      byAttribute[attributeKey] = (byAttribute[attributeKey] ?? 0) + hours * (share ?? 0);
    }

    if (type.disciplineKey) {
      const d = (byDiscipline[type.disciplineKey] ??= { hours: 0, sessions: 0, firstActivityAt: null, lastActivityAt: null, activeDates: [] });
      d.hours += hours;
      d.sessions += 1;
      d.firstActivityAt ??= activity.startedAt;
      d.lastActivityAt = activity.startedAt;
      if (d.activeDates[d.activeDates.length - 1] !== activity.localDate) d.activeDates.push(activity.localDate);
    }
  }

  for (const key of Object.keys(byAttribute)) byAttribute[key] = round(byAttribute[key]!, 2);
  for (const d of Object.values(byDiscipline)) d.hours = round(d.hours, 2);
  return { byAttribute, byDiscipline };
}

export const REDISCOVERY_CONFIG = {
  /** A break at least this long, followed by a return, opens a rediscovery window. */
  minGapDays: 90,
  /** Length of the rediscovery window, counted from the first session back. */
  windowDays: 28,
  /** Mastery hours before the break needed to qualify. */
  minMasteryHours: 20,
  /** XP multiplier by mastery accumulated before the break. */
  tiers: [
    { minHours: 400, multiplier: 1.3 },
    { minHours: 100, multiplier: 1.2 },
    { minHours: 20, multiplier: 1.1 },
  ],
  /** Declared (pre-Ascensis) experience qualifies too, at these thresholds (years). */
  declaredTiers: [
    { minYears: 8, multiplier: 1.3 },
    { minYears: 3, multiplier: 1.2 },
    { minYears: 1, multiplier: 1.1 },
  ],
} as const;

/**
 * Rediscovery: recognising a return to a discipline practised before.
 *
 * It opens for 28 days after the first session back from a long break (or
 * the first ever logged session of a discipline the athlete declared prior
 * experience in). While open it grants an XP multiplier and unlocks
 * "rekindling" quests. It grants no attribute and no power: current
 * capability still has to be shown with new evidence.
 */
export function computeRediscovery(
  mastery: MasteryResult,
  enrollments: readonly DisciplineEnrollment[],
  today: string,
): RediscoveryState[] {
  const todayMs = localDateToMs(today);
  const states: RediscoveryState[] = [];
  const keys = new Set([...Object.keys(mastery.byDiscipline), ...enrollments.map((e) => e.key)]);

  for (const disciplineKey of keys) {
    const d = mastery.byDiscipline[disciplineKey];
    const declaredYears = enrollments.find((e) => e.key === disciplineKey)?.declaredYears ?? 0;
    const inactive: RediscoveryState = {
      disciplineKey,
      active: false,
      xpMultiplier: 1,
      startedAt: null,
      endsAt: null,
      masteryHours: d?.hours ?? 0,
      gapDays: 0,
    };
    if (!d || d.activeDates.length === 0) {
      states.push(inactive);
      continue;
    }

    const dates = d.activeDates;
    const windowMs = REDISCOVERY_CONFIG.windowDays * DAY_MS;
    let found: RediscoveryState | null = null;

    // Return after a long break: look for the most recent qualifying gap.
    for (let i = dates.length - 1; i >= 1; i--) {
      const returnMs = localDateToMs(dates[i]!);
      if (todayMs - returnMs >= windowMs) break;
      const gapDays = (returnMs - localDateToMs(dates[i - 1]!)) / DAY_MS;
      if (gapDays >= REDISCOVERY_CONFIG.minGapDays && d.hours >= REDISCOVERY_CONFIG.minMasteryHours) {
        const tier = REDISCOVERY_CONFIG.tiers.find((t) => d.hours >= t.minHours);
        if (tier) {
          found = {
            disciplineKey,
            active: true,
            xpMultiplier: tier.multiplier,
            startedAt: dates[i]!,
            endsAt: new Date(returnMs + windowMs).toISOString().slice(0, 10),
            masteryHours: d.hours,
            gapDays: Math.round(gapDays),
          };
        }
        break;
      }
    }

    // First logged sessions of a discipline with declared prior experience.
    if (!found && declaredYears >= 1) {
      const firstMs = localDateToMs(dates[0]!);
      if (todayMs - firstMs < windowMs) {
        const tier = REDISCOVERY_CONFIG.declaredTiers.find((t) => declaredYears >= t.minYears);
        if (tier) {
          found = {
            disciplineKey,
            active: true,
            xpMultiplier: tier.multiplier,
            startedAt: dates[0]!,
            endsAt: new Date(firstMs + windowMs).toISOString().slice(0, 10),
            masteryHours: d.hours,
            gapDays: 0,
          };
        }
      }
    }

    states.push(found ?? inactive);
  }
  return states;
}
