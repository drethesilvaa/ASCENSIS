import {
  addDays,
  ageBracket,
  checkInState,
  currentPeriod,
  cycleGapNote,
  cycleInsight,
  cycleLengths,
  estimateNext,
  getActivityType,
  isSymptomDay,
  periods,
  type CycleCheckIn,
  type CycleContext,
  type CycleFlow,
  type CycleSymptom,
} from '@ascensis/engine';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock, todayFor } from '../../common/dates.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import type { Env } from '../../config/env.js';
import { ProgressionService } from '../progression/progression.service.js';
import { CYCLE_CONSENT, consentStatus, cycleActive } from './consent.js';
import { dayToDb, dbToDay, isCalendarDay, toLog, type CycleDayRow } from './cycle-data.js';

/** How far back a day can be written. Deleting has no limit, so old entries can always go. */
export const CYCLE_WRITE_BACK_YEARS = 2;
/** Widest range one `GET /cycle/days` may ask for. */
export const CYCLE_MAX_RANGE_DAYS = 800;
/** Recalculations started by the cycle are labelled neutrally in the athlete's own history. */
export const CYCLE_RECALC_TRIGGER = 'rest_days_updated';

const DAY_SELECT = { date: true, flow: true, symptoms: true, note: true, checkIn: true } as const;

export interface SettingsInput {
  enabled?: boolean;
  consent?: true;
  consentVersion?: string;
  keepData?: boolean;
  context?: CycleContext;
  remindersOn?: boolean;
}

export interface DayInput {
  flow?: CycleFlow | null;
  symptoms?: CycleSymptom[];
  note?: string | null;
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
    await tx.cycleDay.deleteMany({ where: { userId } });
    await tx.cycleSettings.deleteMany({ where: { userId } });
  }

  // ───────────────────────── days ─────────────────────────

  async days(userId: string, from: string, to: string) {
    if (!isCalendarDay(from) || !isCalendarDay(to)) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    if (from > to || addDays(from, CYCLE_MAX_RANGE_DAYS) < to) throw new BadRequestException('Ask for at most 800 days at once.');
    await this.requireActive(userId);
    return this.safely('read', async () => {
      const rows = await this.prisma.cycleDay.findMany({ where: { userId, date: { gte: dayToDb(from), lte: dayToDb(to) } }, select: DAY_SELECT, orderBy: { date: 'asc' } });
      return { days: rows.map(toView) };
    });
  }

  async putDay(userId: string, date: string, body: DayInput) {
    if (!isCalendarDay(date)) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    const { today } = await this.requireActive(userId);
    if (date > today) throw new BadRequestException({ message: 'You can only log today or earlier.', code: 'future_date' });
    if (date < `${Number(today.slice(0, 4)) - CYCLE_WRITE_BACK_YEARS}${today.slice(4)}`) {
      throw new BadRequestException({ message: 'You can log up to two years back.', code: 'too_old' });
    }
    const flow = body.flow ?? null;
    const symptoms = [...new Set(body.symptoms ?? [])];
    const note = body.note?.trim() ? body.note.trim() : null;
    const empty = (flow === null || flow === 'none') && symptoms.length === 0 && note === null;
    await this.safely('write', () =>
      this.withRecalc(
        userId,
        async (tx) => {
          if (empty) {
            // No empty shells: a day with nothing logged is no row at all.
            await tx.cycleDay.deleteMany({ where: { userId, date: dayToDb(date) } });
            return;
          }
          const data = { flow, symptoms, note };
          await tx.cycleDay.upsert({ where: { userId_date: { userId, date: dayToDb(date) } }, create: { userId, date: dayToDb(date), ...data }, update: data });
        },
        [date],
      ),
    );
    return this.dayView(userId, date);
  }

  async deleteDay(userId: string, date: string) {
    if (!isCalendarDay(date)) throw new BadRequestException('Dates must be YYYY-MM-DD.');
    await this.requireActive(userId);
    await this.safely('write', () => this.withRecalc(userId, async (tx) => void (await tx.cycleDay.deleteMany({ where: { userId, date: dayToDb(date) } })), [date]));
    return { date, day: null };
  }

  /** "How are you feeling today?" on a symptom day: gentle movement, rest, or no suggestions for this cycle. */
  async checkIn(userId: string, choice: CycleCheckIn) {
    const { today } = await this.requireActive(userId);
    await this.safely('write', async () => {
      const row = await this.prisma.cycleDay.findUnique({ where: { userId_date: { userId, date: dayToDb(today) } }, select: DAY_SELECT });
      if (!row || !checkInAllowed(row)) throw new ConflictException({ message: 'Log how today is going first.', code: 'not_a_symptom_day' });
      await this.withRecalc(userId, async (tx) => void (await tx.cycleDay.update({ where: { userId_date: { userId, date: dayToDb(today) } }, data: { checkIn: choice } })), [today]);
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
    const { today, settings, profile } = await this.requireActive(userId);
    return this.safely('read', async () => {
      const rows = await this.prisma.cycleDay.findMany({ where: { userId }, select: DAY_SELECT, orderBy: { date: 'asc' } });
      const logs = rows.map(toLog);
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
        const lastDay = rows[rows.length - 1] ? dbToDay(rows[rows.length - 1]!.date) : null;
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

      return {
        today,
        context,
        currentPeriod: currentPeriod(list, today),
        estimate: predicts ? estimateNext(list) : null,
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
    const row = await this.safely('read', () => this.prisma.cycleDay.findUnique({ where: { userId_date: { userId, date: dayToDb(date) } }, select: DAY_SELECT }));
    return { date, day: row ? toView(row) : null };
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
    return { settings, profile: p, today: todayFor(p.utcOffsetMinutes, this.clock.now()) };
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

const toView = (row: CycleDayRow) => ({ date: dbToDay(row.date), flow: row.flow, symptoms: row.symptoms, note: row.note, checkIn: row.checkIn });

const checkInAllowed = (row: CycleDayRow): boolean => isSymptomDay(toLog(row));
