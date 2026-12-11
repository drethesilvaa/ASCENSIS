import { METRIC_UNITS, type UnitPrefs } from '@ascensis/engine';
import { distanceStats } from './logic';

/**
 * The parts of a brick or a week card that need no React Native: which
 * sessions go on it, in what order, and how their times and dates read.
 * Kept apart from data.ts so the tests can load it.
 */

/** One session as a group card needs it. */
export interface GroupSession { typeKey: string; startedAt: string; durationSec: number | null; distanceKm?: number | null; caloriesKcal?: number | null }

/** One row of a group card. */
export interface ShareLeg { typeKey: string; distance: string | null; time: string; /** The weekday, on a week card. */ day?: string }

/** A clock read to the second: "5:00", "1:05:00". */
export const legClock = (seconds: number) => {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};

/**
 * The sessions in order with their rows, the total time and calories. A week
 * leaves out what has no time (a meal, a night's sleep): it has no row to fill.
 * The total is the sum of the rows, as the brick form's own total is: the
 * transitions between legs are not part of it.
 */
export function groupRows(sessions: GroupSession[], opts: { week: boolean; units?: UnitPrefs; locale: string }) {
  const units = opts.units ?? METRIC_UNITS;
  const timed = opts.week ? sessions.filter((s) => (s.durationSec ?? 0) > 0) : sessions;
  const ordered = [...timed].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const legs: ShareLeg[] = ordered.map((s) => ({
    typeKey: s.typeKey,
    distance: distanceStats(s.typeKey, s.distanceKm, s.durationSec, units, opts.locale)[0]?.value ?? null,
    time: legClock(s.durationSec ?? 0),
    ...(opts.week ? { day: new Date(s.startedAt).toLocaleDateString(opts.locale, { weekday: 'short' }) } : {}),
  }));
  return {
    ordered,
    legs,
    total: ordered.reduce((sum, s) => sum + (s.durationSec ?? 0), 0),
    kcal: ordered.reduce((sum, s) => sum + (s.caloriesKcal ?? 0), 0),
  };
}

/**
 * The days a week card covers: "10 Dec", "4–10 Dec", "28 Nov – 4 Dec", "30 Dec 2026 – 2 Jan 2027".
 * Built from the day number and the month's own short name: some locales'
 * day-and-month format is numeric (pt-PT gives "10/12"), which reads badly in a range.
 */
export function dateRange(fromIso: string, toIso: string, locale: string): string {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  const month = (d: Date) => d.toLocaleDateString(locale, { month: 'short' });
  const one = (d: Date, year: boolean) => `${d.getDate()} ${month(d)}${year ? ` ${d.getFullYear()}` : ''}`;
  if (from.toDateString() === to.toDateString()) return one(to, false);
  if (from.getFullYear() !== to.getFullYear()) return `${one(from, true)} – ${one(to, true)}`;
  if (from.getMonth() !== to.getMonth()) return `${one(from, false)} – ${one(to, false)}`;
  return `${from.getDate()}–${one(to, false)}`;
}

/** The trophies a batch unlocked, from its progress events. */
export function unlockedTrophies(events: unknown[]): { key: string; title: string; description: string; category: string; icon: string }[] {
  return events.flatMap((e) => {
    const ev = (e ?? {}) as { type?: string; payload?: Record<string, unknown> };
    if (ev.type !== 'achievement_unlocked' || !ev.payload || typeof ev.payload.key !== 'string') return [];
    const p = ev.payload;
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    return [{ key: p.key as string, title: str(p.title), description: str(p.description), category: str(p.category), icon: str(p.icon) }];
  });
}
