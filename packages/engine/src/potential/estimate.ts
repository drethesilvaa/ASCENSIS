import type { AttributeResult, PotentialEstimate, PowerResult } from '../types.js';
import { clamp, DAY_MS, round, toMs } from '../util/math.js';

export const POTENTIAL_CONFIG = {
  /** Days of power history used for the trend. */
  trendWindowDays: 84,
  minTrendPoints: 3,
  minTrendSpanDays: 14,
  /** Power gained per week that counts as full momentum. */
  strongWeeklyGain: 60,
  /** Mastery hours at which the "training age" driver has halved. */
  trainingAgeHalfLifeHours: 300,
  /** Projection horizon, weeks. */
  horizonWeeks: 12,
  /** Bounds on the projected change over the horizon. */
  maxProjectedGain: 1500,
  maxProjectedLoss: 300,
  weights: { headroom: 0.3, trainingAge: 0.25, rekindle: 0.15, consistency: 0.15, momentum: 0.15 },
  /** Fewer assessed core attributes than this → "uncharted". */
  minAssessedForBand: 3,
} as const;

export interface PotentialInput {
  power: PowerResult;
  coreAttributes: readonly AttributeResult[];
  /** Discipline (lifestyle) attribute value, 0–100, or null. */
  disciplineValue: number | null;
  totalMasteryHours: number;
  powerHistory: readonly { at: string; overall: number }[];
  now: string;
}

/** Least-squares slope in power per week, or null when history is too thin. */
export function weeklyTrend(history: readonly { at: string; overall: number }[], now: string): number | null {
  const C = POTENTIAL_CONFIG;
  const nowMs = toMs(now);
  const points = history
    .map((h) => ({ x: (toMs(h.at) - nowMs) / (7 * DAY_MS), y: h.overall }))
    .filter((p) => p.x >= -C.trendWindowDays / 7 && p.x <= 0);
  if (points.length < C.minTrendPoints) return null;
  const xs = points.map((p) => p.x);
  if ((Math.max(...xs) - Math.min(...xs)) * 7 < C.minTrendSpanDays) return null;
  const mx = xs.reduce((s, v) => s + v, 0) / xs.length;
  const my = points.reduce((s, p) => s + p.y, 0) / points.length;
  const sxx = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  if (sxx === 0) return null;
  return points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
}

/**
 * Potential — an estimate of how much room for improvement the *data* shows.
 *
 * It combines five observable drivers: distance from the top of the scale,
 * training age (newer athletes improve faster), the gap between current and
 * peak capability (ground that has been held before), consistency, and the
 * recent trend. It is recalculated on every run and changes as evidence
 * accumulates. It is not a genetic ceiling and says nothing about biology.
 */
export function estimatePotential(input: PotentialInput): PotentialEstimate {
  const C = POTENTIAL_CONFIG;
  const assessed = input.coreAttributes.filter((a) => a.current !== null);

  const headroom = clamp((100 - input.power.physicalIndex) / 100, 0, 1);
  const trainingAge = 1 / (1 + input.totalMasteryHours / C.trainingAgeHalfLifeHours);
  const gaps = assessed.map((a) => Math.max(0, (a.peak ?? a.current!) - a.current!));
  const rekindle = clamp((gaps.length ? gaps.reduce((s, g) => s + g, 0) / gaps.length : 0) / 25, 0, 1);
  const consistency = clamp((input.disciplineValue ?? 0) / 100, 0, 1);
  const trend = weeklyTrend(input.powerHistory, input.now);
  const momentum = trend === null ? 0 : clamp(trend / C.strongWeeklyGain, 0, 1);

  const w = C.weights;
  const raw = w.headroom * headroom + w.trainingAge * trainingAge + w.rekindle * rekindle + w.consistency * consistency + w.momentum * momentum;
  const score = round(clamp(raw, 0, 1) * 100, 0);

  let band: PotentialEstimate['band'];
  if (assessed.length < C.minAssessedForBand) band = 'uncharted';
  else if (score >= 70) band = 'vast';
  else if (score >= 50) band = 'high';
  else if (score >= 30) band = 'steady';
  else band = 'refined';

  // Projection: follow the measured trend when there is one; otherwise a
  // cautious estimate scaled by the score and by how consistently the athlete trains.
  const projectedChange =
    trend !== null ? trend * C.horizonWeeks : score * 4 * consistency;
  const projectedOverall = Math.round(
    clamp(input.power.overall + clamp(projectedChange, -C.maxProjectedLoss, C.maxProjectedGain), 0, 10_000),
  );

  const confidence = round(clamp(input.powerHistory.length / 8, 0, 1) * clamp(assessed.length / 5, 0.2, 1), 2);

  return {
    score,
    band,
    projectedOverall,
    confidence,
    drivers: [
      { key: 'headroom', label: 'Distance from the top of the scale', impact: round(w.headroom * headroom * 100, 1) },
      { key: 'training_age', label: 'Training age — newer athletes improve faster', impact: round(w.trainingAge * trainingAge * 100, 1) },
      { key: 'rekindle', label: 'Ground you have held before', impact: round(w.rekindle * rekindle * 100, 1) },
      { key: 'consistency', label: 'How regularly you train', impact: round(w.consistency * consistency * 100, 1) },
      { key: 'momentum', label: 'Recent trend in your power', impact: round(w.momentum * momentum * 100, 1) },
    ],
    disclaimer:
      'Potential is an estimate of room for improvement based on your own recorded progress. It is not a genetic limit or a scientific prediction, and it is recalculated as more data arrives.',
  };
}
