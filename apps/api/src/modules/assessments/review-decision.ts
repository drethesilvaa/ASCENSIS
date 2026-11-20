import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../common/prisma.service.js';
import type { ProgressionService } from '../progression/progression.service.js';
import { recomputeRecords } from '../progression/xp-sync.js';

export type ResultDecision = 'accept' | 'reject';

/**
 * Resolve a flagged activity: accepted counts again, rejected stays out. Assessments
 * derived from it follow, records are rebuilt and the athlete is recalculated.
 */
export async function resolveActivity(prisma: PrismaService, progression: ProgressionService, id: string, decision: ResultDecision) {
  const existing = await prisma.activity.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new NotFoundException('Activity not found.');
  const status = decision === 'accept' ? 'accepted' : 'rejected';
  await prisma.$transaction([
    prisma.activity.update({ where: { id }, data: { status } }),
    prisma.assessment.updateMany({ where: { activityId: id, status: 'flagged' }, data: { status } }),
  ]);
  const keys = (await prisma.recordEntry.findMany({ where: { activityId: id }, select: { key: true } })).map((r) => r.key);
  await progression.mutate(existing.userId, async (tx) => {
    const changed = await recomputeRecords({ tx, userId: existing.userId }, keys);
    return { value: null, trigger: { type: 'activity_reviewed', ref: id, dates: [existing.localDate, ...changed] } };
  });
  return { status };
}

/** Resolve a flagged assessment result and recalculate the athlete. */
export async function resolveAssessment(prisma: PrismaService, progression: ProgressionService, id: string, decision: ResultDecision) {
  const existing = await prisma.assessment.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new NotFoundException('Result not found.');
  const status = decision === 'accept' ? 'accepted' : 'rejected';
  await prisma.assessment.update({ where: { id }, data: { status } });
  await progression.recalculate(existing.userId, { type: 'assessment_reviewed', ref: id });
  return { status };
}
