/**
 * Limits on the athlete profile, shared by the API's validation and the app's
 * forms so a bad value is caught on the screen where it is typed.
 */
export const MIN_AGE = 13;

export const PROFILE_LIMITS = {
  birthYear: { min: 1920 },
  heightCm: { min: 90, max: 250 },
  bodyweightKg: { min: 30, max: 300 },
} as const;

export interface ProfileFieldIssue {
  field: 'birthYear' | 'heightCm' | 'bodyweightKg';
  message: string;
}

/** Client- and server-side check of the optional profile basics. Values are metric. */
export function checkProfileBasics(
  input: { birthYear?: number | null; heightCm?: number | null; bodyweightKg?: number | null },
  currentYear: number = new Date().getUTCFullYear(),
): ProfileFieldIssue[] {
  const issues: ProfileFieldIssue[] = [];
  const { birthYear, heightCm, bodyweightKg } = input;
  if (birthYear != null) {
    if (!Number.isInteger(birthYear) || birthYear < PROFILE_LIMITS.birthYear.min || birthYear > currentYear) {
      issues.push({ field: 'birthYear', message: `Enter a four-digit year between ${PROFILE_LIMITS.birthYear.min} and ${currentYear}.` });
    } else if (birthYear > currentYear - MIN_AGE) {
      issues.push({ field: 'birthYear', message: `You must be at least ${MIN_AGE} to use Ascensis.` });
    }
  }
  if (heightCm != null && (heightCm < PROFILE_LIMITS.heightCm.min || heightCm > PROFILE_LIMITS.heightCm.max)) {
    issues.push({ field: 'heightCm', message: `Height must be between ${PROFILE_LIMITS.heightCm.min} and ${PROFILE_LIMITS.heightCm.max} cm.` });
  }
  if (bodyweightKg != null && (bodyweightKg < PROFILE_LIMITS.bodyweightKg.min || bodyweightKg > PROFILE_LIMITS.bodyweightKg.max)) {
    issues.push({ field: 'bodyweightKg', message: `Bodyweight must be between ${PROFILE_LIMITS.bodyweightKg.min} and ${PROFILE_LIMITS.bodyweightKg.max} kg.` });
  }
  return issues;
}
