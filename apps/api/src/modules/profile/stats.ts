import { addDays, dailyStreak, getDiscipline, getExercise, weekStart } from '@ascensis/engine';

/**
 * Profile statistics, computed from rows the controller loads. Pure, so the
 * shapes are easy to test. All dates are the athlete's local calendar days.
 */

export interface StatActivity {
  localDate: string;
  durationSec: number;
  disciplineKey: string | null;
}

export interface ProgressWeek {
  /** Monday of the week. */
  weekStart: string;
  minutes: number;
  sessions: number;
  xp: number;
  /** Minutes per discipline key. */
  byDiscipline: Record<string, number>;
}

/** The last `weeks` weeks (oldest first), plus the top three disciplines by time over them. */
export function weeklyProgress(activities: StatActivity[], xp: { localDate: string; amount: number }[], today: string, weeks: number) {
  const first = addDays(weekStart(today), -7 * (weeks - 1));
  const rows: ProgressWeek[] = Array.from({ length: weeks }, (_, i) => ({ weekStart: addDays(first, 7 * i), minutes: 0, sessions: 0, xp: 0, byDiscipline: {} }));
  const index = (date: string) => Math.floor((Date.parse(date) - Date.parse(first)) / (7 * 86_400_000));
  const totals = new Map<string, number>();
  for (const a of activities) {
    const w = rows[index(a.localDate)];
    if (!w || a.localDate > today) continue;
    const min = a.durationSec / 60;
    w.minutes += min;
    w.sessions++;
    const key = a.disciplineKey ?? 'other';
    w.byDiscipline[key] = (w.byDiscipline[key] ?? 0) + min;
    totals.set(key, (totals.get(key) ?? 0) + min);
  }
  for (const e of xp) {
    const w = rows[index(e.localDate)];
    if (w && e.localDate <= today) w.xp += e.amount;
  }
  for (const w of rows) {
    w.minutes = Math.round(w.minutes);
    w.xp = Math.round(w.xp);
    for (const k of Object.keys(w.byDiscipline)) w.byDiscipline[k] = Math.round(w.byDiscipline[k]!);
  }
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([key, minutes]) => ({ key, name: key === 'other' ? 'Other' : getDiscipline(key)?.name ?? key, minutes: Math.round(minutes) }));
  return { weeks: rows, top };
}

/** Active days between `from` and `to`, inclusive: minutes and sessions per day that had any. */
export function calendarDays(activities: StatActivity[], from: string, to: string) {
  const byDay = new Map<string, { date: string; minutes: number; sessions: number }>();
  for (const a of activities) {
    if (a.localDate < from || a.localDate > to) continue;
    const d = byDay.get(a.localDate) ?? { date: a.localDate, minutes: 0, sessions: 0 };
    d.minutes += a.durationSec / 60;
    d.sessions++;
    byDay.set(a.localDate, d);
  }
  return [...byDay.values()].map((d) => ({ ...d, minutes: Math.round(d.minutes) })).sort((a, b) => a.date.localeCompare(b.date));
}

export type BodyRegion = 'legs' | 'push' | 'pull' | 'core';
export const BODY_REGIONS: readonly BodyRegion[] = ['legs', 'push', 'pull', 'core'];

/**
 * Working sets per body region. Olympic lifts and full-body moves count half
 * a set towards every region, since they train all of them.
 */
export function bodyMap(sets: { exerciseKey: string; isWarmup: boolean }[]): Record<BodyRegion, number> {
  const out: Record<BodyRegion, number> = { legs: 0, push: 0, pull: 0, core: 0 };
  for (const s of sets) {
    if (s.isWarmup) continue;
    const group = getExercise(s.exerciseKey)?.group;
    if (!group) continue;
    if (group === 'olympic' || group === 'full_body') for (const r of BODY_REGIONS) out[r] += 0.5;
    else out[group] += 1;
  }
  for (const r of BODY_REGIONS) out[r] = Math.round(out[r] * 10) / 10;
  return out;
}

/** A month ("2026-10") or a year ("2026"): its first and last day. */
export function periodRange(key: string): { from: string; to: string; kind: 'month' | 'year' } | null {
  if (/^\d{4}$/.test(key)) return { from: `${key}-01-01`, to: `${key}-12-31`, kind: 'year' };
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  const next = month === 12 ? `${Number(m[1]) + 1}-01-01` : `${m[1]}-${String(month + 1).padStart(2, '0')}-01`;
  return { from: `${key}-01`, to: addDays(next, -1), kind: 'month' };
}

/** The period just before this one, for comparison. */
export function previousPeriod(key: string): string {
  if (/^\d{4}$/.test(key)) return String(Number(key) - 1);
  const [y, m] = key.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function totals(activities: StatActivity[]) {
  const days = new Set(activities.map((a) => a.localDate));
  const minutes = Math.round(activities.reduce((sum, a) => sum + a.durationSec, 0) / 60);
  const byDiscipline = new Map<string, number>();
  for (const a of activities) if (a.disciplineKey) byDiscipline.set(a.disciplineKey, (byDiscipline.get(a.disciplineKey) ?? 0) + a.durationSec / 60);
  const [topKey, topMinutes] = [...byDiscipline.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const longest = activities.reduce((max, a) => Math.max(max, a.durationSec), 0);
  return {
    sessions: activities.length,
    minutes,
    activeDays: days.size,
    longestMinutes: Math.round(longest / 60),
    topDiscipline: topKey ? { key: topKey, name: getDiscipline(topKey)?.name ?? topKey, minutes: Math.round(topMinutes) } : null,
  };
}

/** Sessions per month of a year, January first. */
export function byMonth(activities: StatActivity[], year: string) {
  const months = Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, '0')}`, sessions: 0, minutes: 0 }));
  for (const a of activities) {
    const m = months[Number(a.localDate.slice(5, 7)) - 1];
    if (!m || !a.localDate.startsWith(year)) continue;
    m.sessions++;
    m.minutes += a.durationSec / 60;
  }
  return months.map((m) => ({ ...m, minutes: Math.round(m.minutes) }));
}

/** Days in a row on which both athletes did a daily puzzle, ending today or yesterday. */
export function sharedStreak(mine: readonly string[], theirs: readonly string[], today: string): number {
  const other = new Set(theirs);
  return dailyStreak(mine.filter((d) => other.has(d)), today).current;
}
