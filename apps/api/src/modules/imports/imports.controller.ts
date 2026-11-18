import { getActivityType, getExercise, localDateFor, type ActivityMetrics } from '@ascensis/engine';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { toAthleteProfile } from '../progression/mappers.js';
import { ProgressionService } from '../progression/progression.service.js';
import { recomputeRecords } from '../progression/xp-sync.js';

const importSchema = z.object({ source: z.enum(['fitnotes', 'hevy', 'strong']), csv: z.string().min(2).max(4_000_000) });
type CsvRow = Record<string, string>;

function csvRows(input: string): CsvRow[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (char === '"') { if (quoted && input[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (char === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) { if (char === '\r' && input[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((v) => v.trim())) rows.push(row); row = []; }
    else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const headers = (rows.shift() ?? []).map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  return rows.map((values) => Object.fromEntries(headers.map((h, i) => [h, values[i]?.trim() ?? ''])));
}

const first = (row: CsvRow, ...keys: string[]) => keys.map((key) => row[key]).find((value) => value);
const number = (value: string | undefined): number | null => { if (!value) return null; const parsed = Number(value.replace(',', '.').replace(/[^0-9.-]/g, '')); return Number.isFinite(parsed) ? parsed : null; };
const dateOf = (value: string | undefined): Date | null => { if (!value) return null; const parsed = new Date(value); if (Number.isFinite(parsed.getTime())) return parsed; const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value); return match ? new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 12)) : null; };
const slug = (value: string) => value.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const exerciseKey = (name: string): string | null => {
  const normalized = slug(name);
  const aliases: Record<string, string> = { squat: 'back_squat', barbell_back_squat: 'back_squat', bench: 'bench_press', barbell_bench_press: 'bench_press', deadlift: 'deadlift', ohp: 'overhead_press', overhead_press: 'overhead_press', pullups: 'pull_up', pullup: 'pull_up', pushups: 'push_up', pushup: 'push_up' };
  const key = aliases[normalized] ?? normalized;
  return getExercise(key) ? key : null;
};
const groupDuration = (typeKey: string): number => typeKey === 'strength_training' ? 3600 : 1800;

@Controller('imports')
export class ImportsController {
  constructor(private readonly prisma: PrismaService, private readonly activities: ActivitiesService, private readonly progression: ProgressionService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) { return this.prisma.importJob.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 20 }); }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.prisma.importJob.findFirstOrThrow({ where: { id, userId: user.id } }); }

  @Post('csv')
  async importCsv(@CurrentUser() user: AuthUser, @Body(new ZodPipe(importSchema)) body: z.infer<typeof importSchema>) {
    const job = await this.prisma.importJob.create({ data: { userId: user.id, source: body.source } });
    const parsed = csvRows(body.csv);
    const errors: { line: number; message: string }[] = [];
    try {
      const { value } = await this.progression.mutate(user.id, async (tx) => {
        await tx.importJob.update({ where: { id: job.id }, data: { status: 'processing', received: parsed.length } });
        const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id } });
        const athlete = toAthleteProfile(profile);
        const groups = new Map<string, { startedAt: Date; typeKey: string; metrics: ActivityMetrics; durationSec: number; sourceId: string }>();
        for (const [index, row] of parsed.entries()) {
          const startedAt = dateOf(first(row, 'date', 'datetime', 'start_time', 'start_date', 'workout_date'));
          if (!startedAt) { errors.push({ line: index + 2, message: 'Missing or invalid date.' }); continue; }
          const exercise = first(row, 'exercise', 'exercise_name', 'exercise_title', 'movement');
          const typeRaw = slug(first(row, 'activity', 'activity_type', 'workout_type', 'sport') ?? 'strength_training');
          const typeKey = exercise ? 'strength_training' : ({ run: 'running', running: 'running', walk: 'walking', walking: 'walking', cycle: 'cycling', cycling: 'cycling', bike: 'cycling', swim: 'swimming', swimming: 'swimming' }[typeRaw] ?? typeRaw);
          if (!getActivityType(typeKey)) { errors.push({ line: index + 2, message: `Unsupported activity type: ${typeKey}.` }); continue; }
          const day = localDateFor(startedAt, profile.utcOffsetMinutes);
          const key = `${day}|${typeKey}`;
          const existing = groups.get(key) ?? { startedAt, typeKey, metrics: {}, durationSec: groupDuration(typeKey), sourceId: `${body.source}:${index + 2}` };
          existing.startedAt = existing.startedAt < startedAt ? existing.startedAt : startedAt;
          const duration = number(first(row, 'duration', 'duration_min', 'minutes'));
          if (duration !== null) existing.durationSec = Math.max(existing.durationSec, Math.round(duration * (duration > 1000 ? 1 : 60)));
          const distance = number(first(row, 'distance', 'distance_km', 'distance_mi')); if (distance !== null) existing.metrics = { ...existing.metrics, distanceKm: row.distance_mi ? distance * 1.609344 : distance };
          const sets = (existing.metrics.sets as ActivityMetrics['sets'] | undefined) ?? [];
          if (exercise) {
            const keyName = exerciseKey(exercise);
            const reps = number(first(row, 'reps', 'repetitions'));
            const weight = number(first(row, 'weight', 'weight_kg', 'load'));
            if (!keyName || reps === null) { errors.push({ line: index + 2, message: `Unsupported exercise or missing reps: ${exercise}.` }); continue; }
            sets.push({ exerciseKey: keyName, reps: Math.round(reps), weightKg: weight ?? 0 });
            existing.metrics = { ...existing.metrics, sets };
          }
          groups.set(key, existing);
        }
        let imported = 0, duplicates = 0, rejected = errors.length, received = parsed.length;
        const dates = new Set<string>(), recordKeys: string[] = [];
        for (const group of groups.values()) {
          const result = await this.activities.ingest(tx, user.id, athlete, profile.utcOffsetMinutes, { typeKey: group.typeKey, startedAt: group.startedAt.toISOString(), durationSec: group.durationSec, metrics: group.metrics, source: 'wearable', sourceApp: body.source, externalId: group.sourceId });
          if (result.outcome === 'stored') { imported++; dates.add(result.activity.localDate); recordKeys.push(...result.recordKeys); }
          else if (result.outcome === 'duplicate' || result.outcome === 'already_imported') duplicates++;
          else { rejected++; }
        }
        const changed = await recomputeRecords({ tx, userId: user.id }, recordKeys);
        await tx.importJob.update({ where: { id: job.id }, data: { status: 'completed', received, imported, rejected, completedAt: new Date() } });
        return { value: { jobId: job.id, status: 'completed', received, imported, duplicates, rejected, errors: errors.slice(0, 20) }, trigger: { type: 'csv_import', ref: job.id, dates: [...dates, ...changed] } };
      });
      return value;
    } catch (error) {
      await this.prisma.importJob.update({ where: { id: job.id }, data: { status: 'failed', error: error instanceof Error ? error.message.slice(0, 500) : 'Import failed.', completedAt: new Date() } });
      throw error;
    }
  }
}
