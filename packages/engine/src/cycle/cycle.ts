/**
 * Cycle tracking (docs/plan/cycle-tracking.md).
 *
 * Ascensis measures progression, not compliance. Cycle data never feeds a
 * score, XP, Power, rank, achievement or quest reward: it only protects rest
 * on hard days, offers an optional gentle quest, shows the athlete their own
 * pattern and raises one private, non-diagnostic note. There is no phase
 * coaching, no fertility or ovulation estimate and nothing to share.
 *
 * Every date here is a calendar day `YYYY-MM-DD` in the athlete's timezone,
 * compared as a plain string. Nothing in this module reads a clock.
 */
import type { ProtectedDates } from '../lifestyle/protected.js';
import { addDays, localDateToMs, DAY_MS } from '../util/math.js';

export const CYCLE_FLOWS = ['none', 'spotting', 'light', 'medium', 'heavy'] as const;
export type CycleFlow = (typeof CYCLE_FLOWS)[number];

export const CYCLE_SYMPTOMS = ['cramps', 'fatigue', 'low_mood', 'irritability', 'bloating', 'headache', 'breast_tenderness', 'poor_sleep'] as const;
export type CycleSymptom = (typeof CYCLE_SYMPTOMS)[number];

/** How she feels, picked on the day sheet. Descriptive only: a mood never counts as a symptom day. */
export const CYCLE_MOODS = ['happy', 'calm', 'tired', 'low', 'irritable', 'anxious'] as const;
export type CycleMood = (typeof CYCLE_MOODS)[number];

/** Any context other than `none` turns off the estimate and the cycle-gap note. */
export const CYCLE_CONTEXTS = ['none', 'hormonal_contraception', 'pregnancy', 'perimenopause', 'other'] as const;
export type CycleContext = (typeof CYCLE_CONTEXTS)[number];

/** The answer to "How are you feeling today?" on a symptom day. */
export const CYCLE_CHECK_INS = ['gentle', 'rest', 'none'] as const;
export type CycleCheckIn = (typeof CYCLE_CHECK_INS)[number];

export interface CycleDayLog {
  date: string;
  flow?: CycleFlow | string | null;
  symptoms?: readonly (CycleSymptom | string)[] | null;
  checkIn?: CycleCheckIn | string | null;
}

export interface CyclePeriod {
  start: string;
  end: string;
}

export const CYCLE_RULES = {
  /** Non-period days allowed inside one period before it is split in two. */
  mergeGapDays: 2,
  /** Cycle lengths the estimate looks at (most recent). */
  lookbackCycles: 6,
  /** Shorter lengths are dropped (a mis-logged period). */
  minValidLength: 21,
  /** Longer lengths are treated as probable missed logs and dropped. */
  maxValidLength: 45,
  /** Valid lengths needed for any estimate. */
  minForEstimate: 2,
  /** Valid lengths needed for an `established` estimate. */
  minForEstablished: 4,
  /** A spread (max − min) wider than this makes the estimate `irregular`. */
  irregularSpreadDays: 9,
  /** Half-width of the window around a regular estimate. */
  windowDays: 3,
} as const;

const PERIOD_FLOWS: ReadonlySet<string> = new Set(['light', 'medium', 'heavy']);

const dayDiff = (from: string, to: string): number => Math.round((localDateToMs(to) - localDateToMs(from)) / DAY_MS);

/** True for flow light, medium or heavy. */
export function isPeriodDay(day: Pick<CycleDayLog, 'flow'>): boolean {
  // Spotting alone does not count as a period day, on purpose: it is common between
  // periods and would start false periods. Do not "fix" this.
  return !!day.flow && PERIOD_FLOWS.has(day.flow);
}

/**
 * A day the cycle may make hard: a period day (flow light or more) or a day
 * with at least one symptom logged.
 */
export function isSymptomDay(day: Pick<CycleDayLog, 'flow' | 'symptoms'>): boolean {
  // Spotting alone is not a symptom day, on purpose (see isPeriodDay). Do not "fix" this.
  return isPeriodDay(day) || (day.symptoms?.length ?? 0) > 0;
}

/**
 * Periods derived from logged days: consecutive period days, merging gaps of
 * up to two unlogged or light days (a forgotten log mid-period). Periods are
 * never stored; editing or deleting a day simply changes what this returns.
 */
export function periods(days: readonly CycleDayLog[]): CyclePeriod[] {
  const dates = [...new Set(days.filter(isPeriodDay).map((d) => d.date))].sort();
  const out: CyclePeriod[] = [];
  for (const date of dates) {
    const last = out[out.length - 1];
    if (last && dayDiff(last.end, date) <= CYCLE_RULES.mergeGapDays + 1) last.end = date;
    else out.push({ start: date, end: date });
  }
  return out;
}

/** Days between consecutive period starts, oldest first (unfiltered). */
export function cycleLengths(list: readonly CyclePeriod[]): number[] {
  const lengths: number[] = [];
  for (let i = 1; i < list.length; i++) lengths.push(dayDiff(list[i - 1]!.start, list[i]!.start));
  return lengths;
}

const isValidLength = (n: number): boolean => n >= CYCLE_RULES.minValidLength && n <= CYCLE_RULES.maxValidLength;

export type EstimateConfidence = 'none' | 'preliminary' | 'established' | 'irregular';

export interface CycleEstimate {
  /** Estimated start of the next period, or null when there is not enough history. */
  date: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  confidence: EstimateConfidence;
  /** Valid cycle lengths the estimate rests on. */
  basedOn: number;
  /** Days between the previous estimate and the start that followed it (actual − estimated). Not shown in v1. */
  lastError: number | null;
}

const NO_ESTIMATE: CycleEstimate = { date: null, windowStart: null, windowEnd: null, confidence: 'none', basedOn: 0, lastError: null };

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

function estimateOnly(list: readonly CyclePeriod[]): Omit<CycleEstimate, 'lastError'> {
  const last = list[list.length - 1];
  if (!last) return NO_ESTIMATE;
  // The last six lengths, then without probable missed logs (> 45 days) and mis-logs (< 21).
  const valid = cycleLengths(list).slice(-CYCLE_RULES.lookbackCycles).filter(isValidLength);
  if (valid.length < CYCLE_RULES.minForEstimate) return NO_ESTIMATE;
  const date = addDays(last.start, median(valid));
  const shortest = Math.min(...valid);
  const longest = Math.max(...valid);
  if (longest - shortest > CYCLE_RULES.irregularSpreadDays) {
    return { date, windowStart: addDays(last.start, shortest), windowEnd: addDays(last.start, longest), confidence: 'irregular', basedOn: valid.length };
  }
  return {
    date,
    windowStart: addDays(date, -CYCLE_RULES.windowDays),
    windowEnd: addDays(date, CYCLE_RULES.windowDays),
    confidence: valid.length >= CYCLE_RULES.minForEstablished ? 'established' : 'preliminary',
    basedOn: valid.length,
  };
}

/**
 * When the next period may start. Always an estimate: the app renders exactly
 * this window and does no date math of its own. Not a fertility estimate.
 */
export function estimateNext(list: readonly CyclePeriod[]): CycleEstimate {
  const current = estimateOnly(list);
  if (current.confidence === 'none') return NO_ESTIMATE;
  const previous = list.length >= 2 ? estimateOnly(list.slice(0, -1)) : null;
  const lastError = previous?.date ? dayDiff(previous.date, list[list.length - 1]!.start) : null;
  return { ...current, lastError };
}

/**
 * Days past the end of the estimated window with no new period logged, or null
 * (not late, no estimate, or a period is under way). Late is not a diagnosis: it
 * usually means the period was not logged yet, so the app only asks to log it.
 */
export function estimateOverdueDays(estimate: Pick<CycleEstimate, 'windowEnd'> | null, list: readonly CyclePeriod[], today: string): number | null {
  if (!estimate?.windowEnd || currentPeriod(list, today)) return null;
  const late = dayDiff(estimate.windowEnd, today);
  return late > 0 ? late : null;
}

/**
 * How many more periods the athlete must log before an estimate appears (0 once there is one).
 * Counts valid cycle lengths: three periods with sensible gaps make two. A mis-logged gap does not count.
 */
export function periodsToEstimate(list: readonly CyclePeriod[]): number {
  if (list.length === 0) return CYCLE_RULES.minForEstimate + 1;
  const valid = cycleLengths(list).slice(-CYCLE_RULES.lookbackCycles).filter(isValidLength).length;
  return Math.max(0, CYCLE_RULES.minForEstimate - valid);
}

/** The period that contains `today`, or that ended yesterday at the latest (still "current"). */
export function currentPeriod(list: readonly CyclePeriod[], today: string): CyclePeriod | null {
  const last = list[list.length - 1];
  return last && last.start <= today && dayDiff(last.end, today) <= 1 ? last : null;
}

/**
 * Symptom days as protected rest days. The caller passes days only while the
 * feature is enabled with a current consent; otherwise nothing is protected.
 */
export function cycleProtectedDates(days: readonly CycleDayLog[]): ProtectedDates {
  const out = new Map<string, 'cycle'>();
  for (const d of days) if (isSymptomDay(d)) out.set(d.date, 'cycle');
  return out;
}

// ───────────────────────── Gentle quest check-in ─────────────────────────

/** "No suggestions" hides the check-in for at most this many days. */
export const GENTLE_HIDE_MAX_DAYS = 35;
/** A period starting this soon after "No suggestions" belongs to the same stretch and does not bring the card back. */
export const GENTLE_SAME_STRETCH_DAYS = 7;

/**
 * True when "No suggestions" was chosen in the current cycle: from that
 * day until the next period that starts more than a week later (so a period
 * right after a PMS day stays quiet too), and never longer than 35 days.
 */
export function gentleCardHidden(days: readonly CycleDayLog[], today: string): boolean {
  const lastNone = days.filter((d) => d.checkIn === 'none' && d.date <= today).map((d) => d.date).sort().pop();
  if (!lastNone) return false;
  if (dayDiff(lastNone, today) >= GENTLE_HIDE_MAX_DAYS) return false;
  const newCycle = periods(days).some((p) => p.start <= today && dayDiff(lastNone, p.start) > GENTLE_SAME_STRETCH_DAYS);
  return !newCycle;
}

export type CheckInState = { ask: false } | { ask: true; choice: CycleCheckIn | null };

/**
 * Whether to show "How are you feeling today?": only on a symptom day, and
 * not while "No suggestions" is in force. `choice` is today's answer, if any.
 */
export function checkInState(days: readonly CycleDayLog[], today: string): CheckInState {
  const todays = days.find((d) => d.date === today);
  if (!todays || !isSymptomDay(todays)) return { ask: false };
  if (gentleCardHidden(days, today)) return { ask: false };
  const choice = todays.checkIn === 'gentle' || todays.checkIn === 'rest' ? todays.checkIn : null;
  return { ask: true, choice };
}

/** True when today's gentle quest should be offered: a symptom day on which the athlete chose "Gentle movement". */
export function gentleQuestToday(days: readonly CycleDayLog[], today: string): boolean {
  const state = checkInState(days, today);
  return state.ask && state.choice === 'gentle';
}

// ───────────────────────── Personal insight ─────────────────────────

export const CYCLE_INSIGHT_MIN = { cycles: 3, periodSessions: 3, otherSessions: 6 } as const;

export interface CycleInsight {
  cycles: number;
  periodSessions: number;
  otherSessions: number;
  /** Average minutes of a session, period days and other days. */
  periodAvgMin: number;
  otherAvgMin: number;
}

/**
 * How much the athlete trained on period days and on other days over their
 * last three complete cycles. Descriptive only: counts and lengths of logged
 * sessions (rest days are not zeros), never a judgement of performance.
 * Null until there are 3 complete cycles, 3 sessions on period days and 6
 * on other days.
 */
export function cycleInsight(list: readonly CyclePeriod[], sessions: readonly { date: string; minutes: number }[]): CycleInsight | null {
  // Complete cycles: from one period start to the next, skipping probable missed logs.
  const cycles: { start: string; endExclusive: string; period: CyclePeriod }[] = [];
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1]!;
    const b = list[i]!;
    if (isValidLength(dayDiff(a.start, b.start))) cycles.push({ start: a.start, endExclusive: b.start, period: a });
  }
  const recent = cycles.slice(-CYCLE_INSIGHT_MIN.cycles);
  if (recent.length < CYCLE_INSIGHT_MIN.cycles) return null;

  const onPeriod: number[] = [];
  const other: number[] = [];
  for (const s of sessions) {
    const cycle = recent.find((c) => s.date >= c.start && s.date < c.endExclusive);
    if (!cycle) continue;
    (s.date <= cycle.period.end ? onPeriod : other).push(s.minutes);
  }
  if (onPeriod.length < CYCLE_INSIGHT_MIN.periodSessions || other.length < CYCLE_INSIGHT_MIN.otherSessions) return null;
  const avg = (v: number[]) => Math.round(v.reduce((s, x) => s + x, 0) / v.length);
  return { cycles: recent.length, periodSessions: onPeriod.length, otherSessions: other.length, periodAvgMin: avg(onPeriod), otherAvgMin: avg(other) };
}

// ───────────────────────── Cycle-gap note ─────────────────────────

export const CYCLE_GAP_RULES = { minGapDays: 90, activeWithinDays: 14 } as const;

export interface CycleGapInput {
  enabled: boolean;
  context: CycleContext | string;
  periods: readonly CyclePeriod[];
  /** Latest calendar day with anything logged (a session or a cycle day). */
  lastLoggedDate: string | null;
  /** The calendar day (athlete's timezone) the note was last dismissed, never a timestamp. */
  dismissedOn: string | null;
  today: string;
  /** From `ageBracket()`; unknown age gets the adult note. */
  under18: boolean;
}

export type CycleGapNote = { audience: 'adult' | 'under18'; since: string };

/**
 * A private, non-diagnostic note when no period was logged for over three
 * months while the athlete still uses the app. Training volume is not a
 * condition. Shown once per gap: dismissing it hides it until a newer period
 * is logged.
 */
export function cycleGapNote(input: CycleGapInput): CycleGapNote | null {
  if (!input.enabled || input.context !== 'none') return null;
  const last = input.periods[input.periods.length - 1];
  if (!last) return null;
  if (dayDiff(last.start, input.today) <= CYCLE_GAP_RULES.minGapDays) return null;
  if (!input.lastLoggedDate || dayDiff(input.lastLoggedDate, input.today) > CYCLE_GAP_RULES.activeWithinDays) return null;
  // Calendar day against calendar day: a dismissal on or after the last start covers this gap.
  if (input.dismissedOn && input.dismissedOn >= last.start) return null;
  return { audience: input.under18 ? 'under18' : 'adult', since: last.start };
}
