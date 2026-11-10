import { deriveFromActivity, ENGINE_VERSION, getAssessmentType, scoreAssessment } from '@ascensis/engine';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { toAthleteProfile, toEngineActivity } from '../progression/mappers.js';

/**
 * Re-derives evidence that could not be scored when it was logged.
 *
 * Load-based lifts are scored relative to bodyweight; if none was on file,
 * the lift was stored without evidence. When a bodyweight is added, recent
 * activities are scored against it. (Older ones are left alone: the
 * athlete's weight then is unknown.)
 */
@Injectable()
export class ActivitiesRederiveService {
  static readonly WINDOW_DAYS = 120;

  constructor(private readonly prisma: PrismaService) {}

  async rederiveRecent(userId: string): Promise<number> {
    const profile = await this.prisma.profile.findUniqueOrThrow({ where: { userId } });
    const athlete = toAthleteProfile(profile);
    const since = new Date(Date.now() - ActivitiesRederiveService.WINDOW_DAYS * 86_400_000);
    const activities = await this.prisma.activity.findMany({
      where: { userId, deletedAt: null, status: { in: ['accepted', 'flagged'] }, startedAt: { gte: since }, sets: { some: {} } },
      include: { sets: true, assessments: { select: { typeKey: true } } },
    });

    let created = 0;
    for (const activity of activities) {
      const have = new Set(activity.assessments.map((a) => a.typeKey));
      const engine = toEngineActivity(activity);
      for (const m of deriveFromActivity(engine, athlete).measurements) {
        if (have.has(m.assessmentType)) continue;
        const scored = scoreAssessment(m.assessmentType, m.rawValue, { profile: athlete, source: m.source });
        if (!scored.ok || scored.score === undefined) continue;
        await this.prisma.assessment.create({
          data: {
            userId,
            typeKey: m.assessmentType,
            disciplineKey: getAssessmentType(m.assessmentType)?.disciplineKey,
            rawValue: m.rawValue,
            unit: m.unit,
            normalizedValue: scored.normalizedValue,
            score: scored.score,
            measuredAt: activity.startedAt,
            localDate: activity.localDate,
            source: m.source,
            status: activity.status === 'flagged' ? 'flagged' : scored.status,
            bodyweightKg: athlete.bodyweightKg,
            activityId: activity.id,
            note: `${m.note} · scored after bodyweight was added`,
            engineVersion: ENGINE_VERSION,
          },
        });
        created++;
      }
    }
    return created;
  }
}
