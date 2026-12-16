/** Formatting helpers. Units follow the athlete's preference where one exists. */
import { formatAmrap, KG_PER_LB, KM_PER_MI, type UnitPrefs } from '@ascensis/engine';
import { dateLocale, getLocale, tr as translateLabel } from '@/lib/i18n';

/** Thousands separators in the app's language: 12,345 in English, 12 345 in Portuguese. */
export const formatNumber = (n: number): string => n.toLocaleString(dateLocale());
/** A number with exactly `digits` decimals in the app's language: 1.33 in English, 1,33 in Portuguese. */
export const formatFixed = (n: number, digits: number): string => n.toLocaleString(dateLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return r > 0 && m < 10 ? `${m}m ${String(r).padStart(2, '0')}s` : `${m}m`;
  return `${r}s`;
}

/** mm:ss or h:mm:ss, for times and paces. */
export function formatClock(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

export function formatPace(distanceKm: number, seconds: number, units?: Pick<UnitPrefs, 'distance'>): string | null {
  if (!distanceKm || !seconds) return null;
  return units?.distance === 'mi' ? `${formatClock((seconds / distanceKm) * KM_PER_MI)} /mi` : `${formatClock(seconds / distanceKm)} /km`;
}

const pt = getLocale() === 'pt';
const MONTHS = pt ? ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = pt ? ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Tue 10 Nov" from an ISO instant (device local time) or a YYYY-MM-DD date. */
export function formatDate(iso: string, withWeekday = true): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const year = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${withWeekday ? `${DAYS[d.getDay()]} ` : ''}${base}${year}`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return pt ? 'agora mesmo' : 'just now';
  if (minutes < 60) return pt ? `há ${minutes} min` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return pt ? `há ${hours} h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return pt ? `há ${days} d` : `${days}d ago`;
  return formatDate(iso, false);
}

export function daysUntil(localDate: string): number {
  const end = new Date(`${localDate}T23:59:59`).getTime();
  return Math.max(0, Math.ceil((end - Date.now()) / 86_400_000));
}

/** A raw assessment value in its natural form: times as clocks, others with their unit. */
export function formatAssessmentValue(value: number, unit: string, units?: Pick<UnitPrefs, 'weight' | 'distance'>): string {
  if (unit === 'kg' && units?.weight === 'lb') return `${Math.round((value / KG_PER_LB) * 10) / 10} lb`;
  if (unit === 'km' && units?.distance === 'mi') return `${Math.round((value / KM_PER_MI) * 100) / 100} mi`;
  switch (unit) {
    case 'rounds':
      // An AMRAP record: full rounds plus reps.
      return `${formatAmrap(value)} ${pt ? 'rondas' : 'rounds'}`;
    case 'sec':
      return value >= 60 ? formatClock(value) : `${Math.round(value * 100) / 100} s`;
    case 'kg':
      return `${Math.round(value * 10) / 10} kg`;
    case 'm':
      return `${formatNumber(Math.round(value))} m`;
    case 'km':
      return `${Math.round(value * 100) / 100} km`;
    case 'cm':
      return `${Math.round(value * 10) / 10} cm`;
    case 'reps':
      return `${Math.round(value)} ${pt ? 'rep.' : 'reps'}`;
    case 'bpm':
      return `${Math.round(value)} bpm`;
    case 'ms':
      return `${Math.round(value)} ms`;
    case 'rating':
      return `${value} / 10`;
    case 'w_per_kg':
      return `${Math.round(value * 100) / 100} W/kg`;
    case 'pct':
      return `${Math.round(value * 10) / 10}%`;
    case 'level':
      return `${pt ? 'Nível' : 'Level'} ${value}`;
    default:
      return String(Math.round(value * 1000) / 1000);
  }
}

export const titleCase = (s: string): string => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const sourceLabel: Record<string, string> = {
  manual: 'Logged by hand',
  live: 'Recorded with Ascensis',
  import: 'Imported file',
  apple_health: 'Apple Health',
  health_connect: 'Health Connect',
  wearable: 'Wearable',
  verified_competition: 'Verified result',
  standardized_test: 'Standardized test',
  wearable_import: 'Imported from device',
  workout_record: 'Workout record',
  manual_activity: 'Logged activity',
  self_reported: 'Self-reported',
};
// Shown as-is by some screens: give them the app's language up front.
if (pt) for (const key of Object.keys(sourceLabel)) sourceLabel[key] = translateLabel(sourceLabel[key]!);

/** "Jul 2026", the way a medal is dated. */
export function formatMonth(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Days until a test can usefully be repeated: 0 when it is due now, null when it was never taken. */
export function retestIn(latest: { measuredAt: string } | null, retestDays: number, now = Date.now()): number | null {
  if (!latest) return null;
  return Math.max(0, Math.ceil((Date.parse(latest.measuredAt) + retestDays * 86_400_000 - now) / 86_400_000));
}
