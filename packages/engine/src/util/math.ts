/** Small numeric and date helpers. Pure functions only. */

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export const round = (value: number, decimals = 0): number => {
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
};

export type Anchor = readonly [raw: number, score: number];

/**
 * Piecewise-linear interpolation through anchor points.
 * Anchors may be given in ascending or descending raw order; values outside
 * the table are clamped to the first/last anchor score (no extrapolation, so
 * an out-of-table input can never mint more than the table's ceiling).
 */
export function interpolate(anchors: readonly Anchor[], raw: number): number {
  if (anchors.length === 0) return 0;
  const sorted = [...anchors].sort((a, b) => a[0] - b[0]);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  if (raw <= first[0]) return first[1];
  if (raw >= last[0]) return last[1];
  for (let i = 1; i < sorted.length; i++) {
    const lo = sorted[i - 1]!;
    const hi = sorted[i]!;
    if (raw <= hi[0]) {
      const span = hi[0] - lo[0];
      const t = span === 0 ? 0 : (raw - lo[0]) / span;
      return lo[1] + t * (hi[1] - lo[1]);
    }
  }
  return last[1];
}

/**
 * Weighted generalised (power) mean. With p < 1 low values drag the result
 * down more than high values lift it, which is how the engine penalises
 * lopsided development. p = 1 is the ordinary weighted mean.
 */
export function powerMean(items: readonly { value: number; weight: number }[], p: number): number {
  const totalWeight = items.reduce((s, i) => s + i.weight, 0);
  if (totalWeight <= 0) return 0;
  if (p === 0) {
    const logSum = items.reduce((s, i) => s + i.weight * Math.log(Math.max(i.value, 1e-9)), 0);
    return Math.exp(logSum / totalWeight);
  }
  const sum = items.reduce((s, i) => s + i.weight * Math.max(i.value, 0) ** p, 0);
  return (sum / totalWeight) ** (1 / p);
}

export const mean = (values: readonly number[]): number =>
  values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length;

export function stdDev(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / values.length);
}

/** Circular standard deviation for minutes-of-day values (handles midnight wrap). */
export function circularStdMinutes(minutesOfDay: readonly number[]): number {
  if (minutesOfDay.length < 2) return 0;
  const toRad = (m: number) => (m / 1440) * 2 * Math.PI;
  const s = mean(minutesOfDay.map((m) => Math.sin(toRad(m))));
  const c = mean(minutesOfDay.map((m) => Math.cos(toRad(m))));
  const r = Math.min(1, Math.sqrt(s * s + c * c));
  if (r <= 0) return 720;
  return (Math.sqrt(-2 * Math.log(r)) / (2 * Math.PI)) * 1440;
}

export const DAY_MS = 86_400_000;

export const toMs = (iso: string | number | Date): number =>
  typeof iso === 'number' ? iso : iso instanceof Date ? iso.getTime() : Date.parse(iso);

export const daysBetween = (from: string | number | Date, to: string | number | Date): number =>
  (toMs(to) - toMs(from)) / DAY_MS;

/** YYYY-MM-DD → UTC midnight ms. Local dates are compared as plain calendar days. */
export const localDateToMs = (localDate: string): number => Date.parse(`${localDate}T00:00:00Z`);

export const msToLocalDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const addDays = (localDate: string, days: number): string => msToLocalDate(localDateToMs(localDate) + days * DAY_MS);

/** Calendar day for an instant, given the athlete's UTC offset in minutes. */
export const localDateFor = (iso: string | number | Date, utcOffsetMinutes: number): string =>
  msToLocalDate(toMs(iso) + utcOffsetMinutes * 60_000);

/** ISO week key (Monday-based), e.g. "2026-W46". */
export function isoWeekKey(localDate: string): string {
  const d = new Date(localDateToMs(localDate));
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day + 3); // Thursday of this week
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / DAY_MS - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Monday (YYYY-MM-DD) of the week containing the given local date. */
export function weekStart(localDate: string): string {
  const d = new Date(localDateToMs(localDate));
  const day = (d.getUTCDay() + 6) % 7;
  return addDays(localDate, -day);
}

export const monthKey = (localDate: string): string => localDate.slice(0, 7);

/** Deterministic 32-bit hash (FNV-1a) — used for stable, seedable selection. */
export function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic pick of `count` items, seeded by a string. */
export function seededPick<T>(items: readonly T[], count: number, seed: string): T[] {
  return items
    .map((item, index) => ({ item, order: hash32(`${seed}:${index}`) }))
    .sort((a, b) => a.order - b.order)
    .slice(0, count)
    .map((x) => x.item);
}
