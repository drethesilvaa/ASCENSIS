/**
 * A drawn pitch for field sports. Nobody knows where the real touchlines are,
 * so a pitch of the sport's usual size is turned and centred on where the
 * athlete actually moved.
 */
import type { Heatmap } from './heatmap.js';
import type { LatLng } from './route.js';

export type PitchSport = 'football' | 'rugby';
/** Players a side. Nothing in the GPS says which was played, so the athlete can choose. */
export type FootballFormat = 5 | 7 | 11;
export const FOOTBALL_FORMATS: readonly FootballFormat[] = [5, 7, 11];
/** Typical length × width in metres. Rugby's is try line to try line; the in-goal areas lie beyond. */
export const FOOTBALL_PITCHES: Record<FootballFormat, { length: number; width: number }> = { 5: { length: 40, width: 20 }, 7: { length: 60, width: 40 }, 11: { length: 105, width: 68 } };
export const RUGBY_PITCH = { length: 100, width: 70 } as const;

/** The likeliest format for how much ground was covered, used until the athlete says. */
const guessFormat = (long: number, short: number): FootballFormat => (long <= 48 && short <= 30 ? 5 : long <= 72 && short <= 50 ? 7 : 11);
export const isPitchSport = (typeKey: string | null | undefined): typeKey is PitchSport => typeKey === 'football' || typeKey === 'rugby';

export type Pitch = {
  length: number;
  width: number;
  /** Football only: the layout drawn. */
  format: FootballFormat | null;
  /** Metres from the pitch's top-left corner, long side horizontal. */
  project: (p: LatLng) => { x: number; y: number };
};

type Weighted = LatLng & { weight?: number };

const M_PER_DEG = 111_320;
/** Share of the time left out at each edge: a walk to the touchline should not shrink the match. */
const OUTLIERS = 0.02;

/** The weighted range of `values` without the outliers at both ends. */
function range(values: number[], weights: number[], total: number): [number, number] {
  const order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!);
  const at = (share: number) => {
    let seen = 0;
    for (const i of order) {
      seen += weights[i]!;
      if (seen >= total * share) return values[i]!;
    }
    return values[order[order.length - 1]!]!;
  };
  return [at(OUTLIERS), at(1 - OUTLIERS)];
}

export function fitPitch(points: readonly Weighted[], sport: PitchSport, chosen?: FootballFormat | null): Pitch | null {
  if (points.length < 2) return null;
  const lat0 = points[0]!.latitude;
  const lng0 = points[0]!.longitude;
  const mPerLng = M_PER_DEG * Math.max(0.01, Math.cos((lat0 * Math.PI) / 180));
  const local = (p: LatLng) => ({ x: (p.longitude - lng0) * mPerLng, y: (p.latitude - lat0) * M_PER_DEG });
  const xy = points.map(local);
  const weights = points.map((p) => p.weight ?? 1);
  const total = weights.reduce((a, b) => a + b, 0);

  // The turn whose box around the movement is smallest is the best guess at how the pitch lies.
  let best: { cos: number; sin: number; u: [number, number]; v: [number, number]; area: number } | null = null;
  for (let deg = 0; deg < 180; deg += 2) {
    const cos = Math.cos((deg * Math.PI) / 180);
    const sin = Math.sin((deg * Math.PI) / 180);
    const u = range(xy.map((p) => p.x * cos + p.y * sin), weights, total);
    const v = range(xy.map((p) => p.y * cos - p.x * sin), weights, total);
    // Long side along u only; the quarter turn covers the other case.
    if (u[1] - u[0] < v[1] - v[0]) continue;
    const area = (u[1] - u[0]) * (v[1] - v[0]);
    if (!best || area < best.area) best = { cos, sin, u, v, area };
  }
  // Every box was taller than wide for the turns tried: turn a quarter.
  const { cos, sin, u, v } = best ?? { cos: 0, sin: 1, u: range(xy.map((p) => p.y), weights, total), v: range(xy.map((p) => -p.x), weights, total) };

  // Real size, centred on the movement: someone who stayed in their area shows as covering only part of it.
  const format = sport === 'football' ? chosen ?? guessFormat(u[1] - u[0], v[1] - v[0]) : null;
  const { length, width } = format ? FOOTBALL_PITCHES[format] : RUGBY_PITCH;
  const midU = (u[0] + u[1]) / 2;
  const midV = (v[0] + v[1]) / 2;
  return {
    length,
    width,
    format,
    project: (p) => {
      const q = local(p);
      return { x: q.x * cos + q.y * sin - midU + length / 2, y: width / 2 - (q.y * cos - q.x * sin - midV) };
    },
  };
}

/** The heat map's squares as weighted points, so a route and a heat map of one session sit on the same pitch. */
export function heatmapPoints(map: Heatmap): Weighted[] {
  const dLat = map.cellM / M_PER_DEG;
  const dLng = map.cellM / (M_PER_DEG * Math.max(0.01, Math.cos((map.lat * Math.PI) / 180)));
  return map.cells.map(([x, y, sec]) => ({ latitude: map.lat + (y + 0.5) * dLat, longitude: map.lng + (x + 0.5) * dLng, weight: sec }));
}
