import { getEdition, scoreAssessment } from '@ascensis/engine';
import { BadRequestException, Body, Controller, Get, Logger, Post, ServiceUnavailableException } from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth.js';
import type { Env } from '../../config/env.js';
import { PrismaService } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { toAthleteProfile } from '../progression/mappers.js';
import { ProgressionService } from '../progression/progression.service.js';
import { recomputeRecords } from '../progression/xp-sync.js';

const bundleSchema = z.object({ formatVersion: z.literal(1), sourceEdition: z.enum(['fantasy', 'reality']), exportedAt: z.string(), expiresAt: z.string(), ownerEmailHash: z.string().length(64), profile: z.object({ units: z.string().optional(), utcOffsetMinutes: z.number().int().optional(), timezone: z.string().optional() }).optional(), disciplines: z.array(z.object({ disciplineKey: z.string(), isPrimary: z.boolean(), declaredYears: z.number().nullable() })), activities: z.array(z.object({ id: z.string(), typeKey: z.string(), startedAt: z.string(), durationSec: z.number(), utcOffsetMinutes: z.number(), metrics: z.unknown(), notes: z.string().nullable(), sets: z.array(z.object({ exerciseKey: z.string(), reps: z.number(), weightKg: z.number(), holdSec: z.number().nullable(), rpe: z.number().nullable(), restSec: z.number().nullable(), isWarmup: z.boolean() })) })), assessments: z.array(z.object({ id: z.string(), typeKey: z.string(), disciplineKey: z.string().nullable(), rawValue: z.number(), unit: z.string(), normalizedValue: z.number().nullable(), score: z.number(), source: z.enum(['verified_competition', 'standardized_test', 'wearable_import', 'workout_record', 'manual_activity', 'self_reported']), measuredAt: z.string(), localDate: z.string(), bodyweightKg: z.number().nullable(), note: z.string().nullable() })), milestones: z.array(z.object({ id: z.string(), disciplineKey: z.string(), kind: z.string(), key: z.string(), label: z.string(), data: z.unknown(), achievedAt: z.string() })) });
const importSchema = z.object({ bundle: z.string().min(20).max(12_000_000) });
type Bundle = z.infer<typeof bundleSchema>;

function sign(payload: string, secret: string): string { return createHmac('sha256', secret).update(payload).digest('base64url'); }
const emailHash = (email: string): string => createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
function encode(bundle: Bundle, secret: string): string {
  const payload = gzipSync(Buffer.from(JSON.stringify(bundle))).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}
function decode(raw: string, secret: string): Bundle {
  try {
    const [payload, signature] = raw.split('.', 2);
    if (!payload || !signature) throw new Error('missing signature');
    const expected = sign(payload, secret);
    if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error('invalid signature');
    return bundleSchema.parse(JSON.parse(gunzipSync(Buffer.from(payload, 'base64url')).toString('utf8')));
  }
  catch { throw new BadRequestException('This edition-transfer bundle is invalid or corrupted.'); }
}

@Controller('edition-transfer')
export class EditionsController {
  private readonly logger = new Logger(EditionsController.name);
  constructor(private readonly prisma: PrismaService, private readonly activities: ActivitiesService, private readonly progression: ProgressionService, private readonly config: ConfigService<Env, true>) {}

  /** Shared by both editions. No fallback: a missing secret fails visibly instead of producing bundles the other edition rejects. */
  private transferSecret(): string {
    const secret = this.config.get('EDITION_TRANSFER_SECRET', { infer: true });
    if (!secret) {
      this.logger.error('EDITION_TRANSFER_SECRET is not set; edition transfer is unavailable.');
      throw new ServiceUnavailableException('Moving data between editions is not available right now.');
    }
    return secret;
  }

  @Get('export')
  async export(@CurrentUser() user: AuthUser) {
    const [account, profile, disciplines, activities, assessments, milestones] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } }),
      this.prisma.profile.findUnique({ where: { userId: user.id }, select: { units: true, utcOffsetMinutes: true, timezone: true } }),
      this.prisma.userDiscipline.findMany({ where: { userId: user.id }, select: { disciplineKey: true, isPrimary: true, declaredYears: true } }),
      this.prisma.activity.findMany({ where: { userId: user.id, deletedAt: null }, include: { sets: true } }),
      this.prisma.assessment.findMany({ where: { userId: user.id, deletedAt: null, activityId: null, milestoneId: null } }),
      this.prisma.milestone.findMany({ where: { userId: user.id, deletedAt: null } }),
    ]);
    const exportedAt = new Date();
    const bundle: Bundle = { formatVersion: 1, sourceEdition: getEdition(), exportedAt: exportedAt.toISOString(), expiresAt: new Date(exportedAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(), ownerEmailHash: emailHash(account.email), profile: profile ?? undefined, disciplines, activities: activities.map((a) => ({ id: a.id, typeKey: a.typeKey, startedAt: a.startedAt.toISOString(), durationSec: a.durationSec, utcOffsetMinutes: a.utcOffsetMinutes, metrics: a.metrics, notes: a.notes, sets: a.sets.filter((s) => !s.fromWod).map((s) => ({ exerciseKey: s.exerciseKey, reps: s.reps, weightKg: s.weightKg, holdSec: s.holdSec, rpe: s.rpe, restSec: s.restSec, isWarmup: s.isWarmup })) })), assessments: assessments.map((a) => ({ id: a.id, typeKey: a.typeKey, disciplineKey: a.disciplineKey, rawValue: a.rawValue, unit: a.unit, normalizedValue: a.normalizedValue, score: a.score, source: a.source, measuredAt: a.measuredAt.toISOString(), localDate: a.localDate, bodyweightKg: a.bodyweightKg, note: a.note })), milestones: milestones.map((m) => ({ id: m.id, disciplineKey: m.disciplineKey, kind: m.kind, key: m.key, label: m.label, data: m.data, achievedAt: m.achievedAt.toISOString() })) };
    return { sourceEdition: bundle.sourceEdition, formatVersion: bundle.formatVersion, records: { activities: bundle.activities.length, assessments: bundle.assessments.length, milestones: bundle.milestones.length }, bundle: encode(bundle, this.transferSecret()) };
  }

  @Post('import')
  async import(@CurrentUser() user: AuthUser, @Body(new ZodPipe(importSchema)) body: z.infer<typeof importSchema>) {
    const bundle = decode(body.bundle, this.transferSecret());
    const account = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } });
    if (new Date(bundle.expiresAt) <= new Date()) throw new BadRequestException('This edition-transfer bundle has expired. Export it again.');
    if (bundle.ownerEmailHash !== emailHash(account.email)) throw new BadRequestException('This edition-transfer bundle belongs to another account.');
    const target = getEdition();
    if (bundle.sourceEdition === target) throw new BadRequestException('Choose the other edition when transferring data.');
    const transferPrefix = `edition-transfer:${bundle.sourceEdition}:`;
    const { value } = await this.progression.mutate(user.id, async (tx) => {
      const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id } });
      const athlete = toAthleteProfile(profile);
      let importedActivities = 0, importedAssessments = 0, importedMilestones = 0, duplicates = 0;
      const dates = new Set<string>(), recordKeys: string[] = [];
      for (const source of bundle.activities) {
        const result = await this.activities.ingest(tx, user.id, athlete, profile.utcOffsetMinutes, { typeKey: source.typeKey, startedAt: source.startedAt, durationSec: source.durationSec, utcOffsetMinutes: source.utcOffsetMinutes, metrics: { ...(source.metrics as Record<string, unknown>), sets: source.sets }, notes: source.notes, source: 'import', sourceApp: `edition:${bundle.sourceEdition}`, externalId: `edition-transfer:${bundle.sourceEdition}:${source.id}` });
        if (result.outcome === 'stored') { importedActivities++; dates.add(result.activity.localDate); recordKeys.push(...result.recordKeys); } else if (result.outcome === 'duplicate' || result.outcome === 'already_imported') duplicates++;
      }
      for (const source of bundle.assessments) {
        const externalId = `${transferPrefix}${source.id}`;
        const existingAssessment = await tx.assessment.findFirst({ where: { userId: user.id, externalId } });
        if (existingAssessment) { duplicates++; continue; }
        const scored = scoreAssessment(source.typeKey, source.rawValue, { profile: athlete, source: source.source, bodyweightKg: source.bodyweightKg });
        if (!scored.ok || scored.score === undefined) { duplicates++; continue; }
        await tx.assessment.create({ data: { userId: user.id, typeKey: source.typeKey, disciplineKey: source.disciplineKey, rawValue: source.rawValue, unit: source.unit, normalizedValue: scored.normalizedValue ?? null, score: scored.score, measuredAt: new Date(source.measuredAt), localDate: source.localDate, source: source.source, status: scored.status, bodyweightKg: source.bodyweightKg, note: `Transferred from ${bundle.sourceEdition}${source.note ? ` · ${source.note}` : ''}`, externalId, engineVersion: 'transfer' } });
        importedAssessments++;
      }
      for (const source of bundle.milestones) {
        const achievedAt = new Date(source.achievedAt);
        const existingMilestone = await tx.milestone.findFirst({ where: { userId: user.id, disciplineKey: source.disciplineKey, kind: source.kind, key: source.key, achievedAt } });
        if (existingMilestone) { duplicates++; continue; }
        await tx.milestone.create({ data: { userId: user.id, disciplineKey: source.disciplineKey, kind: source.kind, key: source.key, label: source.label, data: source.data as object, achievedAt, verification: 'self_reported' } });
        importedMilestones++;
      }
      const changed = await recomputeRecords({ tx, userId: user.id }, recordKeys);
      return { value: { sourceEdition: bundle.sourceEdition, targetEdition: target, importedActivities, importedAssessments, importedMilestones, duplicates }, trigger: { type: 'edition_transfer', ref: bundle.sourceEdition, dates: [...dates, ...changed] } };
    });
    return value;
  }
}
