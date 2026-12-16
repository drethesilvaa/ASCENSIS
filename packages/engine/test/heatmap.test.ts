import { describe, expect, it } from 'vitest';
import { buildHeatmap, fillFromDuplicate, HEATMAP_MAX_CELLS, heatmapCells, shareableHeatmap, type HeatSample } from '../src/index.js';

const M = 1 / 111_320;
/** One fix a second, `metres` east of the start at each second given. */
const track = (metres: (sec: number) => number, seconds: number): HeatSample[] =>
  Array.from({ length: seconds }, (_, t) => ({ latitude: 38.7, longitude: -9.1 + (metres(t) * M) / Math.cos((38.7 * Math.PI) / 180), time: t * 1000, accuracy: 5 }));

describe('pitch heat map', () => {
  it('counts the seconds spent in each square', () => {
    // 150 s standing at the start, then 50 s thirty metres east.
    const map = buildHeatmap(track((t) => (t < 150 ? 1 : 31), 200))!;
    expect(map.cellM).toBe(2.5);
    expect(map.cells).toHaveLength(2);
    expect(map.cells.map((c) => c[2]).sort((a, b) => a - b)).toEqual([49, 150]);
    const cells = heatmapCells(map);
    expect(cells).toHaveLength(2);
    expect(cells[0]!.level).toBeLessThan(cells[1]!.level);
    expect(cells[1]!.corners).toHaveLength(4);
  });

  it('does not count a pause as time on the pitch', () => {
    const samples = track((t) => (t < 100 ? 0 : 30), 200).map((s, i) => (i >= 100 ? { ...s, time: s.time + 600_000 } : s));
    expect(buildHeatmap(samples)!.cells.reduce((sum, c) => sum + c[2], 0)).toBe(198);
  });

  it('is null without enough time, ground or usable fixes', () => {
    expect(buildHeatmap(track((t) => t % 40, 60))).toBeNull();
    expect(buildHeatmap(track(() => 0, 600))).toBeNull();
    expect(buildHeatmap(track((t) => t % 40, 600).map((s) => ({ ...s, accuracy: 80 })))).toBeNull();
    expect(buildHeatmap([])).toBeNull();
  });

  it('uses bigger squares rather than storing too many', () => {
    const map = buildHeatmap(track((t) => t * 5, 1200))!;
    expect(map.cellM).toBeGreaterThan(2.5);
    expect(map.cells.length).toBeLessThanOrEqual(HEATMAP_MAX_CELLS);
  });

  it('is added to a session that lacks one, never replaced', () => {
    const map = buildHeatmap(track((t) => t % 40, 300))!;
    expect(fillFromDuplicate({}, { heatmap: map }, 300).filled).toEqual(['heatmap']);
    expect(fillFromDuplicate({ heatmap: map }, { heatmap: { ...map, cellM: 10 } }, 300).filled).toEqual([]);
  });

  it('leaves the way to the ground out of what friends see', () => {
    const map = { cellM: 5, lat: 38.7, lng: -9.1, cells: [[0, 0, 10], [100, 0, 600], [102, 1, 300]] as [number, number, number][] };
    const shared = shareableHeatmap(map)!;
    expect(shared.cells).toEqual([[0, 0, 600], [2, 1, 300]]);
    expect(shared.lng).toBeGreaterThan(map.lng);
  });
});
