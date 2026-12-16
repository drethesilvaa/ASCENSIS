import { addDays } from '@ascensis/engine';
import { Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { todayFor } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { RequiresFeature } from '../billing/requires-feature.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { cardsFor } from '../social/players.js';
import {
  checkWorkout, libraryItemSchema, listQuery, sendPlanSchema, sendSchema, statsQuery, TYPE_FOR_KIND, workoutSchema,
  type PlanInput, type WorkoutInput,
} from './coach-workouts.schemas.js';
import { CoachWorkoutsService } from './coach-workouts.service.js';
import type { z } from 'zod';

const OPEN = ['assigned', 'skipped'];
const fields = (w: WorkoutInput, crossfit = false) => ({
  kind: w.kind,
  name: w.name,
  typeKey: w.kind === 'hybrid' && crossfit ? 'crossfit' : TYPE_FOR_KIND[w.kind],
  payload: w.payload as Prisma.InputJsonValue,
  note: w.note ?? null,
  dueOn: w.dueOn ?? null,
  restSec: w.restSec ?? null,
});
const counts = (ws: { status: string }[]) => ({ total: ws.length, done: ws.filter((w) => w.status === 'done').length, skipped: ws.filter((w) => w.status === 'skipped').length });

/**
 * Training a coach sends: single workouts (strength, run, ride, swim, hybrid,
 * BJJ class) and plans over several weeks, to the athletes they coach or to a
 * whole organisation they organise. Sending needs the Coach plan; athletes
 * never pay. The coach reads only the sessions that completed their workouts.
 */
@Controller()
export class CoachWorkoutsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly workouts: CoachWorkoutsService,
  ) {}

  // ───────────── Coach: workouts ─────────────

  @RequiresFeature('coach')
  @Post('coach/workouts')
  async send(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(sendSchema)) body: z.infer<typeof sendSchema>) {
    checkWorkout(body.workout);
    const to = await this.workouts.recipients(coach.id, body.athleteIds, body.organisationId);
    const organisationId = body.organisationId ?? null;
    const crossfit = await this.workouts.crossfitAthletes(coach.id, to);
    const created = await this.prisma.$transaction(to.map((athleteId) => this.prisma.coachWorkout.create({ data: { coachId: coach.id, athleteId, organisationId, ...fields(body.workout, crossfit.has(athleteId)) } })));
    const from = await this.senderName(coach.id, organisationId);
    void this.notifications.push(await this.notifications.create(created.map((w) => ({
      userId: w.athleteId,
      category: 'social' as const,
      title: 'New workout from your coach',
      body: `${from} sent you a workout: ${w.name}.`,
      data: { screen: 'coach-workout', id: w.id },
      actorId: coach.id,
    }))));
    return { sent: created.length, workouts: created };
  }

  @RequiresFeature('coach')
  @Get('coach/workouts')
  async sent(@CurrentUser() coach: AuthUser, @Query(new ZodPipe(listQuery)) query: { athleteId?: string }) {
    await this.workouts.reopenDeleted({ coachId: coach.id });
    const rows = await this.prisma.coachWorkout.findMany({ where: { coachId: coach.id, planId: null, ...(query.athleteId ? { athleteId: query.athleteId } : {}) }, orderBy: { createdAt: 'desc' }, take: 200 });
    const cards = await cardsFor(this.prisma, rows.map((r) => r.athleteId));
    return rows.map((r) => ({ ...r, athlete: cards.get(r.athleteId) ?? null }));
  }

  /** Edit while the athlete has not done it. The athlete is told once. */
  @RequiresFeature('coach')
  @Patch('coach/workouts/:id')
  async edit(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(workoutSchema)) body: WorkoutInput) {
    checkWorkout(body);
    const row = await this.prisma.coachWorkout.findFirst({ where: { id, coachId: coach.id } });
    if (!row) throw new NotFoundException('Workout not found.');
    if (!OPEN.includes(row.status)) throw new ConflictException('This workout is already done, so it can no longer be changed.');
    const crossfit = await this.workouts.crossfitAthletes(coach.id, [row.athleteId]);
    const updated = await this.prisma.coachWorkout.update({ where: { id }, data: { ...fields(body, crossfit.has(row.athleteId)), status: 'assigned', editedAt: new Date() } });
    const from = await this.senderName(coach.id, row.organisationId);
    void this.notifications.push(await this.notifications.create([{
      userId: row.athleteId,
      category: 'social',
      title: 'Workout updated',
      body: `${from} changed ${updated.name}.`,
      data: { screen: 'coach-workout', id },
      actorId: coach.id,
      // Several quick edits reach the lock screen once.
      group: `coach-workout:${id}`,
    }]));
    return updated;
  }

  @RequiresFeature('coach')
  @HttpCode(204)
  @Delete('coach/workouts/:id')
  async remove(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const row = await this.prisma.coachWorkout.findFirst({ where: { id, coachId: coach.id }, select: { status: true } });
    if (!row) throw new NotFoundException('Workout not found.');
    if (!OPEN.includes(row.status)) throw new ConflictException('This workout is already done, so it stays in the athlete’s history.');
    await this.prisma.coachWorkout.delete({ where: { id } });
  }

  /** The session that completed the workout: the one session the coach may read without session sharing. */
  @RequiresFeature('coach')
  @Get('coach/workouts/:id/result')
  async result(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.workouts.reopenDeleted({ coachId: coach.id });
    const row = await this.prisma.coachWorkout.findFirst({
      where: { id, coachId: coach.id },
      include: { activity: { select: { id: true, typeKey: true, startedAt: true, localDate: true, durationSec: true, metrics: true, notes: true, deletedAt: true, sets: { orderBy: { position: 'asc' }, select: { exerciseKey: true, reps: true, weightKg: true, holdSec: true, rpe: true, distanceM: true, calories: true, isWarmup: true } } } } },
    });
    if (!row) throw new NotFoundException('Workout not found.');
    const cards = await cardsFor(this.prisma, [row.athleteId]);
    const { activity, ...workout } = row;
    return { workout: { ...workout, athlete: cards.get(row.athleteId) ?? null }, activity: activity && !activity.deletedAt ? { ...activity, deletedAt: undefined } : null };
  }

  // ───────────── Coach: plans ─────────────

  /** One plan per athlete, its workouts placed on their days from the Monday it starts. */
  @RequiresFeature('coach')
  @Post('coach/plans')
  async sendPlan(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(sendPlanSchema)) body: z.infer<typeof sendPlanSchema>) {
    for (const item of body.plan.items) checkWorkout(item.workout);
    const to = await this.workouts.recipients(coach.id, body.athleteIds, body.organisationId);
    const organisationId = body.organisationId ?? null;
    const crossfit = await this.workouts.crossfitAthletes(coach.id, to);
    const plans = await this.prisma.$transaction(async (tx) => {
      const out = [];
      for (const athleteId of to) {
        const plan = await tx.coachPlan.create({ data: { coachId: coach.id, athleteId, organisationId, name: body.plan.name, note: body.plan.note ?? null, weeks: body.plan.weeks, startsOn: body.startsOn } });
        await tx.coachWorkout.createMany({
          data: body.plan.items.map((i) => ({
            coachId: coach.id, athleteId, organisationId, planId: plan.id, week: i.week, day: i.day,
            ...fields({ ...i.workout, dueOn: addDays(body.startsOn, (i.week - 1) * 7 + i.day) }, crossfit.has(athleteId)),
          })),
        });
        out.push(plan);
      }
      return out;
    }, { timeout: 30_000 });
    const from = await this.senderName(coach.id, organisationId);
    void this.notifications.push(await this.notifications.create(plans.map((p) => ({
      userId: p.athleteId,
      category: 'social' as const,
      title: 'New training plan',
      body: `${from} sent you a ${p.weeks}-week plan: ${p.name}.`,
      data: { screen: 'coach-plan', id: p.id },
      actorId: coach.id,
    }))));
    return { sent: plans.length, plans };
  }

  @RequiresFeature('coach')
  @Get('coach/plans')
  async plans(@CurrentUser() coach: AuthUser) {
    await this.workouts.reopenDeleted({ coachId: coach.id });
    const rows = await this.prisma.coachPlan.findMany({ where: { coachId: coach.id }, orderBy: { createdAt: 'desc' }, take: 100, include: { workouts: { select: { status: true } }, organisation: { select: { name: true } } } });
    const cards = await cardsFor(this.prisma, rows.map((r) => r.athleteId));
    return rows.map(({ workouts, ...p }) => ({ ...p, athlete: cards.get(p.athleteId) ?? null, counts: counts(workouts) }));
  }

  @RequiresFeature('coach')
  @Get('coach/plans/:id')
  async plan(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.workouts.reopenDeleted({ coachId: coach.id });
    const row = await this.prisma.coachPlan.findFirst({ where: { id, coachId: coach.id }, include: { workouts: { orderBy: [{ week: 'asc' }, { day: 'asc' }] }, organisation: { select: { name: true } } } });
    if (!row) throw new NotFoundException('Plan not found.');
    const cards = await cardsFor(this.prisma, [row.athleteId]);
    return { ...row, athlete: cards.get(row.athleteId) ?? null, counts: counts(row.workouts) };
  }

  /** Ends a plan: its open workouts go; done ones stay in the athlete's history. */
  @RequiresFeature('coach')
  @HttpCode(204)
  @Delete('coach/plans/:id')
  async removePlan(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const row = await this.prisma.coachPlan.findFirst({ where: { id, coachId: coach.id }, select: { id: true } });
    if (!row) throw new NotFoundException('Plan not found.');
    await this.prisma.$transaction([
      this.prisma.coachWorkout.deleteMany({ where: { planId: id, status: { in: OPEN } } }),
      this.prisma.coachPlan.delete({ where: { id } }),
    ]);
  }

  // ───────────── Coach: library and progress ─────────────

  @RequiresFeature('coach')
  @Get('coach/library')
  async library(@CurrentUser() coach: AuthUser) {
    return this.prisma.coachLibraryItem.findMany({ where: { coachId: coach.id }, orderBy: { updatedAt: 'desc' }, take: 200 });
  }

  @RequiresFeature('coach')
  @Post('coach/library')
  async save(@CurrentUser() coach: AuthUser, @Body(new ZodPipe(libraryItemSchema)) body: z.infer<typeof libraryItemSchema>) {
    this.checkLibrary(body);
    return this.prisma.coachLibraryItem.create({ data: { coachId: coach.id, kind: body.kind, name: body.name, data: body.data as Prisma.InputJsonValue } });
  }

  @RequiresFeature('coach')
  @Patch('coach/library/:id')
  async update(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(libraryItemSchema)) body: z.infer<typeof libraryItemSchema>) {
    this.checkLibrary(body);
    const done = await this.prisma.coachLibraryItem.updateMany({ where: { id, coachId: coach.id }, data: { kind: body.kind, name: body.name, data: body.data as Prisma.InputJsonValue } });
    if (done.count === 0) throw new NotFoundException('Not in your library.');
    return this.prisma.coachLibraryItem.findUniqueOrThrow({ where: { id } });
  }

  @RequiresFeature('coach')
  @HttpCode(204)
  @Delete('coach/library/:id')
  async unsave(@CurrentUser() coach: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const done = await this.prisma.coachLibraryItem.deleteMany({ where: { id, coachId: coach.id } });
    if (done.count === 0) throw new NotFoundException('Not in your library.');
  }

  /** Completion per athlete, week by week (the coach's dashboard). */
  @RequiresFeature('coach')
  @Get('coach/stats')
  async stats(@CurrentUser() coach: AuthUser, @Query(new ZodPipe(statsQuery)) query: { weeks: number }) {
    await this.workouts.reopenDeleted({ coachId: coach.id });
    const profile = await this.prisma.profile.findUnique({ where: { userId: coach.id }, select: { utcOffsetMinutes: true } });
    const weekly = await this.workouts.weekly(coach.id, todayFor(profile?.utcOffsetMinutes ?? 0), query.weeks);
    const cards = await cardsFor(this.prisma, [...weekly.keys()]);
    const athletes = [...weekly.entries()].map(([athleteId, weeks]) => {
      const assigned = weeks.reduce((n, w) => n + w.assigned, 0);
      const done = weeks.reduce((n, w) => n + w.done, 0);
      return { athleteId, athlete: cards.get(athleteId) ?? null, weeks, assigned, done, rate: assigned ? Math.round((done / assigned) * 100) : null };
    }).sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
    const assigned = athletes.reduce((n, a) => n + a.assigned, 0);
    const done = athletes.reduce((n, a) => n + a.done, 0);
    return { weeks: query.weeks, assigned, done, rate: assigned ? Math.round((done / assigned) * 100) : null, athletes };
  }

  // ───────────── Athlete ─────────────

  /** Open workouts first (due soonest), then the last 30 done or skipped. */
  @Get('me/coach-workouts')
  async mine(@CurrentUser() athlete: AuthUser) {
    await this.workouts.reopenDeleted({ athleteId: athlete.id });
    const visible = await this.workouts.visibleTo(athlete.id);
    const [open, past] = await Promise.all([
      this.prisma.coachWorkout.findMany({ where: { ...visible, status: 'assigned' }, orderBy: [{ dueOn: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }], take: 60, include: { organisation: { select: { name: true } } } }),
      this.prisma.coachWorkout.findMany({ where: { ...visible, status: { in: ['done', 'skipped'] } }, orderBy: { updatedAt: 'desc' }, take: 30, include: { organisation: { select: { name: true } } } }),
    ]);
    const cards = await cardsFor(this.prisma, [...new Set([...open, ...past].map((r) => r.coachId))]);
    const withCoach = <T extends { coachId: string }>(r: T) => ({ ...r, coach: cards.get(r.coachId) ?? null });
    return { open: open.map(withCoach), past: past.map(withCoach) };
  }

  @Get('me/coach-workouts/:id')
  async one(@CurrentUser() athlete: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.workouts.reopenDeleted({ athleteId: athlete.id });
    const row = await this.prisma.coachWorkout.findFirst({ where: { ...(await this.workouts.visibleTo(athlete.id)), id }, include: { organisation: { select: { name: true } }, plan: { select: { id: true, name: true } } } });
    if (!row) throw new NotFoundException('Workout not found.');
    const cards = await cardsFor(this.prisma, [row.coachId]);
    return { ...row, coach: cards.get(row.coachId) ?? null };
  }

  @HttpCode(200)
  @Post('me/coach-workouts/:id/skip')
  async skip(@CurrentUser() athlete: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const done = await this.prisma.coachWorkout.updateMany({ where: { id, athleteId: athlete.id, status: 'assigned' }, data: { status: 'skipped' } });
    if (done.count === 0) throw new NotFoundException('Workout not found.');
    return { status: 'skipped' };
  }

  /** Undo a skip: back on the list. */
  @HttpCode(200)
  @Post('me/coach-workouts/:id/reopen')
  async reopen(@CurrentUser() athlete: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const done = await this.prisma.coachWorkout.updateMany({ where: { id, athleteId: athlete.id, status: 'skipped' }, data: { status: 'assigned' } });
    if (done.count === 0) throw new NotFoundException('Workout not found.');
    return { status: 'assigned' };
  }

  /** Plans the athlete follows, newest first, with how far along they are. */
  @Get('me/coach-plans')
  async myPlans(@CurrentUser() athlete: AuthUser) {
    await this.workouts.reopenDeleted({ athleteId: athlete.id });
    const visible = await this.workouts.visibleTo(athlete.id);
    const rows = await this.prisma.coachPlan.findMany({ where: { athleteId: athlete.id, workouts: { some: visible } }, orderBy: { startsOn: 'desc' }, take: 20, include: { workouts: { select: { status: true } }, organisation: { select: { name: true } } } });
    const cards = await cardsFor(this.prisma, rows.map((r) => r.coachId));
    return rows.map(({ workouts, ...p }) => ({ ...p, coach: cards.get(p.coachId) ?? null, counts: counts(workouts), endsOn: addDays(p.startsOn, p.weeks * 7 - 1) }));
  }

  @Get('me/coach-plans/:id')
  async myPlan(@CurrentUser() athlete: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.workouts.reopenDeleted({ athleteId: athlete.id });
    const visible = await this.workouts.visibleTo(athlete.id);
    const row = await this.prisma.coachPlan.findFirst({ where: { id, athleteId: athlete.id, workouts: { some: visible } }, include: { workouts: { orderBy: [{ week: 'asc' }, { day: 'asc' }] }, organisation: { select: { name: true } } } });
    if (!row) throw new NotFoundException('Plan not found.');
    const cards = await cardsFor(this.prisma, [row.coachId]);
    return { ...row, coach: cards.get(row.coachId) ?? null, counts: counts(row.workouts), endsOn: addDays(row.startsOn, row.weeks * 7 - 1) };
  }

  private checkLibrary(body: z.infer<typeof libraryItemSchema>): void {
    if (body.kind === 'workout') checkWorkout(body.data);
    else for (const i of (body.data as PlanInput).items) checkWorkout(i.workout);
  }

  /** "Ana" or, for an organisation, "Ana (Gracie Porto)". */
  private async senderName(coachId: string, organisationId: string | null): Promise<string> {
    const [profile, org] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId: coachId }, select: { displayName: true } }),
      organisationId ? this.prisma.organisation.findUnique({ where: { id: organisationId }, select: { name: true } }) : null,
    ]);
    const name = profile?.displayName ?? 'Your coach';
    return org ? `${name} (${org.name})` : name;
  }
}
