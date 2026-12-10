import { addDays, cycleProtectedDates, gentleQuestToday, type CycleDayLog, type ProtectedDates } from '@ascensis/engine';
import type { Tx } from '../../common/prisma.service.js';
import { cycleActive } from './consent.js';

/** `YYYY-MM-DD` that is a real calendar day. */
export const CALENDAR_DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const isCalendarDay = (value: string): boolean => CALENDAR_DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

/** A calendar day stored in a `@db.Date` column. Never shifted by a timezone: the day is the day. */
export const dayToDb = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
export const dbToDay = (date: Date): string => date.toISOString().slice(0, 10);

export interface CycleDayRow {
  date: Date;
  flow: string | null;
  symptoms: string[];
  note: string | null;
  checkIn: string | null;
  mood?: string | null;
}

export const toLog = (row: CycleDayRow): CycleDayLog => ({ date: dbToDay(row.date), flow: row.flow, symptoms: row.symptoms, checkIn: row.checkIn });

/** A timed entry as stored. */
export interface CycleEntryRow {
  id: string;
  date: Date;
  time: string;
  flow: string | null;
  mood: string | null;
  symptoms: string[];
  note: string | null;
}
export const ENTRY_SELECT = { id: true, date: true, time: true, flow: true, mood: true, symptoms: true, note: true } as const;
/** Wall-clock "HH:MM". */
export const ENTRY_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The most timed entries one day may hold. */
export const MAX_ENTRIES_PER_DAY = 40;

export const entryView = (r: CycleEntryRow) => ({ id: r.id, time: r.time, flow: r.flow, mood: r.mood, symptoms: r.symptoms, note: r.note });

const FLOW_RANK = ['none', 'spotting', 'light', 'medium', 'heavy'];
/** The heavier of two flows; a missing one loses. */
const heavier = (a: string | null | undefined, b: string | null | undefined): string | null => {
  if (!a) return b ?? null;
  if (!b) return a;
  return FLOW_RANK.indexOf(b) > FLOW_RANK.indexOf(a) ? b : a;
};

/**
 * The day logs the engine reads: each day's own log with its entries' symptoms folded in, so a day on
 * which she only logged "cramps at 14:00" is a symptom day. Days with entries and no day row are included.
 */
export function mergedLogs(rows: CycleDayRow[], entries: readonly Pick<CycleEntryRow, 'date' | 'symptoms' | 'flow'>[]): CycleDayLog[] {
  const byDate = new Map<string, CycleDayLog>();
  for (const row of rows) byDate.set(dbToDay(row.date), toLog(row));
  for (const entry of entries) {
    const date = dbToDay(entry.date);
    const log = byDate.get(date) ?? { date, flow: null, symptoms: [], checkIn: null };
    byDate.set(date, { ...log, flow: heavier(log.flow, entry.flow), symptoms: [...new Set([...(log.symptoms ?? []), ...entry.symptoms])] });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export const PROTECTION_LOOKBACK_DAYS = 70;
/** The longest quest window (a month) before the earliest re-evaluated day. */
const SINCE_WINDOW_DAYS = 31;

/**
 * What the progression run needs from the cycle: protected rest days and whether
 * today's gentle quest was asked for. Empty unless the feature is on with a valid
 * consent, so turning it off (data kept) stops every use at once. The source
 * never leaves the engine; nothing here is returned to any client.
 */
export async function loadCycleProtection(tx: Tx, userId: string, today: string, since: string = today): Promise<{ protectedDates?: ProtectedDates; gentleToday: boolean }> {
  const settings = await tx.cycleSettings.findUnique({ where: { userId } });
  if (!cycleActive(settings)) return { gentleToday: false };
  // Quest windows (a month plus the claim grace) and Recovery Habits (four weeks) look back less than
  // 70 days. A change to an older day re-evaluates the quests around it, back to the start of their
  // window (a month at most), so those days must be protected exactly as when the quest was completed.
  const recent = addDays(today, -PROTECTION_LOOKBACK_DAYS);
  const older = addDays(since, -SINCE_WINDOW_DAYS);
  const from = older < recent ? older : recent;
  const rows = await tx.cycleDay.findMany({ where: { userId, date: { gte: dayToDb(from) } }, select: { date: true, flow: true, symptoms: true, note: true, checkIn: true, mood: true } });
  const entries = await tx.cycleEntry.findMany({ where: { userId, date: { gte: dayToDb(from) } }, select: { date: true, symptoms: true, flow: true } });
  const logs = mergedLogs(rows, entries);
  return { protectedDates: cycleProtectedDates(logs), gentleToday: gentleQuestToday(logs, today) };
}
