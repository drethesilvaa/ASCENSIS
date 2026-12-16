import type { ActivityMetrics, ActivityRecord, AthleteProfile, Evidence, MilestoneRecord } from '@ascensis/engine';
import type { Activity, ActivitySet, Assessment, Milestone, Profile } from '../../generated/prisma/client.js';

export function toAthleteProfile(profile: Pick<Profile, 'sex' | 'birthYear' | 'bodyweightKg' | 'heightCm'> & Partial<Pick<Profile, 'sleepTargetHours' | 'hydrationTargetMl'>>): AthleteProfile {
  return { sex: profile.sex, birthYear: profile.birthYear, bodyweightKg: profile.bodyweightKg, heightCm: profile.heightCm, sleepTargetHours: profile.sleepTargetHours ?? null, hydrationTargetMl: profile.hydrationTargetMl ?? null };
}

export function toEngineActivity(row: Activity & { sets?: ActivitySet[] }): ActivityRecord {
  const metrics = { ...((row.metrics ?? {}) as ActivityMetrics) };
  if (row.sets && row.sets.length > 0) {
    metrics.sets = [...row.sets]
      .sort((a, b) => a.position - b.position)
      .map((s) => ({ exerciseKey: s.exerciseKey, reps: s.reps, weightKg: s.weightKg, holdSec: s.holdSec, rpe: s.rpe, restSec: s.restSec, distanceM: s.distanceM, calories: s.calories, style: s.style, tempo: s.tempo, percent1rm: s.percent1rm, heightCm: s.heightCm, complex: s.complex, isWarmup: s.isWarmup, ...(s.fromWod ? { fromWod: true } : {}) }));
  }
  return {
    id: row.id,
    typeKey: row.typeKey,
    startedAt: row.startedAt.toISOString(),
    durationSec: row.durationSec,
    source: row.source,
    metrics,
    localDate: row.localDate,
    loggedAt: row.createdAt.toISOString(),
    validationStatus: row.status,
    indoor: row.indoor,
    assisted: row.assisted,
    sessionGroupId: row.sessionGroupId,
  };
}

export function toEvidence(row: Assessment): Evidence {
  return {
    id: row.id,
    assessmentType: row.typeKey,
    rawValue: row.rawValue,
    unit: row.unit,
    score: row.score,
    measuredAt: row.measuredAt.toISOString(),
    source: row.source,
    validationStatus: row.status,
    disciplineKey: row.disciplineKey,
    activityId: row.activityId,
  };
}

export function toMilestone(row: Milestone): MilestoneRecord {
  return {
    id: row.id,
    disciplineKey: row.disciplineKey,
    kind: row.kind as MilestoneRecord['kind'],
    key: row.key,
    achievedAt: row.achievedAt.toISOString(),
    verification: row.verification,
    data: (row.data ?? undefined) as Record<string, unknown> | undefined,
  };
}
