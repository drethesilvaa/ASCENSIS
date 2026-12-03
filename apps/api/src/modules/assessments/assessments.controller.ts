import {
  currentGrade,
  DISCIPLINES,
  gradeLabel,
  gradeOutlook,
  gradeTimeline,
  isLadderAssessment,
  ladderStep,
  matHoursSince,
  youthTransitionDue,
  ASSESSMENT_TYPES,
  assessmentDailyCap,
  assessmentXpDue,
  baselineExemptionOpen,
  ENGINE_VERSION,
  getActivityType,
  getAssessmentType,
  getDiscipline,
  localDateFor,
  scoreAssessment,
  XP_RULES,
  XP_RULES_VERSION,
} from '@ascensis/engine';
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UnprocessableEntityException } from '@nestjs/common';
import { z } from 'zod';
import { type AuthUser, CurrentUser, Roles } from '../../common/auth.js';
import { PrismaService, type Tx } from '../../common/prisma.service.js';
import { ZodPipe } from '../../common/zod.pipe.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { toAthleteProfile, toEngineActivity } from '../progression/mappers.js';
import { recordGrade, toGradeRecord, updateGrade } from './belts.js';
import { ageGradedFor } from '../progression/age-grade.js';
import { weightAt } from '../progression/bodyweight.js';
import { ProgressionService } from '../progression/progression.service.js';
import { resolveActivity, resolveAssessment } from './review-decision.js';
import { NotificationsService, type NewNotification } from '../notifications/notifications.service.js';
import { type StaffKind, StaffService } from '../staff/staff.service.js';

const instant = z.iso.datetime({ offset: true });

const createSchema = z.object({
  typeKey: z.string().max(60),
  rawValue: z.number(),
  /** `standardized_test`: the in-app protocol was followed. `self_reported`: an estimate or a remembered result. */
  source: z.enum(['standardized_test', 'self_reported']).default('standardized_test'),
  measuredAt: instant.optional(),
  bodyweightKg: z.number().min(30).max(300).optional(),
  note: z.string().trim().max(500).optional(),
  /** Structured protocol details; the server never trusts a client-supplied verification flag. */
  protocolDetails: z.record(z.string(), z.unknown()).optional(),
  /** Recorded from the 10-minute baseline flow: the first baseline day may pay up to `baselineMaxPerDay`. */
  inBaseline: z.boolean().optional(),
});

const competitionResult = z.object({
  type: z.enum(['place', 'time', 'medal', 'finished', 'other']),
  value: z.string().trim().max(60).optional(),
  category: z.string().trim().max(80).optional(),
});

const milestoneSchema = z.object({
  disciplineKey: z.string().max(40),
  kind: z.enum(['belt', 'competition', 'certification', 'event']),
  /** For belts: the ladder step key (e.g. "blue"). Otherwise a short slug. */
  key: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1).max(120).optional(),
  achievedAt: instant,
  stripes: z.number().int().min(0).max(10).optional(),
  federation: z.string().trim().max(120).optional(),
  details: z.string().trim().max(500).optional(),
  /** Competitions: the event name and the structured result. */
  event: z.string().trim().max(120).optional(),
  result: competitionResult.optional(),
});

const milestoneUpdateSchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  achievedAt: instant.optional(),
  federation: z.string().trim().max(120).nullable().optional(),
  details: z.string().trim().max(500).nullable().optional(),
  event: z.string().trim().max(120).optional(),
  result: competitionResult.nullable().optional(),
});

const listQuery = z.object({ typeKey: z.string().max(60).optional(), limit: z.coerce.number().int().min(1).max(200).default(50) });
const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

@Controller()
export class AssessmentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly progression: ProgressionService,
    private readonly staff: StaffService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Record a test result. The score is computed here; a client-supplied score is not accepted. */
  @Post('assessments')
  async create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    const def = getAssessmentType(body.typeKey);
    if (!def) throw new NotFoundException('Unknown assessment.');
    if (isLadderAssessment(def.key)) throw new BadRequestException('Record belts and grades as milestones.');
    if (def.administration === 'coach_gym' && body.source === 'standardized_test') {
      throw new BadRequestException('This protocol must be recorded by a coach or gym and verified before it counts as standardized evidence.');
    }
    // A protocol that is not a standardized field test can only ever be self-reported.
    const source = def.standardized ? body.source : 'self_reported';

    const { value, outcome } = await this.progression.mutate(user.id, async (tx) => {
      const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id } });
      const now = new Date();
      const measuredAt = body.measuredAt ? new Date(body.measuredAt) : now;
      if (measuredAt.getTime() > now.getTime() + 10 * 60_000) throw new UnprocessableEntityException({ message: 'A result cannot be dated in the future.', issues: [{ code: 'in_future', severity: 'error', field: 'measuredAt', message: 'A result cannot be dated in the future.' }] });

      // Scored against the bodyweight in force on the day of the result (A8), unless one is given.
      const bodyweightKg = body.bodyweightKg ?? (await weightAt(tx, user.id, measuredAt, profile.bodyweightKg));
      const scored = scoreAssessment(def.key, body.rawValue, { profile: toAthleteProfile(profile), source, bodyweightKg });
      if (!scored.ok || scored.score === undefined) {
        throw new UnprocessableEntityException({ message: scored.issues[0]?.message ?? 'This result could not be recorded.', issues: scored.issues, code: 'assessment_rejected' });
      }
      const localDate = localDateFor(measuredAt, profile.utcOffsetMinutes);
      const assessment = await tx.assessment.create({
        data: {
          userId: user.id,
          typeKey: def.key,
          disciplineKey: def.disciplineKey,
          rawValue: body.rawValue,
          unit: def.unit,
          normalizedValue: scored.normalizedValue,
          score: scored.score,
          measuredAt,
          localDate,
          source,
          status: scored.status,
          bodyweightKg,
          note: body.note,
          protocolDetails: body.protocolDetails ? json(body.protocolDetails) : undefined,
          coachVerified: false,
          issues: scored.issues.length ? json(scored.issues) : undefined,
          engineVersion: ENGINE_VERSION,
        },
      });
      const xp = await this.awardXp(tx, user.id, assessment.id, def.key, def.name, localDateFor(now, profile.utcOffsetMinutes), now, scored.status === 'flagged', body.inBaseline ?? false);
      return { value: { assessment, scored, xp, profile }, trigger: { type: 'assessment_recorded', ref: assessment.id } };
    });
    return {
      assessment: { ...value.assessment, typeName: def.name },
      score: value.scored.score,
      /** Beside the score, never instead of it (A9). */
      ageGraded: ageGradedFor(value.profile, value.assessment),
      capped: value.scored.capped ?? false,
      issues: value.scored.issues,
      xpAwarded: value.xp,
      progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank },
    };
  }

  /**
   * XP for taking a test: once per type per cooldown, capped per day, never for
   * a flagged result. On the athlete's first baseline day, baseline results use
   * the higher baseline cap and are marked `baseline: true`, which closes the
   * exemption from the next day on.
   */
  private async awardXp(tx: Tx, userId: string, assessmentId: string, typeKey: string, typeName: string, today: string, now: Date, flagged: boolean, inBaseline: boolean): Promise<number> {
    if (flagged) return 0;
    const lastPaid = await tx.xpEntry.findFirst({ where: { userId, sourceType: 'assessment', detail: { path: ['typeKey'], equals: typeKey } }, orderBy: { createdAt: 'desc' } });
    if (!assessmentXpDue(lastPaid?.createdAt.toISOString(), now.toISOString())) return 0;
    const exemption = inBaseline && baselineExemptionOpen(await this.firstBaselineDay(tx, userId), today);
    const paidToday = await tx.xpEntry.count({ where: { userId, sourceType: 'assessment', localDate: today } });
    if (paidToday >= assessmentDailyCap(inBaseline, exemption)) return 0;
    await tx.xpEntry.create({
      data: { userId, amount: XP_RULES.assessment.xp, sourceType: 'assessment', sourceId: assessmentId, localDate: today, reason: `Assessment: ${typeName}`, detail: exemption ? { typeKey, baseline: true } : { typeKey }, rulesVersion: XP_RULES_VERSION },
    });
    return XP_RULES.assessment.xp;
  }

  /** The local date of the first XP payment made under the baseline exemption, if any. */
  private async firstBaselineDay(tx: Tx | PrismaService, userId: string): Promise<string | null> {
    const first = await tx.xpEntry.findFirst({ where: { userId, sourceType: 'assessment', detail: { path: ['baseline'], equals: true } }, orderBy: { createdAt: 'asc' }, select: { localDate: true } });
    return first?.localDate ?? null;
  }

  @Get('assessments')
  async list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>) {
    const rows = await this.prisma.assessment.findMany({
      where: { userId: user.id, deletedAt: null, ...(query.typeKey ? { typeKey: query.typeKey } : {}) },
      orderBy: { measuredAt: 'desc' },
      take: query.limit,
    });
    return { items: rows.map((a) => ({ ...a, typeName: getAssessmentType(a.typeKey)?.name ?? a.typeKey, derived: !!a.activityId })) };
  }

  /**
   * The assessment catalogue with the athlete's latest result for each type.
   * Also what the app needs to say what the next result is worth before it is
   * taken: when XP was last paid per type, how many payments today, and which
   * types already count toward the rank's standardized-test requirement.
   */
  @Get('assessments/catalog')
  async catalog(@CurrentUser() user: AuthUser) {
    const [latest, standardized, paid, profile] = await Promise.all([
      this.prisma.assessment.findMany({ where: { userId: user.id, deletedAt: null }, orderBy: { measuredAt: 'desc' }, distinct: ['typeKey'] }),
      this.prisma.assessment.findMany({
        where: { userId: user.id, deletedAt: null, source: { in: ['standardized_test', 'verified_competition'] }, status: { not: 'rejected' } },
        distinct: ['typeKey'],
        select: { typeKey: true },
      }),
      this.prisma.xpEntry.findMany({ where: { userId: user.id, sourceType: 'assessment' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true, localDate: true, detail: true } }),
      this.prisma.profile.findUnique({ where: { userId: user.id }, select: { utcOffsetMinutes: true } }),
    ]);
    const byType = new Map(latest.map((a) => [a.typeKey, a]));
    const onRecord = new Set(standardized.map((a) => a.typeKey));
    const lastPaid = new Map<string, Date>();
    for (const p of paid) {
      const typeKey = (p.detail as { typeKey?: unknown } | null)?.typeKey;
      if (typeof typeKey === 'string' && !lastPaid.has(typeKey)) lastPaid.set(typeKey, p.createdAt);
    }
    const today = localDateFor(new Date(), profile?.utcOffsetMinutes ?? 0);
    const firstBaseline = paid.filter((p) => (p.detail as { baseline?: unknown } | null)?.baseline === true).at(-1)?.localDate ?? null;
    return {
      types: ASSESSMENT_TYPES.filter((t) => !isLadderAssessment(t.key)).map((t) => ({
        ...t,
        latest: byType.get(t.key) ?? null,
        lastXpAt: lastPaid.get(t.key)?.toISOString() ?? null,
        standardizedOnRecord: onRecord.has(t.key),
      })),
      xpPaidToday: paid.filter((p) => p.localDate === today).length,
      /** Whether results sent with `inBaseline` today may use the baseline cap. */
      baselineXpOpen: baselineExemptionOpen(firstBaseline, today),
    };
  }

  /** Remove a recorded result. Results derived from an activity are removed by deleting that activity. */
  @Delete('assessments/:id')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { outcome } = await this.progression.mutate(user.id, async (tx) => {
      const existing = await tx.assessment.findFirst({ where: { id, userId: user.id, deletedAt: null } });
      if (!existing) throw new NotFoundException('Result not found.');
      if (existing.activityId) throw new ConflictException('This result comes from an activity. Delete the activity to remove it.');
      if (existing.milestoneId) throw new ConflictException('This result comes from a milestone. Delete the milestone to remove it.');
      await tx.assessment.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.xpEntry.deleteMany({ where: { userId: user.id, sourceType: 'assessment', sourceId: id } });
      return { value: null, trigger: { type: 'assessment_deleted', ref: id }, events: [{ type: 'assessment_removed', payload: { assessmentId: id, typeKey: existing.typeKey } }] };
    });
    return { progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
  }

  // ───────────────────────── milestones ─────────────────────────

  /**
   * Record a belt, a competition result or a certification.
   * A belt informs the discipline's Technical Mastery only (as self-reported
   * evidence until verified) and is never converted into a physical attribute.
   */
  @Post('milestones')
  async createMilestone(@CurrentUser() user: AuthUser, @Body(new ZodPipe(milestoneSchema)) body: z.infer<typeof milestoneSchema>) {
    const discipline = getDiscipline(body.disciplineKey);
    if (!discipline) throw new NotFoundException('Unknown discipline.');
    const achievedAt = new Date(body.achievedAt);
    if (achievedAt.getTime() > Date.now() + 10 * 60_000) throw new BadRequestException('A milestone cannot be dated in the future.');

    // Belts, stripes and degrees: checked against the federation rules and the athlete's history.
    if (body.kind === 'belt') {
      if (!discipline.milestoneLadder) throw new BadRequestException(`${discipline.name} has no belts.`);
      const { value, outcome } = await this.progression.mutate(user.id, async (tx) => {
        const recorded = await recordGrade(tx, { userId: user.id, discipline, stepKey: body.key, stripes: body.stripes ?? 0, achievedAt, federation: body.federation, details: body.details });
        return { value: recorded, trigger: { type: 'milestone_recorded', ref: recorded.milestone.id }, events: recorded.events };
      });
      return { milestone: value.milestone, issues: value.issues, progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
    }

    const label = body.label ?? body.key;
    const { value, outcome } = await this.progression.mutate(user.id, async (tx) => {
      const profile = await tx.profile.findUniqueOrThrow({ where: { userId: user.id } });
      const milestone = await tx.milestone.create({
        data: { userId: user.id, disciplineKey: discipline.key, kind: body.kind, key: body.key, label, achievedAt, data: json({ federation: body.federation, details: body.details, ...(body.kind === 'competition' ? { event: body.event, result: body.result } : {}) }) },
      });
      await tx.userDiscipline.upsert({
        where: { userId_disciplineKey: { userId: user.id, disciplineKey: discipline.key } },
        create: { userId: user.id, disciplineKey: discipline.key, origin: 'declared' },
        update: {},
      });
      // A milestone is paid once, on the day it is recorded.
      const today = localDateFor(new Date(), profile.utcOffsetMinutes);
      const already = await tx.xpEntry.count({ where: { userId: user.id, sourceType: 'milestone', localDate: today } });
      if (already === 0) {
        await tx.xpEntry.create({ data: { userId: user.id, amount: XP_RULES.milestone.xp, sourceType: 'milestone', sourceId: milestone.id, localDate: today, reason: `Milestone: ${label}`, rulesVersion: XP_RULES_VERSION } });
      }
      return { value: milestone, trigger: { type: 'milestone_recorded', ref: milestone.id } };
    });
    return { milestone: value, issues: [], progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
  }

  /**
   * The belt journey for each discipline with a belt ladder the athlete
   * practises or has a belt in: current grade, timeline, time and mat hours
   * at the belt, and what the federation rules say about the next grade.
   */
  @Get('belts')
  async belts(@CurrentUser() user: AuthUser) {
    const [profile, enrolments, rows, activities] = await Promise.all([
      this.prisma.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { birthYear: true } }),
      this.prisma.userDiscipline.findMany({ where: { userId: user.id }, select: { disciplineKey: true } }),
      this.prisma.milestone.findMany({ where: { userId: user.id, kind: 'belt', deletedAt: null }, include: { assessments: { select: { status: true } } }, orderBy: { achievedAt: 'asc' } }),
      this.prisma.activity.findMany({ where: { userId: user.id, deletedAt: null, status: 'accepted' }, include: { sets: true } }),
    ]);
    const now = new Date().toISOString();
    const engineActivities = activities.map(toEngineActivity);
    const keys = new Set([...enrolments.map((e) => e.disciplineKey), ...rows.map((r) => r.disciplineKey)]);
    const coachIds = rows.map((r) => ((r.data ?? {}) as { coachId?: string }).coachId).filter((id): id is string => !!id);
    const coaches = new Map((await this.prisma.profile.findMany({ where: { userId: { in: coachIds } }, select: { userId: true, displayName: true } })).map((p) => [p.userId, p.displayName]));
    const items = [];
    for (const def of DISCIPLINES) {
      if (!def.milestoneLadder || !keys.has(def.key)) continue;
      const mine = rows.filter((r) => r.disciplineKey === def.key);
      const records = mine.map(toGradeRecord);
      const current = currentGrade(def, records);
      items.push({
        disciplineKey: def.key,
        disciplineName: def.name,
        rulesSource: def.milestoneLadder.rulesSource ?? null,
        current: current
          ? { stepKey: current.stepKey, stripes: current.stripes, label: gradeLabel(def, current.stepKey, current.stripes), since: current.since, lastMarkAt: current.lastMarkAt, verified: !!current.record.verified, flagged: !!current.record.flagged, milestoneId: current.record.id }
          : null,
        outlook: gradeOutlook(def, records, now),
        matHoursAtBelt: current ? Math.round(matHoursSince(engineActivities, def.key, current.since) * 10) / 10 : 0,
        matHoursTotal: Math.round(matHoursSince(engineActivities, def.key, '1970-01-01T00:00:00.000Z') * 10) / 10,
        youthTransitionDue: youthTransitionDue(def, current, profile.birthYear, now),
        timeline: gradeTimeline(def, records).map((t) => ({
          stepKey: t.stepKey,
          name: ladderStep(def, t.stepKey)?.name ?? t.stepKey,
          from: t.from,
          to: t.to,
          marks: t.marks.map((m) => {
            const row = mine.find((r) => r.id === m.id)!;
            const coachId = ((row.data ?? {}) as { coachId?: string }).coachId;
            return { id: m.id, stripes: m.stripes, label: gradeLabel(def, m.stepKey, m.stripes), achievedAt: m.achievedAt, verified: !!m.verified, flagged: !!m.flagged, coachName: coachId ? (coaches.get(coachId) ?? 'Your coach') : null };
          }),
        })),
      });
    }
    return { birthYear: profile.birthYear, items };
  }

  @Get('milestones')
  async listMilestones(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.milestone.findMany({ where: { userId: user.id, deletedAt: null }, orderBy: { achievedAt: 'desc' } });
    return { items: rows.map((m) => ({ ...m, disciplineName: getDiscipline(m.disciplineKey)?.name ?? m.disciplineKey })) };
  }

  /**
   * Correct a milestone: its date, notes and, for results and certifications,
   * its label. A belt's grade is not edited (remove it and record it again).
   * A verified entry is locked apart from its notes, so a coach's confirmation
   * always matches what they confirmed.
   */
  @Patch('milestones/:id')
  async updateMilestone(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(milestoneUpdateSchema)) body: z.infer<typeof milestoneUpdateSchema>) {
    const achievedAt = body.achievedAt ? new Date(body.achievedAt) : undefined;
    if (achievedAt && achievedAt.getTime() > Date.now() + 10 * 60_000) throw new BadRequestException('A milestone cannot be dated in the future.');
    const { value, outcome } = await this.progression.mutate(user.id, async (tx) => {
      const existing = await tx.milestone.findFirst({ where: { id, userId: user.id, deletedAt: null } });
      if (!existing) throw new NotFoundException('Milestone not found.');
      const verified = existing.verification === 'verified';
      const changesClaim = (achievedAt && achievedAt.getTime() !== existing.achievedAt.getTime()) || (body.label !== undefined && body.label !== existing.label) || body.result !== undefined || body.event !== undefined;
      if (verified && changesClaim) throw new ConflictException('A verified milestone is locked. Ask your coach to correct it, or remove it and record it again.');
      const discipline = getDiscipline(existing.disciplineKey);
      if (existing.kind === 'belt' && discipline) {
        const updated = await updateGrade(tx, { userId: user.id, discipline, milestone: existing, achievedAt: verified ? undefined : achievedAt, federation: body.federation, details: body.details });
        return { value: updated, trigger: { type: 'milestone_updated', ref: id } };
      }
      const data = (existing.data ?? {}) as Record<string, unknown>;
      const milestone = await tx.milestone.update({
        where: { id },
        data: {
          label: body.label ?? existing.label,
          achievedAt: achievedAt ?? existing.achievedAt,
          data: json({
            ...data,
            federation: body.federation === undefined ? data.federation : body.federation || undefined,
            details: body.details === undefined ? data.details : body.details || undefined,
            ...(existing.kind === 'competition' ? { event: body.event ?? data.event, result: body.result === undefined ? data.result : body.result ?? undefined } : {}),
          }),
        },
      });
      return { value: { milestone, issues: [] }, trigger: { type: 'milestone_updated', ref: id } };
    });
    return { milestone: value.milestone, issues: value.issues, progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
  }

  @Delete('milestones/:id')
  async removeMilestone(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { outcome } = await this.progression.mutate(user.id, async (tx) => {
      const existing = await tx.milestone.findFirst({ where: { id, userId: user.id, deletedAt: null } });
      if (!existing) throw new NotFoundException('Milestone not found.');
      await tx.assessment.deleteMany({ where: { milestoneId: id } });
      await tx.milestone.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.xpEntry.deleteMany({ where: { userId: user.id, sourceType: 'milestone', sourceId: id } });
      return { value: null, trigger: { type: 'milestone_deleted', ref: id } };
    });
    return { progress: { events: outcome.events, xp: outcome.xp, level: outcome.level, power: outcome.power, rank: outcome.rank } };
  }

  // ───────────────────────── verification (staff) ─────────────────────────

  /**
   * What staff can act on: flagged results and activities, and milestones not
   * yet verified. With `email`, narrows to one athlete and also lists their
   * unverified results so any of them can be verified.
   */
  @Roles('ADMIN')
  @Get('admin/verification')
  async verificationQueue(@Query(new ZodPipe(z.object({ email: z.string().trim().toLowerCase().max(254).optional() }))) query: { email?: string }) {
    const owner = query.email ? await this.prisma.user.findUnique({ where: { email: query.email }, select: { id: true } }) : null;
    if (query.email && !owner) throw new NotFoundException('No athlete with that email.');
    const userId = owner?.id;
    const user = { select: { id: true, email: true } } as const;
    // Snoozed items stay out of the everyone view; a search for one athlete shows all of theirs.
    const [snA, snB, snM] = userId ? [[], [], []] : await Promise.all([this.staff.snoozed('assessment'), this.staff.snoozed('activity'), this.staff.snoozed('milestone')]);
    const not = (ids: string[]) => (ids.length ? { id: { notIn: ids } } : {});
    const [flaggedAssessments, flaggedActivities, milestones, unverified] = await Promise.all([
      this.prisma.assessment.findMany({ where: { userId, deletedAt: null, status: 'flagged', ...not(snA) }, include: { user }, orderBy: { createdAt: 'asc' }, take: 100 }),
      this.prisma.activity.findMany({ where: { userId, deletedAt: null, status: 'flagged', ...not(snB) }, select: { id: true, typeKey: true, startedAt: true, durationSec: true, notes: true, validationIssues: true, user }, orderBy: { startedAt: 'asc' }, take: 100 }),
      this.prisma.milestone.findMany({ where: { userId, deletedAt: null, verification: { in: ['self_reported', 'pending'] }, ...not(snM) }, include: { user }, orderBy: { createdAt: 'asc' }, take: 100 }),
      userId ? this.prisma.assessment.findMany({ where: { userId, deletedAt: null, status: { notIn: ['verified', 'flagged', 'rejected'] } }, include: { user }, orderBy: { measuredAt: 'desc' }, take: 50 }) : Promise.resolve([]),
    ]);
    return { flaggedAssessments, flaggedActivities, milestones, unverifiedAssessments: unverified };
  }

  /**
   * Mark a result as verified by a third party. This is the integration
   * boundary for federation / timing-system imports; until one is connected
   * it is a staff action.
   */
  @Roles('ADMIN')
  @Post('admin/assessments/:id/verify')
  async verifyAssessment(@Param('id', ParseUUIDPipe) id: string) {
    const existing = await this.prisma.assessment.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundException('Result not found.');
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: existing.userId } });
    const scored = scoreAssessment(existing.typeKey, existing.rawValue, { profile: toAthleteProfile(profile), source: 'verified_competition', bodyweightKg: existing.bodyweightKg });
    if (!scored.ok || scored.score === undefined) throw new UnprocessableEntityException('This result cannot be scored.');
    const def = getAssessmentType(existing.typeKey);
    await this.prisma.assessment.update({ where: { id }, data: { source: 'verified_competition', status: 'verified', score: scored.score, coachVerified: def?.administration === 'coach_gym' } });
    await this.progression.recalculate(existing.userId, { type: 'assessment_verified', ref: id });
    await this.settled('assessment', id);
    return { verified: true };
  }

  /** Resolve a flagged result: accept it as valid or reject it. */
  @Roles('ADMIN')
  @Post('admin/assessments/:id/review')
  async reviewAssessment(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ decision: z.enum(['accept', 'reject']) }))) body: { decision: 'accept' | 'reject' }) {
    const result = await resolveAssessment(this.prisma, this.progression, id, body.decision);
    const row = await this.prisma.assessment.findUnique({ where: { id }, select: { userId: true, typeKey: true } });
    await this.settled('assessment', id, body.decision === 'reject' && row ? { userId: row.userId, category: 'milestone', title: 'Result not accepted', body: `Your ${getAssessmentType(row.typeKey)?.name ?? row.typeKey} result was checked and does not count toward progression.` } : undefined);
    return result;
  }

  @Roles('ADMIN')
  @Post('admin/milestones/:id/verify')
  async verifyMilestone(@Param('id', ParseUUIDPipe) id: string) {
    const existing = await this.prisma.milestone.findFirst({ where: { id, deletedAt: null }, include: { assessments: true } });
    if (!existing) throw new NotFoundException('Milestone not found.');
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId: existing.userId } });
    await this.prisma.milestone.update({ where: { id }, data: { verification: 'verified' } });
    for (const a of existing.assessments) {
      const scored = scoreAssessment(a.typeKey, a.rawValue, { profile: toAthleteProfile(profile), source: 'verified_competition' });
      if (scored.ok && scored.score !== undefined) await this.prisma.assessment.update({ where: { id: a.id }, data: { source: 'verified_competition', status: 'verified', score: scored.score } });
    }
    await this.progression.recalculate(existing.userId, { type: 'milestone_verified', ref: id });
    await this.settled('milestone', id, { userId: existing.userId, category: 'milestone', title: 'Milestone verified', body: `${existing.label} is now verified.`, data: { screen: 'belt', disciplineKey: existing.disciplineKey } });
    return { verified: true };
  }

  /**
   * Reject a milestone: it stays on the athlete's record marked rejected, and the
   * results attached to it stop counting as evidence.
   */
  @Roles('ADMIN')
  @Post('admin/milestones/:id/reject')
  async rejectMilestone(@Param('id', ParseUUIDPipe) id: string) {
    const existing = await this.prisma.milestone.findFirst({ where: { id, deletedAt: null }, select: { id: true, userId: true, label: true, disciplineKey: true } });
    if (!existing) throw new NotFoundException('Milestone not found.');
    await this.prisma.$transaction([
      this.prisma.milestone.update({ where: { id }, data: { verification: 'rejected' } }),
      this.prisma.assessment.updateMany({ where: { milestoneId: id, deletedAt: null }, data: { status: 'rejected' } }),
    ]);
    await this.progression.recalculate(existing.userId, { type: 'milestone_rejected', ref: id });
    await this.settled('milestone', id, { userId: existing.userId, category: 'milestone', title: 'Milestone not verified', body: `${existing.label} could not be verified. It stays on your record but does not count.`, data: { screen: 'belt', disciplineKey: existing.disciplineKey } });
    return { rejected: true };
  }

  /** Resolve a flagged activity (and the evidence derived from it). */
  @Roles('ADMIN')
  @Post('admin/activities/:id/review')
  async reviewActivity(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ decision: z.enum(['accept', 'reject']) }))) body: { decision: 'accept' | 'reject' }) {
    const result = await resolveActivity(this.prisma, this.progression, id, body.decision);
    const row = await this.prisma.activity.findUnique({ where: { id }, select: { userId: true, typeKey: true } });
    await this.settled('activity', id, body.decision === 'reject' && row ? { userId: row.userId, category: 'milestone', title: 'Session not accepted', body: `Your ${getActivityType(row.typeKey)?.name ?? row.typeKey} session was checked and does not count toward progression.`, data: { screen: 'activity', activityId: id } } : undefined);
    return result;
  }

  /** A staff decision is final: the item leaves every admin's inbox and snooze list, and the athlete may be told. */
  private async settled(kind: StaffKind, id: string, tell?: NewNotification): Promise<void> {
    await this.prisma.staffSnooze.deleteMany({ where: { kind, itemId: id } });
    await this.staff.clear(kind, id);
    if (tell) void this.notifications.push(await this.notifications.create([tell]));
  }
}
