/**
 * Where an activity came from, and how much the game trusts that.
 *
 * - `manual`: typed in the app.
 * - `live`: recorded on the app's live screen (its timer, and the phone's GPS for
 *   distance sports). Shown as recorded, but the server cannot tell it from a typed
 *   entry, so it is trusted exactly like `manual`.
 * - `import`: a file the athlete uploaded (CSV history, edition transfer). The
 *   numbers were typed by a person at some point, so an import is trusted like a
 *   manual entry, never like a device: the 7-day XP window applies, and evidence
 *   counts as a workout record / logged activity, not a device measurement.
 * - `apple_health`, `health_connect`, `wearable`: measured by a device.
 */
import type { ActivitySource, EvidenceSource } from '../types.js';

/** Sources whose data a person typed: the 7-day XP backdate rule applies to them. */
export const PERSON_ENTERED_SOURCES: readonly ActivitySource[] = ['manual', 'live', 'import'];

/** Sources the athlete may edit after saving: what they typed or recorded in the app. Imports keep what the device measured. */
export const EDITABLE_SOURCES: readonly ActivitySource[] = ['manual', 'live'];

export function isEditableSource(source: ActivitySource): boolean {
  return EDITABLE_SOURCES.includes(source);
}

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
