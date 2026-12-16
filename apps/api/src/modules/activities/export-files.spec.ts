import { encodePolyline } from '@ascensis/engine';
import { routeGpx, sessionsCsv } from './export-files.js';

describe('session exports', () => {
  it('quotes CSV cells and neutralises formulas', () => {
    const csv = sessionsCsv([{ id: 'a', typeKey: 'running', startedAt: new Date('2026-12-01T08:00:00Z'), localDate: '2026-12-01', durationSec: 1800, source: '=cmd', metrics: { distanceKm: 5.2 } }]);
    const [header, row] = csv.trim().split('\n');
    expect(header).toBe('date,started_at,type,type_name,duration_min,distance_km,elevation_gain_m,avg_heart_rate,calories,source,id');
    expect(row).toContain(',30,5.2,');
    expect(row).toContain("'=cmd");
  });

  it('writes a GPX track, and nothing for a route too short', () => {
    const polyline = encodePolyline([{ latitude: 38.7, longitude: -9.1 }, { latitude: 38.71, longitude: -9.1 }]);
    const gpx = routeGpx(polyline, 'Run <1>', new Date('2026-12-01T08:00:00Z'))!;
    expect(gpx).toContain('<name>Run &lt;1&gt;</name>');
    expect(gpx.match(/<trkpt /g)).toHaveLength(2);
    expect(routeGpx(encodePolyline([{ latitude: 1, longitude: 1 }]), 'x', new Date())).toBeNull();
  });
});
