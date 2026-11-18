import { getEdition } from '@ascensis/engine';
import { BadRequestException, Body, Controller, Get, Post } from '@nestjs/common';
import { gzipSync, gunzipSync } from 'node:zlib';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { toAthleteProfile } from '../progression/mappers.js';
import { ProgressionService } from '../progression/progression.service.js';
import { recomputeRecords } from '../progression/xp-sync.js';

const bundleSchema = z.object({ formatVersion: z.literal(1), sourceEdition: z.enum(['fantasy', 'reality']), exportedAt: z.string(), profile: z.object({ units: z.string().optional(), utcOffsetMinutes: z.number().int().optional(), timezone: z.string().optional() }).optional(), disciplines: z.array(z.object({ disciplineKey: z.string(), isPrimary: z.boolean(), declaredYears: z.number().nullable() })), activities: z.array(z.object({ id: z.string(), typeKey: z.string(), startedAt: z.string(), durationSec: z.number(), utcOffsetMinutes: z.number(), metrics: z.unknown(), notes: z.string().nullable(), sets: z.array(z.object({ exerciseKey: z.string(), reps: z.number(), weightKg: z.number(), holdSec: z.number().nullable(), rpe: z.number().nullable(), restSec: z.number().nullable(), isWarmup: z.boolean() })) })), assessments: z.array(z.object({ id: z.string(), typeKey: z.string(), disciplineKey: z.string().nullable(), rawValue: z.number(), unit: z.string(), normalizedValue: z.number().nullable(), score: z.number(), measuredAt: z.string(), localDate: z.string(), bodyweightKg: z.number().nullable(), note: z.string().nullable() })), milestones: z.array(z.object({ id: z.string(), disciplineKey: z.string(), kind: z.string(), key: z.string(), label: z.string(), data: z.unknown(), achievedAt: z.string() })) });
const importSchema = z.object({ bundle: z.string().min(20).max(12_000_000) });
type Bundle = z.infer<typeof bundleSchema>;

function encode(bundle: Bundle): string { return gzipSync(Buffer.from(JSON.stringify(bundle))).toString('base64url'); }
function decode(raw: string): Bundle {
  try { return bundleSchema.parse(JSON.parse(gunzipSync(Buffer.from(raw, 'base64url')).toString('utf8'))); }
  catch { throw new BadRequestException('This edition-transfer bundle is invalid or corrupted.'); }
}

@Controller('edition-transfer')
export class EditionsController {
  constructor(private readonly prisma: PrismaService, private readonly activities: ActivitiesService, private readonly progression: ProgressionService) {}

  @Get('export')
  async export(@CurrentUser() user: AuthUser) {
    const [profile, disciplines, activities, assessments, milestones] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId: user.id }, select: { units: true, utcOffsetMinutes: true, timezone: true } }),
      this.prisma.userDiscipline.findMany({ where: { userId: user.id }, select: { disciplineKey: true, isPrimary: true, declaredYears: true } }),
      this.prisma.activity.findMany({ where: { userId: user.id, deletedAt: null }, include: { sets: true } }),
      this.prisma.assessment.findMany({ where: { userId: user.id, deletedAt: null, activityId: null, milestoneId: null } }),
      this.prisma.milestone.findMany({ where: { userId: user.id, deletedAt: null } }),
    ]);
    const bundle: Bundle = { formatVersion: 1, sourceEdition: getEdition(), exportedAt: new Date().toISOString(), profile: profile ?? undefined, disciplines, activities: activities.map((a) => ({ id: a.id, typeKey: a.typeKey, startedAt: a.startedAt.toISOString(), durationSec: a.durationSec, utcOffsetMinutes: a.utcOffsetMinutes, metrics: a.metrics, notes: a.notes, sets: a.sets.map((s) => ({ exerciseKey: s.exerciseKey, reps: s.reps, weightKg: s.weightKg, holdSec: s.holdSec, rpe: s.rpe, restSec: s.restSec, isWarmup: s.isWarmup })) })), assessments: assessments.map((a) => ({ id: a.id, typeKey: a.typeKey, disciplineKey: a.disciplineKey, rawValue: a.rawValue, unit: a.unit, normalizedValue: a.normalizedValue, score: a.score, measuredAt: a.measuredAt.toISOString(), localDate: a.localDate, bodyweightKg: a.bodyweightKg, note: a.note })), milestones: milestones.map((m) => ({ id: m.id, disciplineKey: m.disciplineKey, kind: m.kind, key: m.key, label: m.label, data: m.data, achievedAt: m.achievedAt.toISOString() })) };
    return { sourceEdition: bundle.sourceEdition, formatVersion: bundle.formatVersion, records: { activities: bundle.activities.length, assessments: bundle.assessments.length, milestones: bundle.milestones.length }, bundle: encode(bundle) };
  }

  @Post('import')
  async import(@CurrentUser() user: AuthUser, @Body(new ZodPipe(importSchema)) body: z.infer<typeof importSchema>) {
    const bundle = decode(body.bundle);
    const target = getEdition();
    if (bundle.sourceEdition === target) throw new BadRequestException('Choose the other edition when transferring data.');
    const existing = await this.prisma.activity.count({ where: { userId: user.id, externalId: { startsWith: `edition-transfer:${bundle.sourceEdition}:` } } });
    if (existing > 0) throw new BadRequestException('This edition-transfer bundle has already been imported.');
    const { value } = await this.progression.mutate(user.id, async (tx) => {
      const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id } });
      const athlete = toAthleteProfile(profile);
      let importedActivities = 0, duplicates = 0;
      const dates = new Set<string>(), recordKeys: string[] = [];
      for (const source of bundle.activities) {
        const result = await this.activities.ingest(tx, user.id, athlete, profile.utcOffsetMinutes, { typeKey: source.typeKey, startedAt: source.startedAt, durationSec: source.durationSec, utcOffsetMinutes: source.utcOffsetMinutes, metrics: { ...(source.metrics as Record<string, unknown>), sets: source.sets }, notes: source.notes, source: 'wearable', sourceApp: `edition:${bundle.sourceEdition}`, externalId: `edition-transfer:${bundle.sourceEdition}:${source.id}` });
        if (result.outcome === 'stored') { importedActivities++; dates.add(result.activity.localDate); recordKeys.push(...result.recordKeys); } else if (result.outcome === 'duplicate' || result.outcome === 'already_imported') duplicates++;
      }
      for (const source of bundle.assessments) await tx.assessment.create({ data: { userId: user.id, typeKey: source.typeKey, disciplineKey: source.disciplineKey, rawValue: source.rawValue, unit: source.unit, normalizedValue: source.normalizedValue, score: source.score, measuredAt: new Date(source.measuredAt), localDate: source.localDate, source: 'wearable_import', status: 'accepted', bodyweightKg: source.bodyweightKg, note: `Transferred from ${bundle.sourceEdition}${source.note ? ` · ${source.note}` : ''}`, externalId: `edition-transfer:${bundle.sourceEdition}:${source.id}`, engineVersion: 'transfer' } });
      for (const source of bundle.milestones) await tx.milestone.create({ data: { userId: user.id, disciplineKey: source.disciplineKey, kind: source.kind, key: source.key, label: source.label, data: source.data as object, achievedAt: new Date(source.achievedAt), verification: 'self_reported' } });
      const changed = await recomputeRecords({ tx, userId: user.id }, recordKeys);
      return { value: { sourceEdition: bundle.sourceEdition, targetEdition: target, importedActivities, importedAssessments: bundle.assessments.length, importedMilestones: bundle.milestones.length, duplicates }, trigger: { type: 'edition_transfer', ref: bundle.sourceEdition, dates: [...dates, ...changed] } };
    });
    return value;
  }
}
