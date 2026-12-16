import { decodePolyline, getActivityType } from '@ascensis/engine';

/** Session exports for Ascensis Pro: a CSV of every session and a GPX file of one route. */

export interface ExportRow {
  id: string;
  typeKey: string;
  startedAt: Date;
  localDate: string;
  durationSec: number | null;
  source: string;
  metrics: unknown;
}

const csvCell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  // Quote anything with a separator, quote or line break; a leading = + - @ is neutralised so spreadsheets don't run it.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const metric = (metrics: unknown, key: string): number | null => {
  const v = (metrics as Record<string, unknown> | null)?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};

export function sessionsCsv(rows: ExportRow[]): string {
  const header = ['date', 'started_at', 'type', 'type_name', 'duration_min', 'distance_km', 'elevation_gain_m', 'avg_heart_rate', 'calories', 'source', 'id'];
  const lines = rows.map((r) => [
    r.localDate,
    r.startedAt.toISOString(),
    r.typeKey,
    getActivityType(r.typeKey)?.name ?? r.typeKey,
    r.durationSec === null ? null : Math.round((r.durationSec / 60) * 10) / 10,
    metric(r.metrics, 'distanceKm'),
    metric(r.metrics, 'elevationGainM'),
    metric(r.metrics, 'avgHeartRate'),
    metric(r.metrics, 'calories'),
    r.source,
    r.id,
  ].map(csvCell).join(','));
  return [header.join(','), ...lines].join('\n') + '\n';
}

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** GPX 1.1 track from a stored route. The route keeps positions only, so points carry no times. */
export function routeGpx(polyline: string, name: string, startedAt: Date): string | null {
  const points = decodePolyline(polyline);
  if (!points || points.length < 2) return null;
  const trkpts = points.map((p) => `      <trkpt lat="${p.latitude.toFixed(6)}" lon="${p.longitude.toFixed(6)}"></trkpt>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Ascensis" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${xml(name)}</name><time>${startedAt.toISOString()}</time></metadata>
  <trk>
    <name>${xml(name)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}
