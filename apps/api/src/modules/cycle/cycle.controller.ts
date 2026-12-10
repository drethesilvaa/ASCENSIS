import { CYCLE_CHECK_INS, CYCLE_CONTEXTS, CYCLE_FLOWS, CYCLE_MOODS, CYCLE_SYMPTOMS } from '@ascensis/engine';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { ENTRY_TIME } from './cycle-data.js';
import { CycleService } from './cycle.service.js';

const settingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    /** Explicit consent (Art. 9(2)(a)): required to turn the feature on, with the version read. */
    consent: z.literal(true).optional(),
    consentVersion: z.string().max(40).optional(),
    /** Required when turning off: keep the history (stops all use) or delete everything. */
    keepData: z.boolean().optional(),
    context: z.enum(CYCLE_CONTEXTS).optional(),
    remindersOn: z.boolean().optional(),
  })
  .strict();

const daySchema = z
  .object({
    flow: z.enum(CYCLE_FLOWS).nullable().optional(),
    symptoms: z.array(z.enum(CYCLE_SYMPTOMS)).max(CYCLE_SYMPTOMS.length).optional(),
    note: z.string().max(280).nullable().optional(),
    /** Left out = keep what the day already has (older app builds never send it). */
    mood: z.enum(CYCLE_MOODS).nullable().optional(),
  })
  .strict();

const dayBodySchema = daySchema.extend({ date: z.string() }).strict();
const entrySchema = z
  .object({
    /** Present to edit an entry; left out to add one. */
    id: z.string().uuid().optional(),
    date: z.string(),
    time: z.string().regex(ENTRY_TIME),
    flow: z.enum(CYCLE_FLOWS).nullable().optional(),
    mood: z.enum(CYCLE_MOODS).nullable().optional(),
    symptoms: z.array(z.enum(CYCLE_SYMPTOMS)).max(CYCLE_SYMPTOMS.length).optional(),
    note: z.string().max(280).nullable().optional(),
  })
  .strict();
const idSchema = z.object({ id: z.string().uuid() }).strict();
const dateSchema = z.object({ date: z.string() }).strict();
const periodSchema = z.object({ start: z.string(), end: z.string().optional(), flow: z.enum(['light', 'medium', 'heavy']).optional() }).strict();
const rangeSchema = z.object({ from: z.string(), to: z.string() }).strict();
const checkInSchema = z.object({ choice: z.enum(CYCLE_CHECK_INS) }).strict();

/**
 * Cycle tracking (docs/plan/cycle-tracking.md). Every route works on the signed-in
 * account's own data only; there is no route for anyone else's (no admin, coach or
 * staff access). Settings and the full wipe answer while the feature is off; the
 * data routes answer 403 (`cycle_disabled` or `consent_outdated`).
 *
 * Request and response bodies here are never logged and never sent to Sentry or
 * analytics (see `src/instrument.ts` and `common/exception.filter.ts`).
 */
@Controller('cycle')
export class CycleController {
  constructor(private readonly cycle: CycleService) {}

  @Get('settings')
  settings(@CurrentUser() user: AuthUser) {
    return this.cycle.settings(user.id);
  }

  @Put('settings')
  updateSettings(@CurrentUser() user: AuthUser, @Body(new ZodPipe(settingsSchema)) body: z.infer<typeof settingsSchema>) {
    return this.cycle.updateSettings(user.id, body);
  }

  // The date-in-body routes below are the ones the app uses: a calendar day in a URL (path or
  // query) lands in proxy and CDN access logs, which this API cannot scrub. The URL-based routes
  // further down stay only for app builds released before this change; retire them once those fade.
  @Post('days/search')
  @HttpCode(200)
  daysInRange(@CurrentUser() user: AuthUser, @Body(new ZodPipe(rangeSchema)) body: z.infer<typeof rangeSchema>) {
    return this.cycle.days(user.id, body.from, body.to);
  }

  @Put('day')
  saveDay(@CurrentUser() user: AuthUser, @Body(new ZodPipe(dayBodySchema)) body: z.infer<typeof dayBodySchema>) {
    const { date, ...day } = body;
    return this.cycle.putDay(user.id, date, day);
  }

  /** "My period was from X to Y" in one go (dates in the body, like the routes above). */
  @Put('period')
  savePeriod(@CurrentUser() user: AuthUser, @Body(new ZodPipe(periodSchema)) body: z.infer<typeof periodSchema>) {
    return this.cycle.putPeriod(user.id, body.start, body.end, body.flow ?? 'medium');
  }

  /** A timed entry inside a day (the hourly agenda). */
  @Put('entry')
  saveEntry(@CurrentUser() user: AuthUser, @Body(new ZodPipe(entrySchema)) body: z.infer<typeof entrySchema>) {
    return this.cycle.putEntry(user.id, body);
  }

  @Post('entry/delete')
  @HttpCode(200)
  removeEntry(@CurrentUser() user: AuthUser, @Body(new ZodPipe(idSchema)) body: z.infer<typeof idSchema>) {
    return this.cycle.deleteEntry(user.id, body.id);
  }

  @Post('day/delete')
  @HttpCode(200)
  removeDay(@CurrentUser() user: AuthUser, @Body(new ZodPipe(dateSchema)) body: z.infer<typeof dateSchema>) {
    return this.cycle.deleteDay(user.id, body.date);
  }

  /** Legacy (date in the URL): old app builds only. */
  @Get('days')
  days(@CurrentUser() user: AuthUser, @Query(new ZodPipe(rangeSchema)) query: z.infer<typeof rangeSchema>) {
    return this.cycle.days(user.id, query.from, query.to);
  }

  /** Legacy (date in the URL): old app builds only. */
  @Put('days/:date')
  putDay(@CurrentUser() user: AuthUser, @Param('date') date: string, @Body(new ZodPipe(daySchema)) body: z.infer<typeof daySchema>) {
    return this.cycle.putDay(user.id, date, body);
  }

  /** Legacy (date in the URL): old app builds only. */
  @Delete('days/:date')
  deleteDay(@CurrentUser() user: AuthUser, @Param('date') date: string) {
    return this.cycle.deleteDay(user.id, date);
  }

  @Put('check-in')
  checkIn(@CurrentUser() user: AuthUser, @Body(new ZodPipe(checkInSchema)) body: z.infer<typeof checkInSchema>) {
    return this.cycle.checkIn(user.id, body.choice);
  }

  @Post('gap-dismiss')
  @HttpCode(200)
  dismissGap(@CurrentUser() user: AuthUser) {
    return this.cycle.dismissGap(user.id);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.cycle.summary(user.id);
  }

  /** Full wipe: every logged day, the settings and the consent. */
  @Delete()
  wipe(@CurrentUser() user: AuthUser) {
    return this.cycle.wipe(user.id);
  }
}
