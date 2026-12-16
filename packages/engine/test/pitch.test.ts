import { describe, expect, it } from 'vitest';
import { fitPitch, isPitchSport, type LatLng } from '../src/index.js';

const M = 1 / 111_320;
/** Points filling a `long` × `short` metre rectangle turned `deg` from east. */
const field = (long: number, short: number, deg: number): LatLng[] => {
  const cos = Math.cos((deg * Math.PI) / 180), sin = Math.sin((deg * Math.PI) / 180);
  const out: LatLng[] = [];
  for (let a = 0; a <= long; a += 2) {
    for (let b = 0; b <= short; b += 2) {
      out.push({ latitude: 38.7 + (a * sin + b * cos) * M, longitude: -9.1 + ((a * cos - b * sin) * M) / Math.cos((38.7 * Math.PI) / 180) });
    }
  }
  return out;
};

describe('drawn pitch', () => {
  it.each([0, 30, 90, 140])('lies along the movement, turned %i°', (deg) => {
    const points = field(100, 64, deg);
    const pitch = fitPitch(points, 'football')!;
    expect(pitch).toMatchObject({ format: 11, length: 105, width: 68 });
    const inside = points.map(pitch.project).filter((p) => p.x >= 0 && p.x <= pitch.length && p.y >= 0 && p.y <= pitch.width);
    expect(inside.length / points.length).toBeGreaterThan(0.98);
  });

  it('guesses the football format from the ground covered, ignoring a short walk off', () => {
    const walked = [...field(100, 64, 0), { latitude: 38.7 + 400 * M, longitude: -9.1 }];
    expect(fitPitch(walked, 'football')!.format).toBe(11);
    expect(fitPitch(field(56, 36, 20), 'football')!).toMatchObject({ format: 7, length: 60 });
    expect(fitPitch(field(36, 18, 70), 'football')!).toMatchObject({ format: 5, length: 40, width: 20 });
  });

  it('draws the format the athlete chose, and one size for rugby', () => {
    expect(fitPitch(field(36, 18, 0), 'football', 11)!.length).toBe(105);
    expect(fitPitch(field(6, 4, 0), 'rugby', 5)!).toMatchObject({ format: null, length: 100, width: 70 });
  });

  it('is only for field sports with GPS', () => {
    expect(isPitchSport('football')).toBe(true);
    expect(isPitchSport('running')).toBe(false);
    expect(fitPitch([], 'football')).toBeNull();
  });
});
