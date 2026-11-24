import {
  checkGrade,
  currentGrade,
  DISCIPLINES,
  ENGINE_VERSION,
  getDiscipline,
  gradeLabel,
  ladderLevel,
  ladderStep,
  localDateFor,
  maxStripesFor,
  marksFor,
  scoreAssessment,
  XP_RULES,
  XP_RULES_VERSION,
  type DisciplineDef,
  type GradeIssue,
  type GradeRecord,
} from '@ascensis/engine';
import { BadRequestException } from '@nestjs/common';
import type { Tx } from '../../common/prisma.service.js';
import type { Milestone, Prisma } from '../../generated/prisma/client.js';
import { toAthleteProfile } from '../progression/mappers.js';
import type { GameEvent } from '../progression/types.js';

const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

type BeltRow = Pick<Milestone, 'id' | 'key' | 'achievedAt' | 'verification' | 'data'> & { assessments?: { status: string }[] };

/** A belt milestone as the engine's grade record. */
export function toGradeRecord(row: BeltRow): GradeRecord {
  const data = (row.data ?? {}) as { stripes?: number; coachId?: string };
  return {
    id: row.id,
    stepKey: row.key,
    stripes: data.stripes ?? 0,
    achievedAt: row.achievedAt.toISOString(),
    verified: row.verification === 'verified',
    byCoach: !!data.coachId,
    flagged: row.assessments?.some((a) => a.status === 'flagged') ?? false,
  };
}

export interface RecordGradeInput {
  userId: string;
  discipline: DisciplineDef;
  stepKey: string;
  stripes: number;
  achievedAt: Date;
  federation?: string;
  details?: string;
  /** Set when a verified coach records it: the entry is verified at once. */
  coachId?: string;
}

/**
 * Record a belt, stripe or degree: the milestone, the Technical Mastery
 * evidence it informs, and the day's milestone XP. Shared by the athlete's own
 * entry and a coach's promotion. The caller runs it inside a progression mutation.
 */
export async function recordGrade(tx: Tx, input: RecordGradeInput): Promise<{ milestone: Milestone; issues: GradeIssue[]; events: GameEvent[] }> {
  const { discipline, userId } = input;
  const ladder = discipline.milestoneLadder;
  const step = ladderStep(discipline, input.stepKey);
  if (!ladder || !step) throw new BadRequestException(`${discipline.name} has no "${input.stepKey}" belt.`);
  const max = maxStripesFor(discipline, step.key);
  if (input.stripes > max) throw new BadRequestException(max === 0 ? `${step.name} carries no ${marksFor(discipline, step.key)}s.` : `${step.name} carries at most ${max} ${marksFor(discipline, step.key)}s.`);

  const profile = await tx.profile.findUniqueOrThrow({ where: { userId } });
  const rows = await tx.milestone.findMany({ where: { userId, disciplineKey: discipline.key, kind: 'belt', deletedAt: null }, include: { assessments: { select: { status: true } } } });
  const history = rows.map(toGradeRecord);
  const byCoach = !!input.coachId;
  const candidate: GradeRecord = { stepKey: step.key, stripes: input.stripes, achievedAt: input.achievedAt.toISOString(), byCoach };
  const issues = checkGrade(discipline, candidate, history, { birthYear: profile.birthYear, byCoach });
  const flagged = !byCoach && issues.some((i) => i.severity === 'flag');
  const label = gradeLabel(discipline, step.key, input.stripes);
  const before = currentGrade(discipline, history);

  const milestone = await tx.milestone.create({
    data: {
      userId, disciplineKey: discipline.key, kind: 'belt', key: step.key, label, achievedAt: input.achievedAt,
      verification: byCoach ? 'verified' : 'self_reported',
      data: json({ stripes: input.stripes, federation: input.federation, details: input.details, coachId: input.coachId, source: byCoach ? 'coach_promotion' : 'athlete', issues: issues.map(({ code, severity }) => ({ code, severity })) }),
    },
  });
  await tx.userDiscipline.upsert({
    where: { userId_disciplineKey: { userId, disciplineKey: discipline.key } },
    create: { userId, disciplineKey: discipline.key, origin: 'declared' },
    update: {},
  });

  const level = ladderLevel(discipline, step.key, input.stripes);
  if (level !== null) {
    const source = byCoach ? 'verified_competition' : 'self_reported';
    const scored = scoreAssessment(ladder.assessmentType, level, { profile: toAthleteProfile(profile), source });
    if (scored.ok && scored.score !== undefined) {
      await tx.assessment.create({
        data: {
          userId, typeKey: ladder.assessmentType, disciplineKey: discipline.key, rawValue: level, unit: 'level', score: scored.score, measuredAt: input.achievedAt,
          localDate: localDateFor(input.achievedAt, profile.utcOffsetMinutes), source, status: flagged ? 'flagged' : scored.status, milestoneId: milestone.id,
          note: `${label}${input.federation ? ` · ${input.federation}` : ''}${byCoach ? ' · recorded by coach' : ''}`, engineVersion: ENGINE_VERSION,
        },
      });
    }
  }

  // A milestone is paid once, on the day it is recorded.
  const today = localDateFor(new Date(), profile.utcOffsetMinutes);
  const already = await tx.xpEntry.count({ where: { userId, sourceType: 'milestone', localDate: today } });
  if (already === 0) {
    await tx.xpEntry.create({ data: { userId, amount: XP_RULES.milestone.xp, sourceType: 'milestone', sourceId: milestone.id, localDate: today, reason: `Milestone: ${label}`, rulesVersion: XP_RULES_VERSION } });
  }

  // A promotion is a newer, higher grade than the one held: that is worth a celebration.
  const events: GameEvent[] = [];
  if (before && level !== null && level > before.level && input.achievedAt.getTime() >= new Date(before.record.achievedAt).getTime()) {
    events.push({ type: 'belt_promoted', payload: { disciplineKey: discipline.key, disciplineName: discipline.name, stepKey: step.key, stripes: input.stripes, label, kind: before.stepKey === step.key ? 'mark' : 'belt', byCoach } });
  }
  return { milestone, issues, events };
}

/**
 * Keep each ladder discipline's current belt on the enrolment row, so cards,
 * leaderboards and academy rosters can read it without replaying milestones.
 */
export async function syncCurrentBelts(tx: Tx, userId: string, milestones: readonly (Milestone & { assessments?: { status: string }[] })[]): Promise<void> {
  const enrolments = await tx.userDiscipline.findMany({ where: { userId }, select: { disciplineKey: true, beltKey: true, beltStripes: true, beltSince: true, beltMarkAt: true, beltVerified: true } });
  for (const e of enrolments) {
    const discipline = getDiscipline(e.disciplineKey);
    if (!discipline?.milestoneLadder) continue;
    const current = currentGrade(discipline, milestones.filter((m) => m.kind === 'belt' && m.disciplineKey === e.disciplineKey && !m.deletedAt).map(toGradeRecord));
    const next = current
      ? { beltKey: current.stepKey, beltStripes: current.stripes, beltSince: new Date(current.since), beltMarkAt: new Date(current.lastMarkAt), beltVerified: !!current.record.verified }
      : { beltKey: null, beltStripes: null, beltSince: null, beltMarkAt: null, beltVerified: false };
    const same = e.beltKey === next.beltKey && e.beltStripes === next.beltStripes && e.beltSince?.getTime() === next.beltSince?.getTime() && e.beltMarkAt?.getTime() === next.beltMarkAt?.getTime() && e.beltVerified === next.beltVerified;
    if (!same) await tx.userDiscipline.update({ where: { userId_disciplineKey: { userId, disciplineKey: e.disciplineKey } }, data: next });
  }
}

/**
 * Engine 1.4 changed the ladder levels (black belt degrees are 0.1, not 0.2)
 * and how self-reported belts are capped. Re-derive every belt's evidence from
 * its milestone. Idempotent; status and source are kept.
 */
export async function rescoreBelts(tx: Tx, userId: string): Promise<number> {
  const profile = await tx.profile.findUnique({ where: { userId } });
  if (!profile) return 0;
  const rows = await tx.assessment.findMany({ where: { userId, deletedAt: null, milestoneId: { not: null } }, include: { milestone: true } });
  let changed = 0;
  for (const row of rows) {
    const m = row.milestone;
    const discipline = m ? getDiscipline(m.disciplineKey) : undefined;
    if (!m || !discipline?.milestoneLadder || m.kind !== 'belt') continue;
    const level = ladderLevel(discipline, m.key, ((m.data ?? {}) as { stripes?: number }).stripes ?? 0);
    if (level === null) continue;
    const scored = scoreAssessment(row.typeKey, level, { profile: toAthleteProfile(profile), source: row.source });
    if (!scored.ok || scored.score === undefined) continue;
    const label = gradeLabel(discipline, m.key, ((m.data ?? {}) as { stripes?: number }).stripes ?? 0);
    if (row.rawValue === level && row.score === scored.score && m.label === label) continue;
    await tx.assessment.update({ where: { id: row.id }, data: { rawValue: level, score: scored.score, engineVersion: ENGINE_VERSION } });
    if (m.label !== label) await tx.milestone.update({ where: { id: m.id }, data: { label } });
    changed++;
  }
  return changed;
}

/** Ladder disciplines, for validation. */
export const LADDER_DISCIPLINES = DISCIPLINES.filter((d) => d.milestoneLadder).map((d) => d.key) as [string, ...string[]];

export interface UpdateGradeInput {
  userId: string;
  discipline: DisciplineDef;
  milestone: Milestone;
  achievedAt?: Date;
  federation?: string | null;
  details?: string | null;
}

/**
 * Edit a self-reported belt entry's date and notes. The grade itself is not
 * edited (remove and record again). A new date is checked against the federation
 * rules and the rest of the history again, and the Technical Mastery evidence moves with it.
 */
export async function updateGrade(tx: Tx, input: UpdateGradeInput): Promise<{ milestone: Milestone; issues: GradeIssue[] }> {
  const { discipline, userId, milestone } = input;
  const ladder = discipline.milestoneLadder;
  const data = (milestone.data ?? {}) as Record<string, unknown> & { stripes?: number };
  const achievedAt = input.achievedAt ?? milestone.achievedAt;
  const federation = input.federation === undefined ? data.federation : input.federation || undefined;
  const details = input.details === undefined ? data.details : input.details || undefined;

  const profile = await tx.profile.findUniqueOrThrow({ where: { userId } });
  const rows = await tx.milestone.findMany({ where: { userId, disciplineKey: discipline.key, kind: 'belt', deletedAt: null, id: { not: milestone.id } }, include: { assessments: { select: { status: true } } } });
  const candidate: GradeRecord = { stepKey: milestone.key, stripes: data.stripes ?? 0, achievedAt: achievedAt.toISOString(), byCoach: false };
  const issues = checkGrade(discipline, candidate, rows.map(toGradeRecord), { birthYear: profile.birthYear, byCoach: false });
  const flagged = issues.some((i) => i.severity === 'flag');

  const updated = await tx.milestone.update({
    where: { id: milestone.id },
    data: { achievedAt, data: json({ ...data, federation, details, issues: issues.map(({ code, severity }) => ({ code, severity })) }) },
  });

  const level = ladderLevel(discipline, milestone.key, data.stripes ?? 0);
  if (ladder && level !== null) {
    const scored = scoreAssessment(ladder.assessmentType, level, { profile: toAthleteProfile(profile), source: 'self_reported' });
    await tx.assessment.updateMany({
      where: { milestoneId: milestone.id, deletedAt: null },
      data: {
        measuredAt: achievedAt,
        localDate: localDateFor(achievedAt, profile.utcOffsetMinutes),
        status: flagged ? 'flagged' : scored.status,
        note: `${milestone.label}${federation ? ` · ${federation}` : ''}`,
      },
    });
  }
  return { milestone: updated, issues };
}
