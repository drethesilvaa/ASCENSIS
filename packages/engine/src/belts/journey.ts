import { computeMastery } from '../attributes/mastery.js';
import { ladderLevel, ladderStep, marksFor, maxStripesFor, type DisciplineDef, type MilestoneLadderStep } from '../config/disciplines.js';
import type { ActivityRecord } from '../types.js';
import { toMs } from '../util/math.js';

/**
 * The belt journey: belts and grades as a sequence of promotions.
 *
 * A grade is only ever recorded by the athlete or their coach. Nothing here
 * promotes anyone: in jiu-jitsu, judo and karate a promotion is the
 * instructor's decision. Federation ages and minimum times are used to
 * *check* entries (a breach is flagged for review, never refused, because
 * academies differ) and to tell the athlete how long the rules ask for.
 */

export interface GradeRecord {
  id?: string;
  stepKey: string;
  stripes: number;
  /** ISO instant. */
  achievedAt: string;
  verified?: boolean;
  /** Recorded by a verified coach. */
  byCoach?: boolean;
  flagged?: boolean;
}

export interface CurrentGrade {
  stepKey: string;
  stripes: number;
  level: number;
  /** The entry that set the current grade. */
  record: GradeRecord;
  /** When the athlete was promoted to the current belt (stripes do not reset it). */
  since: string;
  /** When the last stripe or degree was added (or the belt itself). */
  lastMarkAt: string;
}

export interface TimelineEntry {
  stepKey: string;
  from: string;
  /** When the next belt was recorded; null for the current one. */
  to: string | null;
  marks: GradeRecord[];
}

export interface GradeIssue {
  code: 'under_min_age' | 'youth_belt_at_16' | 'short_time_in_grade' | 'lower_than_before' | 'skipped_belt' | 'too_many_marks';
  /** `flag`: held for review before it counts in full. `note`: shown, nothing else. */
  severity: 'flag' | 'note';
  message: string;
}

/** Whole calendar months from one instant to another (UTC): 1 Jan → 31 Jan is 0, → 1 Feb is 1. */
function monthsBetween(from: string, to: string): number {
  const a = new Date(from);
  const b = new Date(to);
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  return b.getUTCDate() < a.getUTCDate() ? months - 1 : months;
}

function addMonths(iso: string, months: number): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}
const yearOf = (iso: string): number => new Date(iso).getUTCFullYear();

function levelOf(discipline: DisciplineDef, r: GradeRecord): number {
  return ladderLevel(discipline, r.stepKey, r.stripes) ?? -1;
}

/** Oldest first; on the same instant, the lower grade first. */
export function sortGrades(discipline: DisciplineDef, records: readonly GradeRecord[]): GradeRecord[] {
  return [...records]
    .filter((r) => ladderStep(discipline, r.stepKey))
    .sort((a, b) => toMs(a.achievedAt) - toMs(b.achievedAt) || levelOf(discipline, a) - levelOf(discipline, b));
}

/** The grade the athlete holds now: the most recent entry. */
export function currentGrade(discipline: DisciplineDef, records: readonly GradeRecord[]): CurrentGrade | null {
  const sorted = sortGrades(discipline, records);
  const last = sorted[sorted.length - 1];
  if (!last) return null;
  let since = last.achievedAt;
  for (let i = sorted.length - 1; i >= 0 && sorted[i]!.stepKey === last.stepKey; i--) since = sorted[i]!.achievedAt;
  return { stepKey: last.stepKey, stripes: last.stripes, level: levelOf(discipline, last), record: last, since, lastMarkAt: last.achievedAt };
}

/** Belts in the order they were held, each with its stripes or degrees. */
export function gradeTimeline(discipline: DisciplineDef, records: readonly GradeRecord[]): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  for (const r of sortGrades(discipline, records)) {
    const open = out[out.length - 1];
    if (open && open.stepKey === r.stepKey) {
      open.marks.push(r);
      continue;
    }
    if (open) open.to = r.achievedAt;
    out.push({ stepKey: r.stepKey, from: r.achievedAt, to: null, marks: [r] });
  }
  return out;
}

/** Steps of the same track in ladder order (white belongs to both). */
function trackSteps(discipline: DisciplineDef, step: MilestoneLadderStep): MilestoneLadderStep[] {
  const steps = discipline.milestoneLadder?.steps ?? [];
  const track = step.track ?? 'adult';
  return steps.filter((s) => s.key === 'white' || (s.track ?? 'adult') === track);
}

/** The belt directly below this one on its track. */
export function previousStep(discipline: DisciplineDef, stepKey: string): MilestoneLadderStep | undefined {
  const step = ladderStep(discipline, stepKey);
  if (!step) return undefined;
  const steps = trackSteps(discipline, step);
  const i = steps.findIndex((s) => s.key === stepKey);
  return i > 0 ? steps[i - 1] : undefined;
}

/** The next belt up on the athlete's track. */
export function nextStep(discipline: DisciplineDef, stepKey: string): MilestoneLadderStep | undefined {
  const step = ladderStep(discipline, stepKey);
  if (!step) return undefined;
  const steps = trackSteps(discipline, step);
  const i = steps.findIndex((s) => s.key === stepKey);
  return i >= 0 ? steps[i + 1] : undefined;
}

/** Months the federation asks for before this grade, and the entry it is measured from (if on record). */
export function minimumWait(discipline: DisciplineDef, candidate: Pick<GradeRecord, 'stepKey' | 'stripes' | 'achievedAt'>, history: readonly GradeRecord[]): { months: number; from: string } | null {
  const step = ladderStep(discipline, candidate.stepKey);
  if (!step) return null;
  const before = sortGrades(discipline, history).filter((r) => toMs(r.achievedAt) <= toMs(candidate.achievedAt));
  const marks = step.marks ?? 'stripe';
  // A degree: measured from the degree below, on the same belt.
  if (marks !== 'stripe' && candidate.stripes > 0) {
    const months = step.degreeMinMonths?.[candidate.stripes - 1];
    const prior = before.filter((r) => r.stepKey === step.key && r.stripes === candidate.stripes - 1);
    const from = prior[prior.length - 1];
    return months && from ? { months, from: from.achievedAt } : null;
  }
  // A new belt: measured from the promotion to the belt below, or, when that
  // belt carries degrees (coral after black), from its last degree.
  const prev = previousStep(discipline, step.key);
  if (!prev || !step.minMonthsAtPrevious) return null;
  const atPrev = before.filter((r) => r.stepKey === prev.key);
  if (atPrev.length === 0) return null;
  const from = (prev.marks ?? 'stripe') === 'stripe' ? atPrev[0]! : atPrev[atPrev.length - 1]!;
  return { months: step.minMonthsAtPrevious, from: from.achievedAt };
}

export interface CheckOptions {
  birthYear?: number | null;
  /** A verified coach recorded it: the federation lets coaches waive minimum times. */
  byCoach?: boolean;
}

/**
 * Check an entry against the federation rules and the athlete's own history.
 * Ages use the birth year only, so a flag is raised only when the athlete was
 * certainly too young (never on a birthday that may not have come yet).
 */
export function checkGrade(discipline: DisciplineDef, candidate: GradeRecord, history: readonly GradeRecord[], options: CheckOptions = {}): GradeIssue[] {
  const step = ladderStep(discipline, candidate.stepKey);
  if (!step) return [];
  const issues: GradeIssue[] = [];
  const source = discipline.milestoneLadder?.rulesSource;
  const by = source ? ` (${source})` : '';

  if (candidate.stripes > maxStripesFor(discipline, step.key)) {
    issues.push({ code: 'too_many_marks', severity: 'note', message: `${step.name} carries at most ${maxStripesFor(discipline, step.key)} ${marksFor(discipline, step.key)}s.` });
  }

  if (options.birthYear) {
    // Age in the year of the promotion is the birth-year difference, or one less.
    const yearsDiff = yearOf(candidate.achievedAt) - options.birthYear;
    if (step.minAge !== undefined && yearsDiff < step.minAge) {
      issues.push({ code: 'under_min_age', severity: 'flag', message: `${step.name} is awarded from age ${step.minAge}${by}. It is recorded and held for review.` });
    }
    if (step.maxAge !== undefined && yearsDiff - 1 > step.maxAge) {
      issues.push({ code: 'youth_belt_at_16', severity: 'flag', message: `Youth belts end at ${step.maxAge}. From 16, athletes wear adult belts. It is recorded and held for review.` });
    }
  }

  const wait = minimumWait(discipline, candidate, history);
  if (wait && !options.byCoach) {
    const months = monthsBetween(wait.from, candidate.achievedAt);
    if (months < wait.months) {
      issues.push({
        code: 'short_time_in_grade',
        severity: 'flag',
        message: `The usual minimum is ${formatMonths(wait.months)} before this${by}; your record shows ${formatMonths(Math.max(0, months))}. It is recorded and held for review, or counts in full once your coach confirms it.`,
      });
    }
  }

  const earlier = sortGrades(discipline, history).filter((r) => toMs(r.achievedAt) <= toMs(candidate.achievedAt));
  const best = earlier.reduce((m, r) => Math.max(m, levelOf(discipline, r)), -1);
  const level = levelOf(discipline, candidate);
  if (best > level) issues.push({ code: 'lower_than_before', severity: 'note', message: 'This is lower than a grade you recorded earlier. Your current grade is always the most recent entry.' });

  if ((step.track ?? 'adult') === 'adult' && step.key !== 'white' && earlier.length > 0) {
    const steps = trackSteps(discipline, step);
    const bestAdult = Math.max(...earlier.map((r) => steps.findIndex((s) => s.key === r.stepKey)));
    const at = steps.findIndex((s) => s.key === step.key);
    if (bestAdult >= 0 && at > bestAdult + 1) issues.push({ code: 'skipped_belt', severity: 'note', message: 'This skips a belt. If you held the one in between, record it too so your timeline is complete.' });
  }
  return issues;
}

export function formatMonths(months: number): string {
  if (months >= 12 && months % 12 === 0) return `${months / 12} year${months === 12 ? '' : 's'}`;
  if (months > 12) return `${Math.floor(months / 12)} y ${months % 12} m`;
  return `${months} month${months === 1 ? '' : 's'}`;
}

export interface GradeOutlook {
  monthsAtBelt: number;
  monthsSinceLastMark: number;
  next: { kind: 'mark' | 'belt'; stepKey: string; stripes: number } | null;
  /** The federation's minimum before the next belt or degree, if it sets one. */
  minimumMonths: number | null;
  /** The first date the minimum is met. Information only: promotion is the instructor's call. */
  minimumMetAt: string | null;
}

/** How long the athlete has held their grade, and what the rules say about the next one. */
export function gradeOutlook(discipline: DisciplineDef, records: readonly GradeRecord[], now: string): GradeOutlook | null {
  const current = currentGrade(discipline, records);
  if (!current) return null;
  const step = ladderStep(discipline, current.stepKey)!;
  const canMark = current.stripes < maxStripesFor(discipline, step.key);
  const degrees = (step.marks ?? 'stripe') !== 'stripe';
  const up = nextStep(discipline, step.key);
  // Degrees are earned one at a time; stripes lead to the next belt.
  const next = degrees && canMark ? { kind: 'mark' as const, stepKey: step.key, stripes: current.stripes + 1 } : up ? { kind: 'belt' as const, stepKey: up.key, stripes: 0 } : canMark ? { kind: 'mark' as const, stepKey: step.key, stripes: current.stripes + 1 } : null;
  const wait = next ? minimumWait(discipline, { ...next, achievedAt: now }, records) : null;
  const metAt = wait ? addMonths(wait.from, wait.months) : null;
  return {
    monthsAtBelt: Math.max(0, monthsBetween(current.since, now)),
    monthsSinceLastMark: Math.max(0, monthsBetween(current.lastMarkAt, now)),
    next,
    minimumMonths: wait?.months ?? null,
    minimumMetAt: metAt,
  };
}

/**
 * A youth belt holder who has turned (or is turning) 16 moves to the adult
 * belts. Which one (white, blue or, from green, purple) is the professor's call.
 */
export function youthTransitionDue(discipline: DisciplineDef, current: CurrentGrade | null, birthYear: number | null | undefined, now: string): boolean {
  if (!current || !birthYear) return false;
  const step = ladderStep(discipline, current.stepKey);
  return step?.track === 'youth' && yearOf(now) - birthYear >= 16;
}

/** Which belts to offer an athlete: youth belts under 16 (or when unknown), adult belts from 16. */
export function offeredSteps(discipline: DisciplineDef, birthYear: number | null | undefined, now: string): { adult: MilestoneLadderStep[]; youth: MilestoneLadderStep[] } {
  const steps = discipline.milestoneLadder?.steps ?? [];
  const age = birthYear ? yearOf(now) - birthYear : null;
  const youth = age !== null && age > 16 ? [] : steps.filter((s) => s.track === 'youth');
  return { adult: steps.filter((s) => (s.track ?? 'adult') === 'adult'), youth };
}

/** Credited practice hours in the discipline since an instant (same caps as mastery). */
export function matHoursSince(activities: readonly ActivityRecord[], disciplineKey: string, since: string): number {
  const from = toMs(since);
  return computeMastery(activities.filter((a) => toMs(a.startedAt) >= from)).byDiscipline[disciplineKey]?.hours ?? 0;
}
