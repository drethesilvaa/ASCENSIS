import { scoreAssessment } from '../src/assessments/score.js';
import type { ActivityMetrics, ActivityRecord, AthleteProfile, Evidence, EvidenceSource, EvidenceValidationStatus } from '../src/types.js';
import { addDays } from '../src/util/math.js';

export const NOW = '2026-11-10T12:00:00.000Z';
export const TODAY = '2026-11-10';

export const MALE_80: AthleteProfile = { sex: 'male', bodyweightKg: 80, birthYear: 1995, heightCm: 180 };
export const FEMALE_60: AthleteProfile = { sex: 'female', bodyweightKg: 60, birthYear: 1995, heightCm: 168 };

let seq = 0;
export const nextId = (prefix: string) => `${prefix}_${++seq}`;

/** ISO instant `days` before NOW. */
export const daysAgo = (days: number, hour = 12): string => {
  const d = new Date(Date.parse(NOW) - days * 86_400_000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
};

export function evidence(
  assessmentType: string,
  rawValue: number,
  opts: { daysAgo?: number; source?: EvidenceSource; status?: EvidenceValidationStatus; profile?: AthleteProfile; score?: number } = {},
): Evidence {
  const source = opts.source ?? 'standardized_test';
  const scored = scoreAssessment(assessmentType, rawValue, { profile: opts.profile ?? MALE_80, source });
  if (!scored.ok && opts.score === undefined) throw new Error(`cannot score ${assessmentType}=${rawValue}: ${scored.issues.map((i) => i.message).join('; ')}`);
  return {
    id: nextId('ev'),
    assessmentType,
    rawValue,
    unit: 'x',
    score: opts.score ?? scored.score!,
    measuredAt: daysAgo(opts.daysAgo ?? 0),
    source,
    validationStatus: opts.status ?? scored.status,
  };
}

export function activity(
  typeKey: string,
  opts: { daysAgo?: number; hour?: number; minutes?: number; metrics?: ActivityMetrics; status?: ActivityRecord['validationStatus']; source?: ActivityRecord['source']; loggedDaysLater?: number } = {},
): ActivityRecord {
  const d = opts.daysAgo ?? 0;
  const startedAt = daysAgo(d, opts.hour ?? 8);
  return {
    id: nextId('act'),
    typeKey,
    startedAt,
    durationSec: (opts.minutes ?? 45) * 60,
    source: opts.source ?? 'manual',
    metrics: opts.metrics ?? {},
    localDate: addDays(TODAY, -d),
    loggedAt: new Date(Date.parse(startedAt) + (opts.loggedDaysLater ?? 0) * 86_400_000 + 3_600_000).toISOString(),
    validationStatus: opts.status ?? 'accepted',
  };
}
