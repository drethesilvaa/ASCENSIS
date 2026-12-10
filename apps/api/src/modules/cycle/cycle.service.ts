import {
  addDays,
  ageBracket,
  checkInState,
  currentPeriod,
  estimateOverdueDays,
  cycleGapNote,
  cycleInsight,
  cycleLengths,
  estimateNext,
  getActivityType,
  isPeriodDay,
  isSymptomDay,
  periods,
  periodsToEstimate,
  type CycleCheckIn,
  type CycleContext,
  type CycleFlow,
  type CycleMood,
  type CycleSymptom,
} from '@ascensis/engine';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock, todayFor } from '../../common/dates.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import type { Env } from '../../config/env.js';
import { ProgressionService } from '../progression/progression.service.js';
import { CYCLE_CONSENT, consentStatus, cycleActive } from './consent.js';
import { dayToDb, dbToDay, ENTRY_SELECT, entryView, isCalendarDay, MAX_ENTRIES_PER_DAY, mergedLogs, toLog, type CycleDayRow, type CycleEntryRow } from './cycle-data.js';

/** How far back a day can be written. Deleting has no limit, so old entries can always go. */
export const CYCLE_WRITE_BACK_YEARS = 2;
/** Widest range one `GET /cycle/days` may ask for. */
export const CYCLE_MAX_RANGE_DAYS = 800;
/** Longest period `PUT /cycle/period` fills in one go. */
export const CYCLE_MAX_PERIOD_DAYS = 14;
/** Recalculations started by the cycle are labelled neutrally in the athlete's own history. */
export const CYCLE_RECALC_TRIGGER = 'rest_days_updated';

const DAY_SELECT = { date: true, flow: true, symptoms: true, note: true, checkIn: true, mood: true } as const;

export interface SettingsInput {
  enabled?: boolean;
  consent?: true;
  consentVersion?: string;
  keepData?: boolean;
  context?: CycleContext;
  remindersOn?: boolean;
}

export interface EntryInput {
  id?: string;
  date: string;
  time: string;
  flow?: CycleFlow | null;
  mood?: CycleMood | null;
  symptoms?: CycleSymptom[];
  note?: string | null;
}

export interface DayInput {
  flow?: CycleFlow | null;
  symptoms?: CycleSymptom[];
  note?: string | null;
  mood?: CycleMood | null;
}

/**
 * Cycle tracking: the owner's own data, on their own account only. There is no
 * admin, coach or staff route, and nothing here is cached, logged or shared.
 *
 * Errors: database errors on cycle rows are mapped to a generic message so the
 * bound values (notes, symptoms) can never reach a log line or Sentry.
 */
@Injectable()
export class CycleService {
  private readonly logger = new Logger('Cycle');

  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
  ) {}

  // ───────────────────────── settings ─────────────────────────

  async settings(userId: string) {
    return this.safely('read', async () => {
      const s = await this.prisma.cycleSettings.findUnique({ where: { userId } });
      return {
        enabled: s?.enabled ?? false,
        context: (s?.context ?? 'none') as CycleContext,
        remindersOn: s?.remindersOn ?? false,
        consentAt: s?.consentAt?.toISOString() ?? null,
        consentVersion: s?.consentVersion ?? null,
        consent: { status: consentStatus(s), currentVersion: CYCLE_CONSENT.current },
      };
    });
  }

  async updateSettings(userId: string, body: SettingsInput) {
    if (body.consent && body.consentVersion !== CYCLE_CONSENT.current) {
      throw new BadRequestException({ message: 'Read and accept the current consent text first.', code: 'consent_required' });
    }
    if (body.enabled === false && body.keepData === undefined) {
      throw new BadRequestException({ message: 'Choose whether to keep or delete your cycle history.', code: 'keep_data_required' });
    }
    await this.safely('write', async () => {
      const before = await this.prisma.cycleSettings.findUnique({ where: { userId } });
      if (body.enabled === false && body.keepData === false) {
        await this.withRecalc(userId, (tx) => this.wipeIn(tx, userId));
        return;
      }
      const consentNow = body.consent ? { consentAt: this.clock.now(), consentVersion: CYCLE_CONSENT.current } : {};
      const turningOn = body.enabled === true && !before?.enabled;
      if (turningOn) {
        // Not offered to a profile set to male, so it can't be switched on by mistake.
        // Turning it off and deleting stay open to everyone.
        const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { sex: true } });
        if (profile?.sex === 'male') throw new ForbiddenException({ message: 'Cycle tracking is not available for this profile.', code: 'cycle_not_offered' });
      }
      if (turningOn && !body.consent && consentStatus(before) !== 'current' && consentStatus(before) !== 'notice') {
        throw new BadRequestException({ message: 'Read and accept the current consent text first.', code: 'consent_required' });
      }
      const data = {
        ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
        ...(body.context !== undefined ? { context: body.context } : {}),
        ...(body.remindersOn !== undefined ? { remindersOn: body.remindersOn } : {}),
        ...consentNow,
      };
      const write = (tx: Tx) => tx.cycleSettings.upsert({ where: { userId }, create: { userId, ...data }, update: data });
      // Rest protection and the gentle quest follow the switch (and a renewed consent).
      const affectsProgress = (body.enabled !== undefined && body.enabled !== before?.enabled) || (!!body.consent && consentStatus(before) === 'outdated');
      if (affectsProgress) await this.withRecalc(userId, async (tx) => void (await write(tx)));
      else await write(this.prisma);
    });
    return this.settings(userId);
  }

  /** Full wipe: every logged day, settings and consent. Allowed whether the feature is on or off. */
  async wipe(userId: string) {
    await this.safely('write', () => this.withRecalc(userId, (tx) => this.wipeIn(tx, userId)));
    return this.settings(userId);
  }

  private async wipeIn(tx: Tx, userId: string): Promise<void> {
    await tx.cycleEntry.deleteMany({ where: { userId } });
    await tx.cycleDay.deleteMany({ where: { userId } });
    await tx.cycleSettings.deleteMany({ where: { userId } });
  }

  // ───────────────────────── days ─────────────────────────

  async days(userId: string, from: string, to: string) {
    if (!isCalendarDay(from) || !isCalendarDay(to)) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    if (from > to || addDays(from, CYCLE_MAX_RANGE_DAYS) < to) throw new BadRequestException('Ask for at most 800 days at once.');
    await this.requireActive(userId);
    return this.safely('read', async () => ({ days: await this.composeDays(userId, from, to) }));
  }

  async putDay(userId: string, date: string, body: DayInput) {
    if (!isCalendarDay(date)) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    const { today } = await this.requireActive(userId);
    this.assertLoggable(date, today);
    const flow = body.flow ?? null;
    const symptoms = [...new Set(body.symptoms ?? [])];
    const note = body.note?.trim() ? body.note.trim() : null;
    // Left out keeps the day's mood (an older app build edits a day without knowing about moods): read inside the write.
    await this.safely('write', () =>
      this.withRecalc(
        userId,
        async (tx) => {
          const current = await tx.cycleDay.findUnique({ where: { userId_date: { userId, date: dayToDb(date) } }, select: { mood: true, checkIn: true } });
          const mood = body.mood !== undefined ? body.mood : (current?.mood ?? null);
          // Only a check-in answer keeps an otherwise empty day row alive (timed entries live in their own table).
          const empty = (flow === null || flow === 'none') && symptoms.length === 0 && note === null && mood === null && !current?.checkIn;
          if (empty) {
            // No empty shells: a day with nothing logged is no row at all.
            await tx.cycleDay.deleteMany({ where: { userId, date: dayToDb(date) } });
            return;
          }
          const data = { flow, symptoms, note, mood };
          await tx.cycleDay.upsert({ where: { userId_date: { userId, date: dayToDb(date) } }, create: { userId, date: dayToDb(date), ...data }, update: data });
        },
        [date],
      ),
    );
    return this.dayView(userId, date);
  }

  /**
   * "My period was from X to Y": one write for the whole range, one recalculation.
   * Days that already log a period flow keep it; the others (spotting only included, it is replaced) get `flow` (medium by default).
   * Symptoms and notes already on those days are untouched. Without `end` only the start day is logged.
   */
  async putPeriod(userId: string, start: string, end: string | undefined, flow: CycleFlow) {
    if (!isCalendarDay(start) || (end !== undefined && !isCalendarDay(end))) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    const last = end ?? start;
    const { today } = await this.requireActive(userId);
    if (last < start) throw new BadRequestException({ message: 'The end cannot be before the start.', code: 'period_range' });
    if (last > today) throw new BadRequestException({ message: 'You can only log today or earlier.', code: 'future_date' });
    if (start < `${Number(today.slice(0, 4)) - CYCLE_WRITE_BACK_YEARS}${today.slice(4)}`) {
      throw new BadRequestException({ message: 'You can log up to two years back.', code: 'too_old' });
    }
    if (addDays(start, CYCLE_MAX_PERIOD_DAYS - 1) < last) {
      throw new BadRequestException({ message: 'A period can span up to 14 days here. Log longer ones in two parts.', code: 'period_too_long' });
    }
    const dates: string[] = [];
    for (let d = start; d <= last; d = addDays(d, 1)) dates.push(d);
    await this.safely('write', () =>
      this.withRecalc(
        userId,
        async (tx) => {
          const existing = await tx.cycleDay.findMany({ where: { userId, date: { gte: dayToDb(start), lte: dayToDb(last) } }, select: DAY_SELECT });
          const byDate = new Map(existing.map((r) => [dbToDay(r.date), r]));
          for (const date of dates) {
            const row = byDate.get(date);
            // Keep a period flow that is already logged; fill in the rest.
            if (row && isPeriodDay(toLog(row))) continue;
            await tx.cycleDay.upsert({ where: { userId_date: { userId, date: dayToDb(date) } }, create: { userId, date: dayToDb(date), flow, symptoms: [] }, update: { flow } });
          }
        },
        dates,
      ),
    );
    return this.days(userId, start, last);
  }

  async deleteDay(userId: string, date: string) {
    if (!isCalendarDay(date)) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    await this.requireActive(userId);
    await this.safely('write', () =>
      this.withRecalc(
        userId,
        async (tx) => {
          await tx.cycleEntry.deleteMany({ where: { userId, date: dayToDb(date) } });
          await tx.cycleDay.deleteMany({ where: { userId, date: dayToDb(date) } });
        },
        [date],
      ),
    );
    return { date, day: null };
  }

  /** "How are you feeling today?" on a symptom day: gentle movement, rest, or no suggestions for this cycle. */
  async checkIn(userId: string, choice: CycleCheckIn) {
    const { today } = await this.requireActive(userId);
    await this.safely('write', async () => {
      const [row, entries] = await Promise.all([
        this.prisma.cycleDay.findUnique({ where: { userId_date: { userId, date: dayToDb(today) } }, select: DAY_SELECT }),
        this.prisma.cycleEntry.findMany({ where: { userId, date: dayToDb(today) }, select: { date: true, symptoms: true, flow: true } }),
      ]);
      const todays = mergedLogs(row ? [row] : [], entries).find((d) => d.date === today);
      if (!todays || !isSymptomDay(todays)) throw new ConflictException({ message: 'Log how today is going first.', code: 'not_a_symptom_day' });
      // A day with only timed entries has no day row yet: the answer creates it.
      const day = { userId_date: { userId, date: dayToDb(today) } };
      await this.withRecalc(userId, async (tx) => void (await tx.cycleDay.upsert({ where: day, create: { userId, date: dayToDb(today), symptoms: [], checkIn: choice }, update: { checkIn: choice } })), [today]);
    });
    return this.summary(userId);
  }

  async dismissGap(userId: string) {
    await this.requireActive(userId);
    await this.safely('write', () => this.prisma.cycleSettings.update({ where: { userId }, data: { gapDismissedAt: this.clock.now() } }));
    return this.summary(userId);
  }

  // ───────────────────────── summary ─────────────────────────

  async summary(userId: string) {
    const { today, time, settings, profile } = await this.requireActive(userId);
    return this.safely('read', async () => {
      const [rows, entryRows] = await Promise.all([
        this.prisma.cycleDay.findMany({ where: { userId }, select: DAY_SELECT, orderBy: { date: 'asc' } }),
        this.prisma.cycleEntry.findMany({ where: { userId }, select: { date: true, symptoms: true, flow: true } }),
      ]);
      const logs = mergedLogs(rows, entryRows);
      const list = periods(logs);
      const context = settings.context as CycleContext;
      const predicts = context === 'none';

      // The insight counts logged training sessions only; rest days are not zeros.
      const first = list[0]?.start;
      const activities = first
        ? await this.prisma.activity.findMany({ where: { userId, deletedAt: null, status: 'accepted', localDate: { gte: first } }, select: { typeKey: true, localDate: true, durationSec: true } })
        : [];
      const sessions = activities.filter((a) => getActivityType(a.typeKey)?.isTraining).map((a) => ({ date: a.localDate, minutes: a.durationSec / 60 }));

      let gapNote = null;
      if (this.config.get('CYCLE_GAP_NOTE_ENABLED', { infer: true })) {
        const lastActivity = await this.prisma.activity.findFirst({ where: { userId, deletedAt: null }, orderBy: { localDate: 'desc' }, select: { localDate: true } });
        const lastDay = logs[logs.length - 1]?.date ?? null;
        const lastLoggedDate = [lastActivity?.localDate ?? null, lastDay].filter((d): d is string => !!d).sort().pop() ?? null;
        gapNote = cycleGapNote({
          enabled: true,
          context,
          periods: list,
          lastLoggedDate,
          // The dismissal's calendar day in the athlete's timezone, never the raw timestamp.
          dismissedOn: settings.gapDismissedAt ? todayFor(profile.utcOffsetMinutes, settings.gapDismissedAt) : null,
          today,
          under18: ageBracket(profile.birthYear, today)?.key === 'u18',
        });
      }

      const estimate = predicts ? estimateNext(list) : null;

      return {
        today,
        /** The athlete's current local time (HH:MM), so the app prefills what the API will accept. */
        time,
        context,
        currentPeriod: currentPeriod(list, today),
        estimate,
        periodsLogged: list.length,
        periodsToEstimate: predicts ? periodsToEstimate(list) : null,
        overdueDays: estimateOverdueDays(estimate, list, today),
        cycleLengths: cycleLengths(list).slice(-6),
        insight: cycleInsight(list, sessions),
        gapNote,
        checkIn: checkInState(logs, today),
        consentNotice: consentStatus(settings) === 'notice',
      };
    });
  }

  // ───────────────────────── helpers ─────────────────────────

  private async dayView(userId: string, date: string) {
    const days = await this.safely('read', () => this.composeDays(userId, date, date));
    return { date, day: days[0] ?? null };
  }

  /** The logged days in a range, each with its timed entries. A day that only has entries is included. */
  private async composeDays(userId: string, from: string, to: string) {
    const range = { gte: dayToDb(from), lte: dayToDb(to) };
    const [rows, entries] = await Promise.all([
      this.prisma.cycleDay.findMany({ where: { userId, date: range }, select: DAY_SELECT }),
      this.prisma.cycleEntry.findMany({ where: { userId, date: range }, select: ENTRY_SELECT, orderBy: [{ time: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    const byDate = new Map<string, { row?: CycleDayRow; entries: CycleEntryRow[] }>();
    for (const row of rows) byDate.set(dbToDay(row.date), { row, entries: [] });
    for (const entry of entries) {
      const key = dbToDay(entry.date);
      const slot = byDate.get(key) ?? { entries: [] };
      slot.entries.push(entry);
      byDate.set(key, slot);
    }
    return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, { row, entries: list }]) => ({
      ...(row ? toView(row) : { date, flow: null, symptoms: [] as string[], note: null, checkIn: null, mood: null }),
      entries: list.map(entryView),
    }));
  }

  // ───────────────────────── timed entries ─────────────────────────

  /** Add or edit a timed entry inside a day (the hourly agenda). */
  async putEntry(userId: string, body: EntryInput) {
    if (!isCalendarDay(body.date)) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    const { today, time } = await this.requireActive(userId);
    this.assertLoggable(body.date, today);
    if (body.date === today && body.time > time) throw new BadRequestException({ message: 'You can only log a time that has already passed.', code: 'future_time' });
    const symptoms = [...new Set(body.symptoms ?? [])];
    const note = body.note?.trim() ? body.note.trim() : null;
    const mood = body.mood ?? null;
    const flow = body.flow ?? null;
    if (mood === null && flow === null && symptoms.length === 0 && note === null) {
      throw new BadRequestException({ message: 'Add a flow, a mood, a symptom or a note.', code: 'entry_empty' });
    }
    const date = dayToDb(body.date);
    await this.safely('write', async () => {
      if (!body.id && (await this.prisma.cycleEntry.count({ where: { userId, date } })) >= MAX_ENTRIES_PER_DAY) {
        throw new BadRequestException({ message: 'That is a lot of entries for one day. Edit one instead.', code: 'too_many_entries' });
      }
      await this.withRecalc(
        userId,
        async (tx) => {
          if (body.id) {
            const done = await tx.cycleEntry.updateMany({ where: { id: body.id, userId, date }, data: { time: body.time, flow, mood, symptoms, note } });
            if (done.count === 0) throw new NotFoundException('Not found.');
          } else {
            await tx.cycleEntry.create({ data: { userId, date, time: body.time, flow, mood, symptoms, note } });
          }
        },
        [body.date],
      );
    });
    return this.dayView(userId, body.date);
  }

  async deleteEntry(userId: string, id: string) {
    await this.requireActive(userId);
    const entry = await this.safely('read', () => this.prisma.cycleEntry.findFirst({ where: { id, userId }, select: { date: true } }));
    if (!entry) throw new NotFoundException('Not found.');
    const date = dbToDay(entry.date);
    await this.safely('write', () => this.withRecalc(userId, async (tx) => void (await tx.cycleEntry.deleteMany({ where: { id, userId } })), [date]));
    return this.dayView(userId, date);
  }

  /** A day can be logged when it is today or earlier, and within two years. */
  private assertLoggable(date: string, today: string): void {
    if (date > today) throw new BadRequestException({ message: 'You can only log today or earlier.', code: 'future_date' });
    if (date < `${Number(today.slice(0, 4)) - CYCLE_WRITE_BACK_YEARS}${today.slice(4)}`) {
      throw new BadRequestException({ message: 'You can log up to two years back.', code: 'too_old' });
    }
  }

  /** 403 unless the feature is on with a consent that is still valid. */
  private async requireActive(userId: string) {
    const [settings, profile] = await this.safely('read', () =>
      Promise.all([
        this.prisma.cycleSettings.findUnique({ where: { userId } }),
        this.prisma.profile.findUnique({ where: { userId }, select: { utcOffsetMinutes: true, birthYear: true } }),
      ]),
    );
    if (!settings?.enabled) throw new ForbiddenException({ message: 'Cycle tracking is off.', code: 'cycle_disabled' });
    if (!cycleActive(settings)) throw new ForbiddenException({ message: 'Read and accept the updated consent to keep using cycle tracking.', code: 'consent_outdated' });
    const p = profile ?? { utcOffsetMinutes: 0, birthYear: null };
    // "Today" is the athlete's calendar day: a log at 23:30 in Lisbon belongs to that Lisbon day.
    const now = this.clock.now();
    return { settings, profile: p, today: todayFor(p.utcOffsetMinutes, now), time: new Date(now.getTime() + p.utcOffsetMinutes * 60_000).toISOString().slice(11, 16) };
  }

  /**
   * Run a write and, when the athlete has a character, the recalculation it calls for in
   * the same transaction: protected rest days and the gentle quest are recomputed from the
   * data, so back-filling yesterday restores yesterday's protection.
   */
  private async withRecalc(userId: string, work: (tx: Tx) => Promise<void>, dates: string[] = []): Promise<void> {
    const character = await this.prisma.character.findUnique({ where: { userId }, select: { userId: true } });
    if (!character) {
      await this.prisma.$transaction(async (tx) => work(tx));
      return;
    }
    await this.progression.mutate(userId, async (tx) => {
      await work(tx);
      return { value: null, trigger: { type: CYCLE_RECALC_TRIGGER, ...(dates.length ? { dates } : {}) } };
    });
  }

  /**
   * Database errors here could carry the bound values (a note, symptoms) in their
   * message. They are replaced by a generic error; only the error class and Prisma
   * code are logged and reported.
   */
  private async safely<T>(op: 'read' | 'write', fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof HttpException) throw error;
      const code = (error as { code?: unknown })?.code;
      const kind = `${(error as Error)?.name ?? 'Error'}${typeof code === 'string' ? ` ${code}` : ''}`;
      // The global filter logs and reports the generic 500 below; this line adds the cause without values.
      this.logger.error(`cycle ${op} failed: ${kind}`);
      throw new InternalServerErrorException({ message: 'Your cycle log could not be saved or loaded. Nothing else was affected. Try again.', code: 'cycle_error' });
    }
  }
}

const toView = (row: CycleDayRow) => ({ date: dbToDay(row.date), flow: row.flow, symptoms: row.symptoms, note: row.note, checkIn: row.checkIn, mood: row.mood ?? null });

