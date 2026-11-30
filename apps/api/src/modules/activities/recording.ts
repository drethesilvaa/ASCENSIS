import type { ActivityMetrics } from '@ascensis/engine';
/** The measurements a live recording produced: its start, active time and the GPS-derived numbers. */
const RECORDED_METRICS = ['distanceKm', 'elevationGainM', 'splitsSecPerKm'] as const;

/** True when an edit changes what the live screen recorded (not effort, notes, sets or other additions). */
export function changesRecording(
  before: { startedAt: string; durationSec: number; metrics: ActivityMetrics },
  after: { startedAt: string; durationSec: number; metrics: ActivityMetrics },
): boolean {
  if (Date.parse(before.startedAt) !== Date.parse(after.startedAt) || before.durationSec !== after.durationSec) return true;
  return RECORDED_METRICS.some((key) => JSON.stringify(before.metrics[key] ?? null) !== JSON.stringify(after.metrics[key] ?? null));
}
