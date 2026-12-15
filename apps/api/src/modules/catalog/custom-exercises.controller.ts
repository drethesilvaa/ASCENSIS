import { customExerciseKey, EXERCISE_GROUPS, EXERCISE_MODES, MAX_CUSTOM_MUSCLES, MAX_CUSTOM_SECONDARY_MUSCLES, MUSCLES } from '@ascensis/engine';
import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';

/** The muscles it mainly works, for the body map. Duplicates are dropped. */
const muscles = z.array(z.enum(MUSCLES)).max(MAX_CUSTOM_MUSCLES).transform((list) => [...new Set(list)]);
/** The muscles that help (half a set each). */
const secondaryMuscles = z.array(z.enum(MUSCLES)).max(MAX_CUSTOM_SECONDARY_MUSCLES).transform((list) => [...new Set(list)]);
/** A muscle can't be both main and helping: the main one wins. */
const withoutOverlap = <T extends { muscles?: string[]; secondaryMuscles?: string[] }>(b: T): T =>
  b.muscles && b.secondaryMuscles ? { ...b, secondaryMuscles: b.secondaryMuscles.filter((k) => !b.muscles!.includes(k)) } : b;
const createSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    group: z.enum(EXERCISE_GROUPS),
    mode: z.enum(EXERCISE_MODES),
    muscles: muscles.optional(),
    secondaryMuscles: secondaryMuscles.optional(),
  })
  .strict()
  .transform(withoutOverlap);
const updateSchema = z
  .object({ name: z.string().trim().min(2).max(60).optional(), muscles: muscles.optional(), secondaryMuscles: secondaryMuscles.optional() })
  .strict()
  .refine((b) => b.name !== undefined || b.muscles !== undefined || b.secondaryMuscles !== undefined, { message: 'Nothing to change.' })
  .transform(withoutOverlap);

/**
 * Custom exercises (A11, report F09). The key encodes the movement group and
 * mode (`custom:<group>:<mode>:<slug>`) so logged sets validate and produce
 * records anywhere the engine runs. Creating the same exercise twice returns
 * the existing one, so offline clients can retry safely.
 */
@Controller('catalog/exercises/custom')
export class CustomExercisesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const items = await this.prisma.customExercise.findMany({ where: { userId: user.id }, orderBy: { name: 'asc' } });
    return { items: items.map(view) };
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    const key = customExerciseKey(body.group, body.mode, body.name);
    const byName = await this.prisma.customExercise.findUnique({ where: { userId_name: { userId: user.id, name: body.name } } });
    if (byName) return view(byName);
    const row = await this.prisma.customExercise.upsert({
      where: { userId_key: { userId: user.id, key } },
      create: { userId: user.id, key, name: body.name, movementGroup: body.group, muscles: body.muscles ?? [], secondaryMuscles: body.secondaryMuscles ?? [] },
      update: {},
    });
    return view(row);
  }

  /** Rename it or change its muscles (main and helping). The key stays, so past sets stay linked (and move on the body map). */
  @Patch(':id')
  async update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>) {
    const row = await this.prisma.customExercise.findFirst({ where: { id, userId: user.id } });
    if (!row) throw new NotFoundException('Exercise not found.');
    // A one-sided change is checked against what is stored, so the two lists never overlap.
    const main = body.muscles ?? row.muscles;
    const helping = (body.secondaryMuscles ?? row.secondaryMuscles).filter((k) => !main.includes(k));
    const touched = body.muscles !== undefined || body.secondaryMuscles !== undefined;
    return view(
      await this.prisma.customExercise.update({
        where: { id },
        data: { ...(body.name !== undefined ? { name: body.name } : {}), ...(touched ? { muscles: main, secondaryMuscles: helping } : {}) },
      }),
    );
  }

  /** Removes it from the picker; logged sets keep their key and records. */
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const { count } = await this.prisma.customExercise.deleteMany({ where: { id, userId: user.id } });
    if (!count) throw new NotFoundException('Exercise not found.');
  }
}

function view(row: { id: string; key: string; name: string; movementGroup: string; muscles: string[]; secondaryMuscles: string[]; createdAt: Date }) {
  const mode = row.key.split(':')[2] ?? 'load';
  return { id: row.id, key: row.key, name: row.name, group: row.movementGroup, mode, muscles: row.muscles, secondaryMuscles: row.secondaryMuscles, createdAt: row.createdAt };
}
