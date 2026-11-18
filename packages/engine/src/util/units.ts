/**
 * Units of measure. The engine and the API always store metric (kg, km,
 * metres); these helpers convert at the edges and spot likely unit mistakes.
 */

export type WeightUnit = 'kg' | 'lb';
export type DistanceUnit = 'km' | 'mi';
export type SwimUnit = 'm' | 'yd';

export interface UnitPrefs {
  weight: WeightUnit;
  distance: DistanceUnit;
  swim: SwimUnit;
}

export const METRIC_UNITS: UnitPrefs = { weight: 'kg', distance: 'km', swim: 'm' };
export const IMPERIAL_UNITS: UnitPrefs = { weight: 'lb', distance: 'mi', swim: 'yd' };

export const KG_PER_LB = 0.45359237;
export const KM_PER_MI = 1.609344;
export const M_PER_YD = 0.9144;

/** Effective units: the overall system with any per-quantity override applied. */
export function resolveUnits(p: { units?: string | null; weightUnit?: string | null; distanceUnit?: string | null; swimUnit?: string | null }): UnitPrefs {
  const base = p.units === 'imperial' ? IMPERIAL_UNITS : METRIC_UNITS;
  return {
    weight: p.weightUnit === 'kg' || p.weightUnit === 'lb' ? p.weightUnit : base.weight,
    distance: p.distanceUnit === 'km' || p.distanceUnit === 'mi' ? p.distanceUnit : base.distance,
    swim: p.swimUnit === 'm' || p.swimUnit === 'yd' ? p.swimUnit : base.swim,
  };
}

export const kgFrom = (value: number, unit: WeightUnit): number => (unit === 'lb' ? value * KG_PER_LB : value);
export const kgTo = (kg: number, unit: WeightUnit): number => (unit === 'lb' ? kg / KG_PER_LB : kg);
export const kmFrom = (value: number, unit: DistanceUnit): number => (unit === 'mi' ? value * KM_PER_MI : value);
export const kmTo = (km: number, unit: DistanceUnit): number => (unit === 'mi' ? km / KM_PER_MI : km);
export const metresFrom = (value: number, unit: SwimUnit): number => (unit === 'yd' ? value * M_PER_YD : value);
export const metresTo = (m: number, unit: SwimUnit): number => (unit === 'yd' ? m / M_PER_YD : m);

/** Seconds per km → seconds per mile (or unchanged for km). */
export const paceTo = (secPerKm: number, unit: DistanceUnit): number => (unit === 'mi' ? secPerKm * KM_PER_MI : secPerKm);

export interface UnitHint {
  /** The unit the athlete probably meant. */
  suggested: string;
  message: string;
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

/** Well-known race distances in each unit; a match in the other unit suggests a mix-up. */
const MILE_RACES = [3.1, 6.2, 13.1, 26.2];
const KM_RACES = [5, 10, 21.1, 21.0975, 42.2, 42.195];

/**
 * "Did you mean miles?" — flags an entered distance that is a classic race
 * distance in the other unit, or a pace that is implausible in the chosen one.
 * `durationSec` is optional; with it, an impossible pace also triggers a hint.
 */
export function distanceUnitHint(value: number, unit: DistanceUnit, durationSec?: number): UnitHint | null {
  if (!(value > 0)) return null;
  if (unit === 'km' && MILE_RACES.some((d) => near(value, d, 0.05))) {
    return { suggested: 'mi', message: `${value} is a common race distance in miles. Did you mean ${value} mi?` };
  }
  if (unit === 'mi' && KM_RACES.some((d) => near(value, d, 0.05)) && value !== 5 && value !== 10) {
    return { suggested: 'km', message: `${value} is a common race distance in kilometres. Did you mean ${value} km?` };
  }
  if (durationSec && durationSec > 0) {
    const secPerKm = durationSec / kmFrom(value, unit);
    // Faster than ~2:20/km on foot over a real distance is almost certainly the wrong unit.
    if (unit === 'mi' && secPerKm < 140 && durationSec / value >= 140) {
      return { suggested: 'km', message: `That pace would be faster than any human in miles. Did you mean ${value} km?` };
    }
  }
  return null;
}

/** Flags lifts that are implausible in the chosen unit but ordinary in the other. */
export function weightUnitHint(value: number, unit: WeightUnit): UnitHint | null {
  if (!(value > 0)) return null;
  if (unit === 'kg' && value > 320 && value * KG_PER_LB <= 320) {
    return { suggested: 'lb', message: `${value} kg is beyond world-record territory for most lifts. Did you mean ${value} lb?` };
  }
  return null;
}
