/**
 * Wellbeing guardrails. XP caps limit what the game pays; these speak to the
 * person. They never change a score or XP — they only produce gentle, private
 * nudges for the athlete's own dashboard.
 *
 * Signals are deliberately conservative (several days of a pattern, never one
 * session) and are stricter for athletes under 18.
 */
import type { ActivityRecord, AthleteProfile } from '../types.js';
import { addDays } from '../util/math.js';

export type WellbeingSignalKey = 'rest_day' | 'many_sessions_today' | 'fuel';

export interface WellbeingSignal {
  key: WellbeingSignalKey;
  title: string;
  body: string;
  /** Offer the support resource link with this signal. */
  showResource: boolean;
}

export interface WellbeingThresholds {
  /** Consecutive days with training that suggest a rest day. */
  consecutiveDays: number;
  /** Training minutes over the last 7 days that suggest a rest day. */
  weeklyMinutes: number;
  /** Training sessions on a single day that prompt a check-in. */
  sessionsInADay: number;
  /** Days in the last 7 with a meal log of at most one item, while training. */
  sparseMealDays: number;
}

export const WELLBEING_ADULT: WellbeingThresholds = { consecutiveDays: 10, weeklyMinutes: 15 * 60, sessionsInADay: 4, sparseMealDays: 3 };
export const WELLBEING_TEEN: WellbeingThresholds = { consecutiveDays: 7, weeklyMinutes: 10 * 60, sessionsInADay: 3, sparseMealDays: 2 };

/**
 * A neutral international directory of free, confidential helplines
 * (eating, mental health, crisis), searchable by country.
 * Default pending review — see docs/plan/track-a.md (A3).
 */
export const WELLBEING_RESOURCE = { label: 'Find a helpline near you', url: 'https://findahelpline.com' } as const;

const TRAINING = new Set(['fitness', 'sport']);
const counted = (a: ActivityRecord) => a.validationStatus === 'accepted' || a.validationStatus === 'flagged';

export function ageOn(birthYear: number | null | undefined, today: string): number | null {
  if (!birthYear) return null;
  return Number(today.slice(0, 4)) - birthYear;
}

export function thresholdsFor(profile: AthleteProfile, today: string): WellbeingThresholds {
  const age = ageOn(profile.birthYear, today);
  return age !== null && age < 18 ? WELLBEING_TEEN : WELLBEING_ADULT;
}

/**
 * Wellbeing signals for `today` (the athlete's local calendar day).
 * `categoryOf` maps an activity type to its category (fitness, sport, lifestyle).
 */
export function wellbeingSignals(
  activities: readonly ActivityRecord[],
  profile: AthleteProfile,
  today: string,
  categoryOf: (typeKey: string) => string | undefined,
): WellbeingSignal[] {
  const t = thresholdsFor(profile, today);
  const weekStart = addDays(today, -6);
  const training = activities.filter((a) => counted(a) && TRAINING.has(categoryOf(a.typeKey) ?? '') && a.typeKey !== 'steps' && a.localDate <= today);
  const trainingDays = new Set(training.map((a) => a.localDate));
  const signals: WellbeingSignal[] = [];

  // Consecutive training days ending today or yesterday (a rest today breaks the streak).
  let streak = 0;
  for (let d = trainingDays.has(today) ? today : addDays(today, -1); trainingDays.has(d); d = addDays(d, -1)) streak++;
  const weekMinutes = training.filter((a) => a.localDate >= weekStart).reduce((sum, a) => sum + a.durationSec / 60, 0);
  if (streak >= t.consecutiveDays || weekMinutes >= t.weeklyMinutes) {
    signals.push({
      key: 'rest_day',
      title: 'A rest day counts too',
      body:
        streak >= t.consecutiveDays
          ? `You have trained ${streak} days in a row. Strength and fitness are built while you recover — a full rest day will not cost you rank or power.`
          : `That is ${Math.round(weekMinutes / 60)} hours of training this week. Recovery is where the gains land; an easy or rest day will not cost you rank or power.`,
      showResource: false,
    });
  }

  const today_ = training.filter((a) => a.localDate === today).length;
  if (today_ >= t.sessionsInADay) {
    signals.push({
      key: 'many_sessions_today',
      title: 'That is a big day',
      body: `${today_} sessions today. XP stops after the second, and your body needs fuel and sleep to turn this into progress. How are you feeling?`,
      showResource: true,
    });
  }

  // Meals logged with at most one item, on days the athlete also trained.
  const sparseDays = new Set(
    activities
      .filter((a) => counted(a) && a.typeKey === 'nutrition' && a.localDate >= weekStart && a.localDate <= today && trainingDays.has(a.localDate))
      .filter((a) => {
        const meals = a.metrics.meals ?? [];
        const items = meals.reduce((n, m) => n + (m.items?.filter((i) => i.name.trim()).length ?? 0), 0);
        return meals.length > 0 && meals.length <= 1 && items <= 1;
      })
      .map((a) => a.localDate),
  );
  if (sparseDays.size >= t.sparseMealDays) {
    signals.push({
      key: 'fuel',
      title: 'Training runs on food',
      body: 'Some training days this week show very light meals. Eating enough is part of getting stronger — Ascensis never rewards eating less. If food or body image feels hard right now, talking to someone can help.',
      showResource: true,
    });
  }
  return signals;
}
