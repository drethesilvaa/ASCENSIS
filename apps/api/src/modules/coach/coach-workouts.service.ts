import { addDays, weekStart } from '@ascensis/engine';
import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { WorkoutKind } from './coach-workouts.schemas.js';

/** Which logged session types complete each kind of workout. */
const COMPLETES: Record<WorkoutKind, readonly string[]> = {
  strength: ['strength_training', 'bodyweight_training'],
  run: ['running'],
  ride: ['cycling'],
  swim: ['swimming'],
  hybrid: ['wod', 'crossfit', 'hiit'],
  bjj: ['bjj'],
};

export interface WeekCount { weekStart: string; assigned: number; done: number; skipped: number }

@Injectable()
export class CoachWorkoutsService {
  private readonly logger = new Logger(CoachWorkoutsService.name);
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  /** Athlete ids this coach has a verified relationship with (any sport). */
  async athletesOf(coachId: string): Promise<Set<string>> {
    const rows = await this.prisma.coachAttestation.findMany({ where: { coachId, status: 'verified' }, select: { athleteId: true } });
    return new Set(rows.map((r) => r.athleteId));
  }

  /** Of these athletes, the ones this coach coaches in CrossFit: their hybrid workouts are logged as CrossFit. */
  async crossfitAthletes(coachId: string, athleteIds: string[]): Promise<Set<string>> {
    const rows = await this.prisma.coachAttestation.findMany({ where: { coachId, athleteId: { in: athleteIds }, status: 'verified', disciplineKey: 'crossfit' }, select: { athleteId: true } });
    return new Set(rows.map((r) => r.athleteId));
  }

  /**
   * What an athlete may see: workouts from coaches they still have a verified
   * relationship with, and workouts sent to organisations they still belong to.
   */
  async visibleTo(athleteId: string): Promise<Prisma.CoachWorkoutWhereInput> {
    const [coaches, orgs] = await Promise.all([
      this.prisma.coachAttestation.findMany({ where: { athleteId, status: 'verified' }, select: { coachId: true } }),
      this.prisma.organisationMember.findMany({ where: { userId: athleteId }, select: { organisationId: true } }),
    ]);
    return { athleteId, OR: [{ organisationId: null, coachId: { in: coaches.map((c) => c.coachId) } }, { organisationId: { in: orgs.map((o) => o.organisationId) } }] };
  }

  /**
   * Who gets a workout or plan: chosen athletes the coach coaches (verified),
   * or every member of an organisation the coach organises. Anyone with a block
   * either way is left out, without saying who.
   */
  async recipients(coachId: string, athleteIds: string[], organisationId?: string | null): Promise<string[]> {
    let ids: string[];
    if (organisationId) {
      const me = await this.prisma.organisationMember.findUnique({ where: { organisationId_userId: { organisationId, userId: coachId } }, select: { role: true } });
      if (me?.role !== 'organiser') throw new ForbiddenException('Only organisers can send training to an organisation.');
      const members = await this.prisma.organisationMember.findMany({ where: { organisationId, userId: { not: coachId } }, select: { userId: true } });
      ids = members.map((m) => m.userId);
    } else {
      ids = [...new Set(athleteIds)];
      const mine = await this.athletesOf(coachId);
      if (ids.some((id) => id === coachId || !mine.has(id))) throw new ForbiddenException('You can only send workouts to athletes you coach, once the relationship is verified.');
    }
    if (ids.length === 0) return [];
    const blocks = await this.prisma.block.findMany({ where: { OR: [{ blockerId: coachId, blockedId: { in: ids } }, { blockedId: coachId, blockerId: { in: ids } }] }, select: { blockerId: true, blockedId: true } });
    const blocked = new Set(blocks.map((b) => (b.blockerId === coachId ? b.blockedId : b.blockerId)));
    return ids.filter((id) => !blocked.has(id));
  }

  /** A completing session the athlete later deleted: the workout is open again. */
  async reopenDeleted(where: { athleteId?: string; coachId?: string }): Promise<void> {
    await this.prisma.coachWorkout.updateMany({ where: { ...where, status: 'done', OR: [{ activityId: null }, { activity: { deletedAt: { not: null } } }] }, data: { status: 'assigned', activityId: null, completedAt: null } });
  }

  /**
   * The athlete logged a session from a coach workout: mark it done, link the
   * session (the coach may read that one) and tell the coach. Never throws:
   * the session is already saved.
   */
  async complete(athleteId: string, coachWorkoutId: string, activity: { id: string; typeKey: string; localDate: string }): Promise<boolean> {
    try {
      const row = await this.prisma.coachWorkout.findFirst({ where: { id: coachWorkoutId, athleteId, status: { in: ['assigned', 'skipped'] } } });
      if (!row || !COMPLETES[row.kind as WorkoutKind]?.includes(activity.typeKey)) return false;
      const done = await this.prisma.coachWorkout.updateMany({ where: { id: row.id, status: { in: ['assigned', 'skipped'] } }, data: { status: 'done', activityId: activity.id, completedAt: new Date() } });
      if (done.count === 0) return false;
      const athlete = await this.prisma.profile.findUnique({ where: { userId: athleteId }, select: { displayName: true } });
      const push = await this.notifications.create([{
        userId: row.coachId,
        category: 'social',
        title: 'Workout done',
        body: `${athlete?.displayName ?? 'Your athlete'} did ${row.name}.`,
        data: { screen: 'coach-workout-result', id: row.id },
        actorId: athleteId,
        // A team finishing the same day reaches the lock screen once.
        group: `coach-workouts-done:${activity.localDate}`,
      }]);
      void this.notifications.push(push);
      return true;
    } catch (error) {
      this.logger.warn(`Could not complete coach workout ${coachWorkoutId}: ${(error as Error).message}`);
      return false;
    }
  }

  /**
   * Week by week for the coach's dashboard: how many workouts were due, done and
   * skipped, per athlete, for the last `weeks` weeks up to `today`. A workout
   * without a day counts in the week it was sent.
   */
  async weekly(coachId: string, today: string, weeks: number): Promise<Map<string, WeekCount[]>> {
    const thisWeek = weekStart(today);
    const from = addDays(thisWeek, -7 * (weeks - 1));
    const rows = await this.prisma.coachWorkout.findMany({
      where: { coachId, OR: [{ dueOn: { gte: from, lte: addDays(thisWeek, 6) } }, { dueOn: null, createdAt: { gte: new Date(`${from}T00:00:00Z`) } }] },
      select: { athleteId: true, dueOn: true, createdAt: true, status: true },
    });
    const starts = Array.from({ length: weeks }, (_, i) => addDays(from, i * 7));
    const out = new Map<string, WeekCount[]>();
    for (const r of rows) {
      const ws = weekStart(r.dueOn ?? r.createdAt.toISOString().slice(0, 10));
      const list = out.get(r.athleteId) ?? starts.map((s) => ({ weekStart: s, assigned: 0, done: 0, skipped: 0 }));
      const bucket = list.find((b) => b.weekStart === ws);
      if (bucket) {
        bucket.assigned++;
        if (r.status === 'done') bucket.done++;
        if (r.status === 'skipped') bucket.skipped++;
      }
      out.set(r.athleteId, list);
    }
    return out;
  }
}
