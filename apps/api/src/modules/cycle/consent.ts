/**
 * Versioned consent for cycle tracking (GDPR Art. 9(2)(a): explicit consent).
 *
 * Bumping the version — whoever bumps it decides which kind it is and writes it here:
 * - **Wording only** (clarifies, collects and uses nothing new): add the old version to
 *   `stillValid`. People who accepted it stay enabled and see a one-time notice.
 * - **What is collected or how it is used changes**: do NOT add the old version. Until
 *   they accept again, data routes answer 403 `consent_outdated` (their data is kept) and
 *   the app shows the consent screen again.
 *
 * History:
 * - 2026-12-v1 (2026-12-08): first version.
 */
export const CYCLE_CONSENT = {
  current: '2026-12-v1',
  /** Older versions still valid because their bump only clarified the wording. */
  stillValid: [] as readonly string[],
} as const;

/**
 * - `none`: never accepted (or wiped)
 * - `current`: accepted the current text
 * - `notice`: accepted an older text that is still valid: show the one-time notice
 * - `outdated`: accepted an older text that is no longer valid: ask again
 */
export type CycleConsentStatus = 'none' | 'current' | 'notice' | 'outdated';

export function consentStatus(settings: { consentAt: Date | null; consentVersion: string | null } | null): CycleConsentStatus {
  if (!settings?.consentAt || !settings.consentVersion) return 'none';
  if (settings.consentVersion === CYCLE_CONSENT.current) return 'current';
  return CYCLE_CONSENT.stillValid.includes(settings.consentVersion) ? 'notice' : 'outdated';
}

/** Data may be stored and used: enabled, with a consent that is still valid. */
export function cycleActive(settings: { enabled: boolean; consentAt: Date | null; consentVersion: string | null } | null): boolean {
  const status = consentStatus(settings);
  return !!settings?.enabled && (status === 'current' || status === 'notice');
}
