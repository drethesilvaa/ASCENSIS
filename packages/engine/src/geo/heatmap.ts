/**
 * Where an athlete spent their time on the pitch: the session's GPS samples
 * gathered into small squares, each with the seconds spent in it.
 *
 * Built on the device from the timed samples, because a stored route is
 * simplified and has no times. Only the athlete sees it; it is never shared.
 * Watch GPS is good to a few metres, so it shows areas, not exact spots.
 */
import { haversineM, type LatLng } from './route.js';

/** `lat`/`lng` is the south-west corner of the grid; each cell is [east, north, seconds]. */
export type Heatmap = { cellM: number; lat: number; lng: number; cells: ReadonlyArray<readonly [number, number, number]> };
export type HeatSample = LatLng & { time: number; accuracy?: number | null };

/** Field sports the map is drawn for. */
export const HEATMAP_SPORTS: readonly string[] = ['football', 'rugby'];
/** Types it is captured for: an unclassified import may turn out to be a match. */
export const HEATMAP_CAPTURE_TYPES: readonly string[] = [...HEATMAP_SPORTS, 'other_sport'];

export const HEATMAP_MAX_CELLS = 400;
/** Fine enough for a 5-a-side pitch; a bigger area doubles it until it fits. */
const CELL_M = 2.5;
const MAX_ACCURACY_M = 30;
/** A longer silence than this is a pause or lost signal: nobody knows where the athlete was. */
const MAX_GAP_SEC = 30;
/** Less tracked time or ground than this is not worth a map. */
const MIN_SECONDS = 120;
const MIN_SPREAD_M = 15;
const M_PER_DEG = 111_320;

const cosLat = (lat: number) => Math.max(0.01, Math.cos((lat * Math.PI) / 180));

export function buildHeatmap(samples: readonly HeatSample[]): Heatmap | null {
  const clean = samples
    .filter(
      (s) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude) && Number.isFinite(s.time)
        && Math.abs(s.latitude) <= 90 && Math.abs(s.longitude) <= 180 && !(s.latitude === 0 && s.longitude === 0)
        && (s.accuracy == null || (s.accuracy >= 0 && s.accuracy <= MAX_ACCURACY_M)),
    )
    .sort((a, b) => a.time - b.time);
  const timed: { s: HeatSample; sec: number }[] = [];
  let total = 0;
  for (let i = 0; i + 1 < clean.length; i++) {
    const sec = (clean[i + 1]!.time - clean[i]!.time) / 1000;
    if (sec <= 0 || sec > MAX_GAP_SEC) continue;
    timed.push({ s: clean[i]!, sec });
    total += sec;
  }
  if (total < MIN_SECONDS) return null;

  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  for (const { s } of timed) {
    south = Math.min(south, s.latitude);
    north = Math.max(north, s.latitude);
    west = Math.min(west, s.longitude);
    east = Math.max(east, s.longitude);
  }
  if (haversineM({ latitude: south, longitude: west }, { latitude: north, longitude: east }) < MIN_SPREAD_M) return null;

  const mPerLng = M_PER_DEG * cosLat(south);
  // Coarser squares until the map is small enough to store (a warm-up jog around the block spreads it out).
  for (let cellM = CELL_M; cellM <= 640; cellM *= 2) {
    const sums = new Map<string, [number, number, number]>();
    for (const { s, sec } of timed) {
      const x = Math.floor(((s.longitude - west) * mPerLng) / cellM);
      const y = Math.floor(((s.latitude - south) * M_PER_DEG) / cellM);
      const key = `${x},${y}`;
      const cell = sums.get(key);
      if (cell) cell[2] += sec;
      else sums.set(key, [x, y, sec]);
    }
    if (sums.size <= HEATMAP_MAX_CELLS) {
      return { cellM, lat: south, lng: west, cells: [...sums.values()].map(([x, y, sec]) => [x, y, Math.max(1, Math.round(sec))] as const) };
    }
  }
  return null;
}

/** The squares to draw, coolest first. `level` runs 0–1 against the 95th percentile, so one spot stood in does not wash out the rest. */
export function heatmapCells(map: Heatmap): { corners: LatLng[]; level: number }[] {
  if (!map.cells.length) return [];
  const seconds = map.cells.map((c) => c[2]).sort((a, b) => a - b);
  const top = seconds[Math.ceil(seconds.length * 0.95) - 1]! || 1;
  const dLat = map.cellM / M_PER_DEG;
  const dLng = map.cellM / (M_PER_DEG * cosLat(map.lat));
  return [...map.cells]
    .sort((a, b) => a[2] - b[2])
    .map(([x, y, sec]) => {
      const s = map.lat + y * dLat;
      const w = map.lng + x * dLng;
      return {
        corners: [
          { latitude: s, longitude: w },
          { latitude: s, longitude: w + dLng },
          { latitude: s + dLat, longitude: w + dLng },
          { latitude: s + dLat, longitude: w },
        ],
        level: Math.min(1, sec / top),
      };
    });
}

/** Cells farther than this from where most of the time was spent are not part of the match. */
const SHARED_RADIUS_M = 100;

/**
 * The map friends may see: only the area of play. A walk or jog to the ground
 * would otherwise draw the way from the athlete's door.
 */
export function shareableHeatmap(map: Heatmap): Heatmap | null {
  const total = map.cells.reduce((sum, c) => sum + c[2], 0);
  const median = (axis: 0 | 1) => {
    let seen = 0;
    for (const c of [...map.cells].sort((a, b) => a[axis] - b[axis])) {
      seen += c[2];
      if (seen >= total / 2) return c[axis];
    }
    return 0;
  };
  const x = median(0);
  const y = median(1);
  const cells = map.cells.filter((c) => Math.hypot(c[0] - x, c[1] - y) * map.cellM <= SHARED_RADIUS_M);
  if (!cells.length) return null;
  // Moved to its own corner, so the origin says nothing about the cells left out.
  const west = Math.min(...cells.map((c) => c[0]));
  const south = Math.min(...cells.map((c) => c[1]));
  const lat = map.lat + (south * map.cellM) / M_PER_DEG;
  return { cellM: map.cellM, lat, lng: map.lng + (west * map.cellM) / (M_PER_DEG * cosLat(map.lat)), cells: cells.map(([cx, cy, sec]) => [cx - west, cy - south, sec] as const) };
}
