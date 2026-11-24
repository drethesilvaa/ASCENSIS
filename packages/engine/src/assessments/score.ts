import { getAssessmentType, type AssessmentTypeDef } from '../config/assessments.js';
import type { AthleteProfile, EvidenceSource, EvidenceValidationStatus, ValidationIssue } from '../types.js';
import { clamp, interpolate, round, type Anchor } from '../util/math.js';

export interface ScoreContext {
  profile: AthleteProfile;
  source: EvidenceSource;
  /** Bodyweight at the time of the measurement, if known (overrides the profile). */
  bodyweightKg?: number | null;
}

export interface ScoreResult {
  ok: boolean;
  /** 0–100, present when ok. */
  score?: number;
  /** Raw value after normalisation (e.g. load ÷ bodyweight). */
  normalizedValue?: number;
  /** Score before the self-report cap was applied. */
  uncappedScore?: number;
  capped?: boolean;
  status: EvidenceValidationStatus;
  issues: ValidationIssue[];
}

/** Anchor table adjusted for the athlete's reference group. */
export function anchorsFor(def: AssessmentTypeDef, sex: AthleteProfile['sex']): readonly Anchor[] {
  if (!def.femaleFactor || sex === 'male') return def.anchors;
  // Athletes who do not state their sex are scored against the midpoint of
  // the two tables rather than being silently assigned one.
  const factor = sex === 'female' ? def.femaleFactor : Math.sqrt(def.femaleFactor);
  return def.anchors.map(([raw, score]) => [raw * factor, score] as const);
}

/**
 * Convert a raw measurement into a 0–100 game score.
 *
 * Returns ok=false (with issues) when the value cannot be scored honestly:
 * out of bounds, or a load-based lift without a known bodyweight.
 */
export function scoreAssessment(typeKey: string, rawValue: number, ctx: ScoreContext): ScoreResult {
  const def = getAssessmentType(typeKey);
  const issues: ValidationIssue[] = [];
  if (!def) {
    issues.push({ code: 'unknown_assessment', severity: 'error', message: `Unknown assessment type "${typeKey}".`, field: 'typeKey' });
    return { ok: false, status: 'rejected', issues };
  }
  if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
    issues.push({ code: 'invalid_value', severity: 'error', message: 'The result must be a number.', field: 'rawValue' });
    return { ok: false, status: 'rejected', issues };
  }
  if (rawValue < def.bounds.min || rawValue > def.bounds.max) {
    issues.push({
      code: 'out_of_bounds',
      severity: 'error',
      message: `${def.name}: ${rawValue} ${def.unit} is outside the plausible range (${def.bounds.min}–${def.bounds.max}).`,
      field: 'rawValue',
    });
    return { ok: false, status: 'rejected', issues };
  }

  let value = rawValue;
  if (def.normalize === 'per_bodyweight') {
    const bw = ctx.bodyweightKg ?? ctx.profile.bodyweightKg;
    if (!bw || bw < 30 || bw > 300) {
      issues.push({
        code: 'bodyweight_required',
        severity: 'error',
        message: `${def.name} is scored relative to bodyweight. Add your bodyweight to your profile to have it count.`,
        field: 'bodyweightKg',
      });
      return { ok: false, status: 'pending', issues };
    }
    value = rawValue / bw;
  }

  let status: EvidenceValidationStatus = ctx.source === 'verified_competition' ? 'verified' : 'accepted';
  if (def.suspiciousBeyond !== undefined && ctx.source !== 'verified_competition') {
    const beyond = def.better === 'higher' ? value > def.suspiciousBeyond : value < def.suspiciousBeyond;
    if (beyond) {
      status = 'flagged';
      issues.push({
        code: 'world_class_result',
        severity: 'warning',
        message: `${def.name}: this result is at or beyond world-class level. It is recorded and held for review before it counts in full.`,
        field: 'rawValue',
      });
    }
  }

  const uncapped = clamp(interpolate(anchorsFor(def, ctx.profile.sex), value), 0, 100);
  let score = uncapped;
  let capped = false;
  if (ctx.source === 'self_reported' && def.selfReportCap !== undefined && def.selfReportMode === 'scale') {
    // Compress the table under the cap: the lowest anchor stays put, the top of the scale lands on the cap.
    const floor = Math.min(...def.anchors.map(([, s]) => s));
    const scaled = floor + ((score - floor) * (def.selfReportCap - floor)) / (100 - floor);
    if (scaled < score) {
      score = scaled;
      capped = true;
      issues.push({
        code: 'self_report_capped',
        severity: 'warning',
        message: `Self-reported entries for ${def.name} count up to ${def.selfReportCap}. A coach-verified entry counts in full.`,
      });
    }
  } else if (ctx.source === 'self_reported' && def.selfReportCap !== undefined && score > def.selfReportCap) {
    score = def.selfReportCap;
    capped = true;
    issues.push({
      code: 'self_report_capped',
      severity: 'warning',
      message: `Self-reported results for ${def.name} count up to ${def.selfReportCap}. Repeat it as a standardized test or verify it to lift the cap.`,
    });
  }

  return { ok: true, score: round(score, 1), uncappedScore: round(uncapped, 1), normalizedValue: round(value, 4), capped, status, issues };
}
