import { getClass, getRace, getRank, RANK_BRACKETS } from '@ascensis/engine';

/**
 * Display names for ranks, brackets, profiles and classes, in this build's
 * edition. The API formats names in its own edition, which may not be ours
 * (a Reality build talking to a fantasy API shows Wayfarer instead of
 * Active), so the app looks names up by key and keeps the server's text only
 * as a fallback for keys it does not know.
 */
export const rankName = (key: string, fallback?: string | null) => getRank(key)?.name ?? fallback ?? key;
export const rankEpithet = (key: string, fallback?: string | null) => getRank(key)?.epithet ?? fallback ?? '';
export const bracketName = (key: string, fallback?: string | null) => RANK_BRACKETS.find((b) => b.key === key)?.name ?? fallback ?? key;
export const raceName = (key: string, fallback?: string | null) => getRace(key)?.name ?? fallback ?? key;
export const className = (key: string | null, fallback?: string | null) => (key ? (getClass(key)?.name ?? fallback ?? key) : (fallback ?? null));
