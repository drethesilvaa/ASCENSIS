import { describe, expect, it } from 'vitest';
import { decodePolyline, elevationGainFromSamples, encodePolyline, friendVisibleRoute, movingLengthM, routeFromSamples, routeLengthM, simplifyRoute, splitsFromSamples, stepDistanceM, submittedRouteProblem, thinSamples, trimRouteEnds } from '../src/geo/route.js';

/** A straight ~2 km line heading north from Lisbon, one point every ~10 m. */
const line = Array.from({ length: 200 }, (_, i) => ({ latitude: 38.7 + i * 0.00009, longitude: -9.14 }));

describe('route polylines', () => {
  it('round-trips the reference example', () => {
    const pts = [{ latitude: 38.5, longitude: -120.2 }, { latitude: 40.7, longitude: -120.95 }, { latitude: 43.252, longitude: -126.453 }];
    expect(encodePolyline(pts)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual(pts);
  });

  it('rejects malformed text', () => {
    expect(decodePolyline('_p~iF~ps|U_')).toBeNull();
    expect(decodePolyline('abc def')).toBeNull();
  });

  it('simplifies a straight line to its ends', () => {
    expect(simplifyRoute(line)).toHaveLength(2);
  });

  it('keeps routes under the point cap', () => {
    const zigzag = Array.from({ length: 5000 }, (_, i) => ({ latitude: 38.7 + i * 0.00005, longitude: -9.14 + (i % 2) * 0.0003 }));
    expect(simplifyRoute(zigzag, 1500).length).toBeLessThanOrEqual(1500);
  });

  it('builds a route from samples and skips noise', () => {
    expect(routeFromSamples(line.slice(0, 10))).toBeNull(); // under 200 m
    const noisy = line.map((p, i) => ({ ...p, accuracy: i === 50 ? 400 : 5 }));
    const encoded = routeFromSamples(noisy);
    expect(encoded).toBeTruthy();
    expect(routeLengthM(decodePolyline(encoded!)!)).toBeGreaterThan(1700);
  });

  it('trims the ends before friends see a route', () => {
    const trimmed = trimRouteEnds(line, 200)!;
    expect(routeLengthM(line) - routeLengthM(trimmed)).toBeGreaterThan(390);
    expect(trimRouteEnds(line.slice(0, 30), 200)).toBeNull();
    expect(friendVisibleRoute(encodePolyline(line.slice(0, 30)))).toBeNull();
    expect(friendVisibleRoute(encodePolyline(line))).toBeTruthy();
  });
});

describe('splitsFromSamples', () => {
  // Due north: 1 km ≈ 0.008993° of latitude.
  const KM_DEG = 1000.5 / 111_195;
  const run = (paces: number[], stepS = 5) => {
    const pts: { latitude: number; longitude: number; time: number }[] = [{ latitude: 38.7, longitude: -9.1, time: 0 }];
    let t = 0;
    let lat = 38.7;
    for (const pace of paces) {
      const steps = Math.round(pace / stepS);
      for (let i = 0; i < steps; i++) {
        t += (pace / steps) * 1000;
        lat += KM_DEG / steps;
        pts.push({ latitude: lat, longitude: -9.1, time: t });
      }
    }
    return pts;
  };

  it('times each full kilometre', () => {
    const s = splitsFromSamples(run([370, 385, 355, 345, 334]));
    expect(s).toHaveLength(5);
    s!.forEach((v, i) => expect(Math.abs(v - [370, 385, 355, 345, 334][i]!)).toBeLessThanOrEqual(2));
  });

  it('leaves out a standing stop, like moving time', () => {
    const pts = run([360, 360]);
    const mid = Math.floor(pts.length / 4);
    const paused = [...pts.slice(0, mid), ...pts.slice(mid).map((p) => ({ ...p, time: p.time + 120_000 }))];
    paused.splice(mid, 0, { ...pts[mid - 1]!, time: pts[mid - 1]!.time + 120_000 });
    const s = splitsFromSamples(paused)!;
    expect(Math.abs(s[0]! - 360)).toBeLessThanOrEqual(3);
  });

  it('is null under a kilometre or with impossible splits', () => {
    expect(splitsFromSamples(run([360]).slice(0, 50))).toBeNull();
    expect(splitsFromSamples(run([60, 60]))).toBeNull();
  });
});

describe('live recording helpers', () => {
  const timed = line.map((p, i) => ({ ...p, time: i * 3000, accuracy: 5 }));

  it('skips inaccurate fixes when measuring distance', () => {
    const jumpy = timed.map((p, i) => (i === 50 ? { ...p, longitude: -9.1, accuracy: 120 } : p));
    expect(movingLengthM(jumpy)).toBeCloseTo(movingLengthM(timed), 0);
  });

  it('does not count ground covered while paused', () => {
    // Paused for the middle 100 points, then resumed in a new segment.
    const paused = [...timed.slice(0, 50), ...timed.slice(150).map((p) => ({ ...p, segment: 1 }))];
    expect(movingLengthM(paused)).toBeCloseTo(routeLengthM(timed.slice(0, 50)) + routeLengthM(timed.slice(150)), 0);
    expect(stepDistanceM(timed[49], { ...timed[150]!, segment: 1 })).toBe(0);
  });

  it('keeps splits to moving time across a pause', () => {
    const resumed = timed.slice(100).map((p) => ({ ...p, longitude: p.longitude + 0.02, time: p.time + 600_000, segment: 1 }));
    const splits = splitsFromSamples([...timed.slice(0, 100), ...resumed]);
    expect(splits).not.toBeNull();
    expect(splits!.every((s) => s < 400)).toBe(true);
  });

  it('counts a slow steady climb and ignores altitude jitter', () => {
    const climb = Array.from({ length: 100 }, (_, i) => ({ ...line[i]!, altitude: 100 + i * 0.5, accuracy: 5 }));
    expect(elevationGainFromSamples(climb)).toBe(48);
    const flat = Array.from({ length: 100 }, (_, i) => ({ ...line[i]!, altitude: 100 + (i % 2 ? 2 : -0.5), accuracy: 5 }));
    expect(elevationGainFromSamples(flat)).toBe(0);
    expect(elevationGainFromSamples(line)).toBeNull();
  });

  it('thins a track but keeps its ends and pause boundaries', () => {
    const track = [...timed.slice(0, 51), ...timed.slice(51, 101).map((p) => ({ ...p, segment: 1 }))];
    const thin = thinSamples(track);
    expect(thin.length).toBeLessThan(track.length * 0.6);
    expect(thin[0]).toBe(track[0]);
    expect(thin.at(-1)).toBe(track.at(-1));
    expect(thin).toContain(track[51]);
  });
});

describe('submittedRouteProblem', () => {
  const encoded = encodePolyline(line); // ~2 km
  it('accepts a route that matches the logged distance', () => {
    expect(submittedRouteProblem(encoded, 'running', 2.1)).toBeNull();
    expect(submittedRouteProblem(encoded, 'running', null)).toBeNull();
  });
  it('refuses a route far longer or shorter than the logged distance', () => {
    expect(submittedRouteProblem(encoded, 'running', 0.8)).toBe('distance');
    expect(submittedRouteProblem(encoded, 'running', 6)).toBe('distance');
  });
  it('refuses routes on types that have none, and malformed text', () => {
    expect(submittedRouteProblem(encoded, 'strength_training', 2)).toBe('type');
    expect(submittedRouteProblem('_p~iF~ps|U_', 'running', 2)).toBe('malformed');
  });
});
