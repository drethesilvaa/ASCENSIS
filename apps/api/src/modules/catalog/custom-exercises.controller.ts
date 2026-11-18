import { customExerciseKey, EXERCISE_GROUPS, EXERCISE_MODES } from '@ascensis/engine';
import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';

const createSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    group: z.enum(EXERCISE_GROUPS),
    mode: z.enum(EXERCISE_MODES),
  })
  .strict();
const renameSchema = z.object({ name: z.string().trim().min(2).max(60) }).strict();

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
      create: { userId: user.id, key, name: body.name, movementGroup: body.group },
      update: {},
    });
    return view(row);
  }

  /** Renaming keeps the key, so past sets stay linked. */
  @Patch(':id')
  async rename(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(renameSchema)) body: z.infer<typeof renameSchema>) {
    const row = await this.prisma.customExercise.findFirst({ where: { id, userId: user.id } });
    if (!row) throw new NotFoundException('Exercise not found.');
    return view(await this.prisma.customExercise.update({ where: { id }, data: { name: body.name } }));
  }

  /** Removes it from the picker; logged sets keep their key and records. */
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const { count } = await this.prisma.customExercise.deleteMany({ where: { id, userId: user.id } });
    if (!count) throw new NotFoundException('Exercise not found.');
  }
}

function view(row: { id: string; key: string; name: string; movementGroup: string; createdAt: Date }) {
  const mode = row.key.split(':')[2] ?? 'load';
  return { id: row.id, key: row.key, name: row.name, group: row.movementGroup, mode, createdAt: row.createdAt };
}
