/**
 * GPS routes of outdoor sessions (runs, rides, walks…), read from the phone's
 * health store and kept as a Google encoded polyline: compact, URL-safe text.
 *
 * Shared by the app (encoding what the device recorded, drawing it) and the API
 * (validating what arrives, trimming the ends before a route is shown to friends).
 */

export type LatLng = { latitude: number; longitude: number };
export type RouteSample = LatLng & { accuracy?: number | null };

/** Activity types whose sessions can carry a GPS route worth importing. */
export const ROUTE_ACTIVITY_TYPES: readonly string[] = [
  'running', 'walking', 'hiking', 'cycling', 'swimming', 'rowing', 'skiing', 'surfing',
  'wheelchair_racing', 'handcycling', 'para_swimming', 'other_sport',
];

/** On-foot types whose imported routes are turned into per-km splits. */
export const SPLIT_ACTIVITY_TYPES: readonly string[] = ['running', 'walking', 'hiking', 'wheelchair_racing'];

/** At most this many points are stored; denser routes are simplified first. */
export const ROUTE_MAX_POINTS = 1500;
/** Longest encoded route the API accepts (a 1500-point route encodes to well under this). */
export const ROUTE_MAX_LENGTH = 24_000;
/** Distance cut from each end of a route before friends see it, so it does not point at a home. */
export const ROUTE_PRIVACY_TRIM_M = 200;

const EARTH_M = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function routeLengthM(points: readonly LatLng[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += haversineM(points[i - 1]!, points[i]!);
  return total;
}

// ── encoded polyline (precision 5) ──

function encodeValue(v: number): string {
  let n = v < 0 ? ~(v << 1) : v << 1;
  let out = '';
  while (n >= 0x20) {
    out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    n >>= 5;
  }
  return out + String.fromCharCode(n + 63);
}

export function encodePolyline(points: readonly LatLng[]): string {
  let lastLat = 0;
  let lastLng = 0;
  let out = '';
  for (const p of points) {
    const lat = Math.round(p.latitude * 1e5);
    const lng = Math.round(p.longitude * 1e5);
    out += encodeValue(lat - lastLat) + encodeValue(lng - lastLng);
    lastLat = lat;
    lastLng = lng;
  }
  return out;
}

/** Decodes an encoded polyline; returns null when the text is not a well-formed one. */
export function decodePolyline(encoded: string): LatLng[] | null {
  const points: LatLng[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (i >= encoded.length || shift > 30) return null;
      byte = encoded.charCodeAt(i++) - 63;
      if (byte < 0 || byte > 63) return null;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    const dLat = next();
    const dLng = next();
    if (dLat === null || dLng === null) return null;
    lat += dLat;
    lng += dLng;
    const point = { latitude: lat / 1e5, longitude: lng / 1e5 };
    if (Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) return null;
    points.push(point);
  }
  return points;
}

// ── simplification (Ramer–Douglas–Peucker on a local flat projection) ──

function simplifyRdp(points: readonly LatLng[], toleranceM: number): LatLng[] {
  if (points.length <= 2) return [...points];
  const lat0 = rad(points[0]!.latitude);
  const xy = points.map((p) => [rad(p.longitude) * Math.cos(lat0) * EARTH_M, rad(p.latitude) * EARTH_M] as const);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = xy[a]!;
    const [bx, by] = xy[b]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let worstD = 0;
    for (let k = a + 1; k < b; k++) {
      const [px, py] = xy[k]!;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > worstD) { worstD = d; worst = k; }
    }
    if (worst !== -1 && worstD > toleranceM) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return points.filter((_, k) => keep[k]);
}

/** Simplifies a route to at most `maxPoints`, starting from a 2 m tolerance. */
export function simplifyRoute(points: readonly LatLng[], maxPoints = ROUTE_MAX_POINTS): LatLng[] {
  let tolerance = 2;
  let out = simplifyRdp(points, tolerance);
  while (out.length > maxPoints && tolerance < 500) {
    tolerance *= 1.6;
    out = simplifyRdp(points, tolerance);
  }
  return out;
}

/**
 * Turns the raw GPS samples of a session into a stored route, or null when
 * there is nothing worth drawing (no GPS, under 200 m, or a single spot).
 * Samples with poor accuracy (over 50 m) are dropped.
 */
export function routeFromSamples(samples: readonly RouteSample[]): string | null {
  const clean = samples.filter(
    (s) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude) && Math.abs(s.latitude) <= 90 && Math.abs(s.longitude) <= 180
      && !(s.latitude === 0 && s.longitude === 0) && (s.accuracy == null || s.accuracy < 0 || s.accuracy <= 50),
  );
  if (clean.length < 5 || routeLengthM(clean) < 200) return null;
  return encodePolyline(simplifyRoute(clean));
}

/** Removes the first and last `meters` of a route (privacy trim). Null if nothing is left. */
export function trimRouteEnds(points: readonly LatLng[], meters = ROUTE_PRIVACY_TRIM_M): LatLng[] | null {
  if (points.length < 2) return null;
  const cut = (list: readonly LatLng[]) => {
    let walked = 0;
    for (let i = 1; i < list.length; i++) {
      walked += haversineM(list[i - 1]!, list[i]!);
      if (walked >= meters) return i;
    }
    return list.length;
  };
  const start = cut(points);
  const end = points.length - cut([...points].reverse());
  if (end - start < 2) return null;
  return points.slice(start, end);
}

/** The route as friends may see it: ends trimmed, re-encoded. Null if it should not be shown. */
export function friendVisibleRoute(encoded: string | null | undefined): string | null {
  if (!encoded) return null;
  const points = decodePolyline(encoded);
  if (!points) return null;
  const trimmed = trimRouteEnds(points);
  return trimmed ? encodePolyline(trimmed) : null;
}

// ── per-kilometre splits ──

export type TimedSample = RouteSample & {
  /** Epoch milliseconds. */
  time: number;
  /**
   * Recording stretch between pauses. Two points in different segments are never
   * joined, so ground covered while a live session was paused is not counted.
   */
  segment?: number;
};

/** Points less accurate than this are skipped for splits (GPS jumps would make a km look fast). */
const SPLIT_MAX_ACCURACY_M = 50;
/** A gap this slow (standing at a light, a paused watch) counts as stopped time, like Strava's moving time. */
const STOPPED_SPEED_MS = 0.5;
const STOPPED_MIN_GAP_S = 10;

/**
 * Moving time of each full kilometre, from a session's timed GPS points.
 *
 * When the session's own distance is known (the watch's, usually more exact
 * than raw GPS), the GPS track is scaled to it, so the splits add up to the
 * same kilometres the athlete sees. Returns null when there is no full
 * kilometre, a split falls outside 2:10–30:00 (bad GPS, not a run) or the
 * splits add up to more than the session lasted.
 */
export function splitsFromSamples(samples: readonly TimedSample[], totalKm?: number | null, durationSec?: number | null): number[] | null {
  const pts = samples
    .filter((p) => Number.isFinite(p.time) && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && (p.accuracy == null || p.accuracy <= SPLIT_MAX_ACCURACY_M))
    .sort((a, b) => a.time - b.time);
  if (pts.length < 2) return null;
  const gpsM = movingLengthM(pts);
  if (gpsM < 1000) return null;
  const ratio = totalKm && totalKm > 0 ? (totalKm * 1000) / gpsM : 1;
  const scale = ratio >= 0.85 && ratio <= 1.15 ? ratio : 1;

  const splits: number[] = [];
  let distM = 0;
  let movingS = 0;
  let lastMarkS = 0;
  for (let i = 1; i < pts.length; i++) {
    if ((pts[i - 1]!.segment ?? 0) !== (pts[i]!.segment ?? 0)) continue;
    const segM = haversineM(pts[i - 1]!, pts[i]!) * scale;
    const segS = (pts[i]!.time - pts[i - 1]!.time) / 1000;
    if (segS <= 0) continue;
    if (segS >= STOPPED_MIN_GAP_S && segM / segS < STOPPED_SPEED_MS) continue;
    // Each kilometre boundary crossed inside this segment, at the interpolated moment.
    while (segM > 0 && distM + segM >= (splits.length + 1) * 1000) {
      const at = movingS + (((splits.length + 1) * 1000 - distM) / segM) * segS;
      splits.push(Math.round(at - lastMarkS));
      lastMarkS = at;
    }
    distM += segM;
    movingS += segS;
  }
  if (splits.length === 0 || splits.some((s) => s < 130 || s > 1800)) return null;
  // Never more than the session lasted (validation rejects a session whose splits overrun it).
  if (durationSec && splits.reduce((a, b) => a + b, 0) > durationSec) return null;
  return splits;
}

// ── live recording ──

/** Fixes less accurate than this are left out of a live session's distance (same bar as routes). */
export const LIVE_MAX_ACCURACY_M = 50;

/** True when a GPS fix is good enough to count toward distance. */
export function isUsableFix(s: RouteSample): boolean {
  return Number.isFinite(s.latitude) && Number.isFinite(s.longitude) && Math.abs(s.latitude) <= 90 && Math.abs(s.longitude) <= 180
    && !(s.latitude === 0 && s.longitude === 0) && (s.accuracy == null || s.accuracy < 0 || s.accuracy <= LIVE_MAX_ACCURACY_M);
}

/**
 * Metres added by `next` to a live distance whose last usable fix was `last`.
 * Zero across a pause (different segments) or when either fix is unusable.
 */
export function stepDistanceM(last: TimedSample | null | undefined, next: TimedSample): number {
  if (!last || !isUsableFix(last) || !isUsableFix(next) || (last.segment ?? 0) !== (next.segment ?? 0)) return 0;
  return haversineM(last, next);
}

/** Length of a track, skipping unusable fixes and never joining points across a pause. */
export function movingLengthM(samples: readonly TimedSample[]): number {
  let total = 0;
  let last: TimedSample | null = null;
  for (const s of samples) {
    if (!isUsableFix(s)) continue;
    total += stepDistanceM(last, s);
    last = s;
  }
  return total;
}

/** Climb smaller than this is treated as GPS altitude noise. */
const ELEVATION_THRESHOLD_M = 3;
/** Fixes less accurate than this are too poor for altitude. */
const ELEVATION_MAX_ACCURACY_M = 25;

type AltitudeSample = RouteSample & { altitude?: number | null };

/**
 * Total climb of a track in metres, or null without altitude data.
 *
 * Uses a hysteresis band: height is only counted once it rises
 * ELEVATION_THRESHOLD_M above the lowest point since the last counted climb, so
 * a slow steady hill still adds up while GPS altitude jitter does not.
 */
export function elevationGainFromSamples(samples: readonly AltitudeSample[]): number | null {
  let gain = 0;
  let base: number | null = null;
  let seen = false;
  for (const s of samples) {
    if (s.altitude == null || !Number.isFinite(s.altitude) || (s.accuracy ?? 0) > ELEVATION_MAX_ACCURACY_M) continue;
    seen = true;
    if (base === null || s.altitude < base) base = s.altitude;
    else if (s.altitude - base >= ELEVATION_THRESHOLD_M) {
      gain += s.altitude - base;
      base = s.altitude;
    }
  }
  return seen ? Math.round(gain) : null;
}

/**
 * Halves a long track by dropping every other point, while keeping the first
 * and last point and the first point of each segment, so its shape and pauses
 * survive. Used to keep a very long live session within memory.
 */
export function thinSamples<T extends TimedSample>(samples: readonly T[]): T[] {
  return samples.filter((s, i) => i === 0 || i === samples.length - 1 || i % 2 === 0 || (samples[i - 1]!.segment ?? 0) !== (s.segment ?? 0));
}

// ── routes sent with a manually logged session ──

/** A route is refused when its length and the session's distance disagree by more than this factor. */
export const ROUTE_DISTANCE_TOLERANCE = 1.5;

/**
 * Why a route sent by the app with a session cannot be stored, or null when it is fine:
 * it must decode, fit the point limit, belong to a type that carries routes, and its
 * length must roughly agree with the distance the athlete logged (GPS and a watch never
 * agree exactly, and a route is simplified before upload, so the band is generous).
 */
export function submittedRouteProblem(encoded: string, typeKey: string, distanceKm: number | null | undefined): 'malformed' | 'type' | 'distance' | null {
  if (!ROUTE_ACTIVITY_TYPES.includes(typeKey)) return 'type';
  const points = decodePolyline(encoded);
  if (!points || points.length < 2 || points.length > ROUTE_MAX_POINTS) return 'malformed';
  if (distanceKm != null && distanceKm > 0) {
    const routeKm = routeLengthM(points) / 1000;
    const ratio = routeKm / distanceKm;
    // Short sessions get an absolute slack too: 300 m of GPS drift is a lot of a 1 km run.
    const slackKm = 0.3;
    if (routeKm > distanceKm * ROUTE_DISTANCE_TOLERANCE + slackKm || (ratio < 1 / ROUTE_DISTANCE_TOLERANCE && distanceKm - routeKm > slackKm)) return 'distance';
  }
  return null;
}
