/**
 * Units on screen. The API and engine always store metric (kg, km, metres);
 * every form converts at the edge and every display formats through here.
 *
 * Shared with Track B (handoff H2): use `useUnits()` for the athlete's
 * effective units and the `format*` / `parse*` helpers below.
 */
import {
  distanceUnitHint,
  kgFrom,
  kgTo,
  kmFrom,
  kmTo,
  metresFrom,
  metresTo,
  METRIC_UNITS,
  paceTo,
  resolveUnits,
  weightUnitHint,
  type DistanceUnit,
  type SwimUnit,
  type UnitHint,
  type UnitPrefs,
  type WeightUnit,
} from '@ascensis/engine';
import { useMe } from '@/api/hooks';
import { formatClock, formatNumber } from '@/lib/format';

export type { DistanceUnit, SwimUnit, UnitHint, UnitPrefs, WeightUnit };
export { distanceUnitHint, METRIC_UNITS, weightUnitHint };

/** Profile fields added by Track A wave 0 (served by `GET /me`). */
export interface UnitProfileFields {
  units?: string | null;
  weightUnit?: string | null;
  distanceUnit?: string | null;
  swimUnit?: string | null;
}

/** The athlete's effective units. Metric until the profile has loaded. */
export function useUnits(): UnitPrefs {
  const me = useMe();
  const profile = me.data?.profile as UnitProfileFields | undefined;
  return profile ? resolveUnits(profile) : METRIC_UNITS;
}

const round = (n: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

// ── display values (numbers, for editable fields) ──
export const weightIn = (kg: number, u: WeightUnit, digits = 1): number => round(kgTo(kg, u), digits);
export const distanceIn = (km: number, u: DistanceUnit, digits = 2): number => round(kmTo(km, u), digits);
export const swimIn = (m: number, u: SwimUnit): number => Math.round(metresTo(m, u));

// ── parse (display unit → stored metric) ──
export const parseWeight = (value: number, u: WeightUnit): number => round(kgFrom(value, u), 3);
export const parseDistance = (value: number, u: DistanceUnit): number => round(kmFrom(value, u), 4);
export const parseSwim = (value: number, u: SwimUnit): number => round(metresFrom(value, u), 1);

// ── formatted strings ──
export const formatWeight = (kg: number, u: WeightUnit, digits = 1): string => `${formatNumber(weightIn(kg, u, digits))} ${u}`;
export const formatDistance = (km: number, u: DistanceUnit, digits = 2): string => `${formatNumber(distanceIn(km, u, digits))} ${u}`;
/** Height gained, in feet for athletes who run in miles. */
export const formatElevation = (m: number, u: DistanceUnit): string => (u === 'mi' ? `${formatNumber(Math.round(m * 3.28084))} ft` : `${formatNumber(Math.round(m))} m`);
export const formatSwim = (m: number, u: SwimUnit): string => `${formatNumber(swimIn(m, u))} ${u}`;
/** "5:12 /km" or "8:22 /mi". */
export function formatPaceIn(km: number, seconds: number, u: DistanceUnit): string | null {
  if (!km || !seconds) return null;
  return `${formatClock(paceTo(seconds / km, u))} /${u}`;
}

/** "24.6 km/h" or "15.3 mph": average speed, for rides. */
export function formatSpeedIn(km: number, seconds: number, u: DistanceUnit): string | null {
  if (!km || !seconds) return null;
  return `${formatNumber(Math.round((kmTo(km, u) / (seconds / 3600)) * 10) / 10)} ${u === 'mi' ? 'mph' : 'km/h'}`;
}

/** Label for a weight input: "kg", "lb", or "+ lb (optional)" for bodyweight moves. */
export const weightLabel = (u: WeightUnit, bodyweight = false) => (bodyweight ? `+ ${u} (optional)` : u);

export const hintForDistance = (value: number | null, u: DistanceUnit, durationSec?: number | null): UnitHint | null =>
  value === null ? null : distanceUnitHint(value, u, durationSec ?? undefined);
export const hintForWeight = (value: number | null, u: WeightUnit): UnitHint | null => (value === null ? null : weightUnitHint(value, u));
