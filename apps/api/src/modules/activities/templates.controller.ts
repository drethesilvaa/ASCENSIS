import { ACTIVITY_LIMITS, getActivityType, getExercise } from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { Clock } from '../../common/dates.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { Prisma } from '../../generated/prisma/client.js';

const templateSet = z.object({
  reps: z.number().int().min(0).max(ACTIVITY_LIMITS.maxSetReps),
  weightKg: z.number().min(0).max(ACTIVITY_LIMITS.maxSetWeightKg).optional(),
  holdSec: z.number().int().min(0).max(ACTIVITY_LIMITS.maxHoldSec).optional(),
  distanceM: z.number().int().min(0).max(100_000).optional(),
  calories: z.number().int().min(0).max(5000).optional(),
});
const payloadSchema = z.object({
  exercises: z.array(z.object({ exerciseKey: z.string().min(1).max(80), sets: z.array(templateSet).min(1).max(20) })).min(1).max(20),
});
const templateSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    typeKey: z.string().min(1).max(40),
    payload: payloadSchema,
    restSec: z.number().int().min(15).max(600).nullish(),
  })
  .strict();
const updateSchema = templateSchema.partial().extend({ used: z.literal(true).optional() }).strict();
const lastSetsQuery = z.object({ keys: z.string().min(1).max(1000).transform((s) => [...new Set(s.split(',').map((k) => k.trim()).filter(Boolean))].slice(0, 20)) });

type TemplateInput = z.infer<typeof templateSchema>;

function check(body: Partial<TemplateInput>) {
  if (body.typeKey && !getActivityType(body.typeKey)?.fields.includes('sets')) throw new BadRequestException('Templates are for sessions with sets.');
  for (const e of body.payload?.exercises ?? []) if (!getExercise(e.exerciseKey)) throw new BadRequestException(`Unknown exercise "${e.exerciseKey}".`);
}

/**
 * Workout templates and last-session numbers (A12, report F10 / H01): start a
 * routine in one tap, with each exercise pre-filled from the last time.
 */
@Controller('activities')
export class TemplatesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  @Get('templates')
  async list(@CurrentUser() user: AuthUser) {
    const items = await this.prisma.workoutTemplate.findMany({ where: { userId: user.id }, orderBy: [{ lastUsedAt: { sort: 'desc', nulls: 'last' } }, { name: 'asc' }] });
    return { items };
  }

  @Post('templates')
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(templateSchema)) body: TemplateInput) {
    check(body);
    try {
      return await this.prisma.workoutTemplate.create({ data: { userId: user.id, name: body.name, typeKey: body.typeKey, payload: body.payload, restSec: body.restSec ?? null } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('You already have a template with that name.');
      throw e;
    }
  }

  @Patch('templates/:id')
  async update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>) {
    check(body);
    const row = await this.prisma.workoutTemplate.findFirst({ where: { id, userId: user.id } });
    if (!row) throw new NotFoundException('Template not found.');
    const { used, ...data } = body;
    try {
      return await this.prisma.workoutTemplate.update({ where: { id }, data: { ...data, ...(used ? { lastUsedAt: this.clock.now() } : {}) } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('You already have a template with that name.');
      throw e;
    }
  }

  @Delete('templates/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const { count } = await this.prisma.workoutTemplate.deleteMany({ where: { id, userId: user.id } });
    if (!count) throw new NotFoundException('Template not found.');
  }

  /** The working sets from the most recent session of each exercise. */
  @Get('exercises/last')
  async lastSets(@CurrentUser() user: AuthUser, @Query(new ZodPipe(lastSetsQuery)) query: z.infer<typeof lastSetsQuery>) {
    const out: Record<string, { activityId: string; startedAt: Date; sets: { reps: number; weightKg: number; holdSec: number | null; distanceM?: number; calories?: number }[] }> = {};
    for (const key of query.keys) {
      const latest = await this.prisma.activitySet.findFirst({
        where: { exerciseKey: key, isWarmup: false, fromWod: false, activity: { userId: user.id, deletedAt: null, status: { in: ['accepted', 'flagged'] } } },
        orderBy: [{ activity: { startedAt: 'desc' } }],
        select: { activityId: true, activity: { select: { startedAt: true } } },
      });
      if (!latest) continue;
      const sets = await this.prisma.activitySet.findMany({ where: { activityId: latest.activityId, exerciseKey: key, isWarmup: false, fromWod: false }, orderBy: { position: 'asc' }, select: { reps: true, weightKg: true, holdSec: true, distanceM: true, calories: true } });
      out[key] = { activityId: latest.activityId, startedAt: latest.activity.startedAt, sets: sets.map(({ distanceM, calories, ...set }) => ({ ...set, ...(distanceM ? { distanceM } : {}), ...(calories ? { calories } : {}) })) };
    }
    return { exercises: out };
  }
}
