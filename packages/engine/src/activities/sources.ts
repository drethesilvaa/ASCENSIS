/**
 * Where an activity came from, and how much the game trusts that.
 *
 * - `manual`: typed in the app.
 * - `import`: a file the athlete uploaded (CSV history, edition transfer). The
 *   numbers were typed by a person at some point, so an import is trusted like a
 *   manual entry, never like a device: the 7-day XP window applies, and evidence
 *   counts as a workout record / logged activity, not a device measurement.
 * - `apple_health`, `health_connect`, `wearable`: measured by a device.
 */
import type { ActivitySource, EvidenceSource } from '../types.js';

/** Sources whose data a person typed: the 7-day XP backdate rule applies to them. */
export const PERSON_ENTERED_SOURCES: readonly ActivitySource[] = ['manual', 'import'];

export function isPersonEntered(source: ActivitySource): boolean {
  return PERSON_ENTERED_SOURCES.includes(source);
}

/** True when XP is withheld because the entry arrived more than `limitDays` after it happened. */
export function isBackdatedForXp(source: ActivitySource, backdatedDays: number, limitDays: number): boolean {
  return isPersonEntered(source) && backdatedDays > limitDays;
}

/** Evidence source for measurements derived from an activity. */
export function evidenceSourceForActivity(source: ActivitySource, structured: boolean): EvidenceSource {
  if (!isPersonEntered(source)) return 'wearable_import';
  return structured ? 'workout_record' : 'manual_activity';
}
