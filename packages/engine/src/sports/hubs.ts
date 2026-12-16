import { hasOneRepMax, isWorkingSet } from '../config/exercises.js';
/**
 * Sport hubs: everything a sport's logs add up to, in one view, the way
 * "Your game" does for Brazilian Jiu-Jitsu (bjj/bjj.ts). Each hub has the
 * athlete's own summary and a `public…` version for friends, built from it,
 * so the two always agree. Nothing here changes XP or scores.
 *
 * Privacy rule: bodyweight never leaves the athlete's own summary, and
 * neither does anything that reveals it (relative strength, bodyweight
 * milestones).
 */
import { RIEGEL_RUN, RUN_DISTANCES } from '../activities/derive.js';
import { estimateOneRepMax, getExercise } from '../config/exercises.js';

export type SportHubKey = 'bjj' | 'strength' | 'running' | 'hybrid' | 'crossfit';
export const SPORT_HUBS: readonly SportHubKey[] = ['bjj', 'strength', 'running', 'hybrid', 'crossfit'];

/** The hub a discipline opens, or null when it has none yet. */
export function hubForDiscipline(disciplineKey: string | null | undefined): SportHubKey | null {
  return (SPORT_HUBS as readonly string[]).includes(disciplineKey ?? '') ? (disciplineKey as SportHubKey) : null;
}

export interface HubMilestone {
  key: string;
  label: string;
  reached: boolean;
  reachedOn: string | null;
  /** 0–1 towards it; 1 once reached. */
  progress: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const monthOf = (localDate: string) => localDate.slice(0, 7);
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function lastMonths(today: string, n: number): string[] {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

/** Monday of the week a date falls in, YYYY-MM-DD. */
export function weekOf(localDate: string): string {
  const d = new Date(`${localDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function lastWeeks(today: string, n: number): string[] {
  const start = new Date(`${weekOf(today)}T00:00:00Z`);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() - i * 7);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

// ───────────────────────── Strength: "Your lifts" ─────────────────────────

export interface LiftSessionItem {
  id: string;
  startedAt: string;
  localDate: string;
  durationSec: number;
  typeKey: string;
  /** Machine- or band-assisted: never counts towards a lift's best. */
  assisted?: boolean;
  sets: { exerciseKey: string; reps: number; weightKg: number; isWarmup: boolean; style?: string | null }[];
}

/** Sessions that are lifting by type: the ones worth a nudge when they have no sets. */
export const LIFTING_TYPES: readonly string[] = ['strength_training', 'bodyweight_training', 'seated_strength'];
export const MAIN_LIFTS = ['back_squat', 'bench_press', 'deadlift'] as const;
const TRACKED_LIFTS: readonly string[] = [...MAIN_LIFTS, 'overhead_press'];

interface LiftMilestoneDef { key: string; label: string; kind: 'lift' | 'total' | 'ratio'; lift?: string; kg?: number; ratio?: number }

/** Easiest first. Ratio milestones need a bodyweight and stay private. */
const LIFT_MILESTONES: readonly LiftMilestoneDef[] = [
  { key: 'bench_60', label: '60 kg bench', kind: 'lift', lift: 'bench_press', kg: 60 },
  { key: 'squat_100', label: '100 kg squat', kind: 'lift', lift: 'back_squat', kg: 100 },
  { key: 'deadlift_140', label: '140 kg deadlift', kind: 'lift', lift: 'deadlift', kg: 140 },
  { key: 'bench_100', label: '100 kg bench', kind: 'lift', lift: 'bench_press', kg: 100 },
  { key: 'total_300', label: '300 kg total', kind: 'total', kg: 300 },
  { key: 'bench_bw', label: 'Bodyweight bench', kind: 'ratio', lift: 'bench_press', ratio: 1 },
  { key: 'squat_140', label: '140 kg squat', kind: 'lift', lift: 'back_squat', kg: 140 },
  { key: 'deadlift_200', label: '200 kg deadlift', kind: 'lift', lift: 'deadlift', kg: 200 },
  { key: 'squat_1_5bw', label: '1.5× bodyweight squat', kind: 'ratio', lift: 'back_squat', ratio: 1.5 },
  { key: 'deadlift_2bw', label: '2× bodyweight deadlift', kind: 'ratio', lift: 'deadlift', ratio: 2 },
  { key: 'total_500', label: '500 kg total', kind: 'total', kg: 500 },
  { key: 'bench_140', label: '140 kg bench', kind: 'lift', lift: 'bench_press', kg: 140 },
  { key: 'total_700', label: '700 kg total', kind: 'total', kg: 700 },
];

export interface StrengthSummary {
  sessions: number;
  /** Working sets only (warm-ups left out), all time. */
  tonnageKg: number;
  /** Best estimated 1RM of each main lift; `sum` only once all three have one. */
  total: { squat: number | null; bench: number | null; deadlift: number | null; sum: number | null };
  /** Total ÷ bodyweight. Yours only. */
  relative: number | null;
  bodyweightKg: number | null;
  /** The main lifts and the overhead press, with the best estimated 1RM of each of the last six months. */
  lifts: { key: string; name: string; best: number; bestOn: string; months: (number | null)[] }[];
  /** Six calendar months, oldest first. A PR beats a best you already had. */
  months: { month: string; sessions: number; tonnageKg: number; prs: number }[];
  thisMonth: { sessions: number; tonnageKg: number; prs: number };
  /** The lift that gained most on its previous best this month. */
  liftOfTheMonth: { key: string; name: string; gainKg: number; best: number } | null;
  milestones: HubMilestone[];
  /** Lifting sessions with no working sets logged, newest first, at most 5. */
  waitingForSets: { id: string; startedAt: string; durationSec: number }[];
}

interface LiftDay { localDate: string; best: Map<string, number>; tonnage: number; lifting: boolean; id: string; startedAt: string; durationSec: number; working: number }

function liftDays(items: readonly LiftSessionItem[]): LiftDay[] {
  return [...items].sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map((item) => {
    const best = new Map<string, number>();
    let tonnage = 0;
    let working = 0;
    for (const s of item.sets) {
      if (!isWorkingSet(s)) continue;
      working++;
      tonnage += Math.max(0, s.weightKg) * Math.max(0, s.reps);
      if (item.assisted || !hasOneRepMax(getExercise(s.exerciseKey))) continue;
      const e1rm = estimateOneRepMax(s.weightKg, s.reps);
      if (e1rm && e1rm > (best.get(s.exerciseKey) ?? 0)) best.set(s.exerciseKey, e1rm);
    }
    return { localDate: item.localDate, best, tonnage, lifting: LIFTING_TYPES.includes(item.typeKey), id: item.id, startedAt: item.startedAt, durationSec: item.durationSec, working };
  });
}

export function strengthSummary(items: readonly LiftSessionItem[], bodyweightKg: number | null, today: string): StrengthSummary {
  const days = liftDays(items);
  const months = lastMonths(today, 6);
  const thisMonthKey = monthOf(today);
  const running = new Map<string, number>();
  const bestOn = new Map<string, string>();
  const monthBest = new Map<string, Map<string, number>>();
  const monthStats = new Map<string, { sessions: number; tonnageKg: number; prs: number }>();
  /** Gain this month on the best held before the month began. */
  const beforeMonth = new Map<string, number>();
  const reachedOn = new Map<string, string>();
  const bw = bodyweightKg && bodyweightKg > 0 ? bodyweightKg : null;

  for (const day of days) {
    const month = monthOf(day.localDate);
    const stats = monthStats.get(month) ?? { sessions: 0, tonnageKg: 0, prs: 0 };
    if (day.lifting || day.working > 0) stats.sessions++;
    stats.tonnageKg += day.tonnage;
    for (const [key, e1rm] of day.best) {
      const prev = running.get(key);
      if (month === thisMonthKey && !beforeMonth.has(key)) beforeMonth.set(key, prev ?? 0);
      if (prev === undefined || e1rm > prev) {
        if (prev !== undefined) stats.prs++;
        running.set(key, e1rm);
        bestOn.set(key, day.localDate);
      }
      const mb = monthBest.get(month) ?? new Map<string, number>();
      mb.set(key, Math.max(mb.get(key) ?? 0, e1rm));
      monthBest.set(month, mb);
    }
    monthStats.set(month, stats);
    // Milestones are dated the first day the running bests clear them.
    const squat = running.get('back_squat');
    const bench = running.get('bench_press');
    const dead = running.get('deadlift');
    const sum = squat && bench && dead ? squat + bench + dead : null;
    for (const m of LIFT_MILESTONES) {
      if (reachedOn.has(m.key)) continue;
      const v = m.kind === 'total' ? sum : running.get(m.lift!) ?? null;
      const target = m.kind === 'ratio' ? (bw ? bw * m.ratio! : null) : m.kg!;
      if (v !== null && target !== null && v >= target) reachedOn.set(m.key, day.localDate);
    }
  }

  const squat = running.get('back_squat') ?? null;
  const bench = running.get('bench_press') ?? null;
  const deadlift = running.get('deadlift') ?? null;
  const sum = squat !== null && bench !== null && deadlift !== null ? squat + bench + deadlift : null;
  const valueFor = (m: LiftMilestoneDef) => (m.kind === 'total' ? sum ?? 0 : running.get(m.lift!) ?? 0);

  let liftOfTheMonth: StrengthSummary['liftOfTheMonth'] = null;
  for (const [key, before] of beforeMonth) {
    const now = running.get(key) ?? 0;
    const gain = before > 0 ? now - before : 0;
    if (gain > 0 && (!liftOfTheMonth || gain > liftOfTheMonth.gainKg)) liftOfTheMonth = { key, name: getExercise(key)?.name ?? key, gainKg: round1(gain), best: round1(now) };
  }

  const tm = monthStats.get(thisMonthKey);
  return {
    sessions: days.filter((d) => d.lifting || d.working > 0).length,
    tonnageKg: Math.round(days.reduce((n, d) => n + d.tonnage, 0)),
    total: { squat: squat && round1(squat), bench: bench && round1(bench), deadlift: deadlift && round1(deadlift), sum: sum && round1(sum) },
    relative: sum !== null && bw ? Math.round((sum / bw) * 100) / 100 : null,
    bodyweightKg: bw,
    lifts: TRACKED_LIFTS.filter((key) => running.has(key)).map((key) => ({
      key,
      name: getExercise(key)?.name ?? key,
      best: round1(running.get(key)!),
      bestOn: bestOn.get(key)!,
      months: months.map((month) => {
        const v = monthBest.get(month)?.get(key);
        return v ? round1(v) : null;
      }),
    })),
    months: months.map((month) => {
      const s = monthStats.get(month);
      return { month, sessions: s?.sessions ?? 0, tonnageKg: Math.round(s?.tonnageKg ?? 0), prs: s?.prs ?? 0 };
    }),
    thisMonth: { sessions: tm?.sessions ?? 0, tonnageKg: Math.round(tm?.tonnageKg ?? 0), prs: tm?.prs ?? 0 },
    liftOfTheMonth,
    milestones: LIFT_MILESTONES.filter((m) => m.kind !== 'ratio' || bw).map((m) => {
      const target = m.kind === 'ratio' ? bw! * m.ratio! : m.kg!;
      const on = reachedOn.get(m.key) ?? null;
      return { key: m.key, label: m.label, reached: on !== null, reachedOn: on, progress: on ? 1 : clamp01(valueFor(m) / target) };
    }),
    waitingForSets: [...days].reverse().filter((d) => d.lifting && d.working === 0).slice(0, 5).map((d) => ({ id: d.id, startedAt: d.startedAt, durationSec: d.durationSec })),
  };
}

export interface PublicStrength {
  sessions: number;
  total: StrengthSummary['total'];
  lifts: { key: string; name: string; best: number }[];
  thisMonth: { sessions: number; prs: number };
  liftOfTheMonth: StrengthSummary['liftOfTheMonth'];
  /** Reached milestones only, and never a bodyweight one. */
  milestones: { key: string; label: string; reachedOn: string }[];
}

const RATIO_KEYS = new Set(LIFT_MILESTONES.filter((m) => m.kind === 'ratio').map((m) => m.key));

export function publicStrength(s: StrengthSummary): PublicStrength {
  return {
    sessions: s.sessions,
    total: { ...s.total },
    lifts: s.lifts.map(({ key, name, best }) => ({ key, name, best })),
    thisMonth: { sessions: s.thisMonth.sessions, prs: s.thisMonth.prs },
    liftOfTheMonth: s.liftOfTheMonth,
    milestones: s.milestones.filter((m) => m.reached && !RATIO_KEYS.has(m.key)).map((m) => ({ key: m.key, label: m.label, reachedOn: m.reachedOn! })),
  };
}

// ───────────────────────── Running: "Your running" ─────────────────────────

export interface RunItem {
  id: string;
  startedAt: string;
  localDate: string;
  durationSec: number;
  distanceKm: number | null;
  /** Optional physiological/context metrics used only for the athlete's own trends. */
  avgHeartRate?: number | null;
  elevationGainM?: number | null;
}

interface RunMilestoneDef { key: string; label: string; kind: 'distance' | 'time' | 'volume'; km: number; sec?: number }

const RUN_MILESTONES: readonly RunMilestoneDef[] = [
  { key: 'first_5k', label: 'First 5 km', kind: 'distance', km: 5 },
  { key: 'km_100', label: '100 km run', kind: 'volume', km: 100 },
  { key: 'first_10k', label: 'First 10 km', kind: 'distance', km: 10 },
  { key: 'sub30_5k', label: '5 km under 30 min', kind: 'time', km: 5, sec: 1800 },
  { key: 'sub25_5k', label: '5 km under 25 min', kind: 'time', km: 5, sec: 1500 },
  { key: 'first_half', label: 'First half marathon', kind: 'distance', km: 21.0975 },
  { key: 'sub50_10k', label: '10 km under 50 min', kind: 'time', km: 10, sec: 3000 },
  { key: 'km_500', label: '500 km run', kind: 'volume', km: 500 },
  { key: 'sub20_5k', label: '5 km under 20 min', kind: 'time', km: 5, sec: 1200 },
  { key: 'first_marathon', label: 'First marathon', kind: 'distance', km: 42.195 },
  { key: 'km_1000', label: '1,000 km run', kind: 'volume', km: 1000 },
];

/** Best time a run gives for each standard distance it fully covers (Riegel, converted down only), as `derive` does. */
function runTimes(r: RunItem): Map<string, number> {
  const out = new Map<string, number>();
  const km = r.distanceKm ?? 0;
  if (km <= 0 || r.durationSec <= 0) return out;
  for (const d of RUN_DISTANCES) {
    if (km >= d.km * 0.99) out.set(d.recordKey, r.durationSec * (d.km / km) ** RIEGEL_RUN);
  }
  return out;
}

const recordKeyFor = (km: number) => RUN_DISTANCES.find((d) => Math.abs(d.km - km) < 0.01)?.recordKey ?? '';

export interface RunningSummary {
  runs: number;
  km: number;
  hours: number;
  thisMonth: { runs: number; km: number };
  months: { month: string; runs: number; km: number }[];
  /** Eight rolling training weeks, oldest first. */
  weeks: { week: string; runs: number; km: number; durationSec: number; paceSecPerKm: number | null }[];
  /** Weighted average pace across runs that have a distance. */
  averagePaceSecPerKm: number | null;
  /** Recent runs, newest first; enough to make the hub a useful run history. */
  recent: RunItem[];
  /** Best time for each standard distance covered, fastest first per distance. */
  bests: { key: string; label: string; sec: number; on: string }[];
  longest: { km: number; on: string } | null;
  /** The longest run this calendar month. */
  runOfTheMonth: { km: number; durationSec: number; on: string } | null;
  milestones: HubMilestone[];
  /** Runs logged without a distance, newest first, at most 5. */
  waitingForDistance: { id: string; startedAt: string; durationSec: number }[];
}

export function runningSummary(items: readonly RunItem[], today: string): RunningSummary {
  const runs = [...items].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const bests = new Map<string, { sec: number; on: string }>();
  const reachedOn = new Map<string, string>();
  let km = 0;
  let longest: RunningSummary['longest'] = null;
  for (const r of runs) {
    const d = r.distanceKm ?? 0;
    km += d;
    if (d > 0 && (!longest || d > longest.km)) longest = { km: Math.round(d * 100) / 100, on: r.localDate };
    for (const [key, sec] of runTimes(r)) {
      const b = bests.get(key);
      if (!b || sec < b.sec) bests.set(key, { sec, on: r.localDate });
    }
    for (const m of RUN_MILESTONES) {
      if (reachedOn.has(m.key)) continue;
      const hit = m.kind === 'volume' ? km >= m.km : m.kind === 'distance' ? d >= m.km * 0.99 : (bests.get(recordKeyFor(m.km))?.sec ?? Infinity) < m.sec!;
      if (hit) reachedOn.set(m.key, r.localDate);
    }
  }
  const months = lastMonths(today, 6).map((month) => {
    const inMonth = runs.filter((r) => monthOf(r.localDate) === month);
    return { month, runs: inMonth.length, km: round1(inMonth.reduce((n, r) => n + (r.distanceKm ?? 0), 0)) };
  });
  const weeks = lastWeeks(today, 8).map((week) => {
    const inWeek = runs.filter((r) => weekOf(r.localDate) === week);
    const weekKm = inWeek.reduce((n, r) => n + (r.distanceKm ?? 0), 0);
    const durationSec = inWeek.reduce((n, r) => n + r.durationSec, 0);
    return { week, runs: inWeek.length, km: round1(weekKm), durationSec, paceSecPerKm: weekKm > 0 ? Math.round(durationSec / weekKm) : null };
  });
  const measured = runs.filter((r) => (r.distanceKm ?? 0) > 0);
  const measuredKm = measured.reduce((n, r) => n + (r.distanceKm ?? 0), 0);
  const measuredSeconds = measured.reduce((n, r) => n + r.durationSec, 0);
  const thisMonth = runs.filter((r) => monthOf(r.localDate) === monthOf(today));
  const top = thisMonth.filter((r) => (r.distanceKm ?? 0) > 0).sort((a, b) => (b.distanceKm ?? 0) - (a.distanceKm ?? 0))[0];
  const progressOf = (m: RunMilestoneDef) => {
    if (m.kind === 'volume') return clamp01(km / m.km);
    if (m.kind === 'distance') return clamp01((longest?.km ?? 0) / m.km);
    const b = bests.get(recordKeyFor(m.km));
    return b ? clamp01(m.sec! / b.sec) : 0;
  };
  return {
    runs: runs.length,
    km: round1(km),
    hours: round1(runs.reduce((n, r) => n + r.durationSec, 0) / 3600),
    thisMonth: { runs: thisMonth.length, km: round1(thisMonth.reduce((n, r) => n + (r.distanceKm ?? 0), 0)) },
    weeks,
    averagePaceSecPerKm: measuredKm > 0 ? Math.round(measuredSeconds / measuredKm) : null,
    recent: [...runs].reverse().slice(0, 8),
    months,
    bests: RUN_DISTANCES.filter((d) => bests.has(d.recordKey)).map((d) => ({ key: d.recordKey, label: d.label, sec: Math.round(bests.get(d.recordKey)!.sec), on: bests.get(d.recordKey)!.on })),
    longest,
    runOfTheMonth: top ? { km: Math.round((top.distanceKm ?? 0) * 100) / 100, durationSec: top.durationSec, on: top.localDate } : null,
    milestones: RUN_MILESTONES.map((m) => {
      const on = reachedOn.get(m.key) ?? null;
      return { key: m.key, label: m.label, reached: on !== null, reachedOn: on, progress: on ? 1 : progressOf(m) };
    }),
    waitingForDistance: [...runs].reverse().filter((r) => !(r.distanceKm && r.distanceKm > 0)).slice(0, 5).map((r) => ({ id: r.id, startedAt: r.startedAt, durationSec: r.durationSec })),
  };
}

export interface PublicRunning {
  runs: number;
  km: number;
  thisMonth: { runs: number; km: number };
  bests: RunningSummary['bests'];
  longest: RunningSummary['longest'];
  milestones: { key: string; label: string; reachedOn: string }[];
}

export function publicRunning(s: RunningSummary): PublicRunning {
  return {
    runs: s.runs,
    km: s.km,
    thisMonth: { ...s.thisMonth },
    bests: s.bests.map((b) => ({ ...b })),
    longest: s.longest,
    milestones: s.milestones.filter((m) => m.reached).map((m) => ({ key: m.key, label: m.label, reachedOn: m.reachedOn! })),
  };
}

// ───────────────────────── Hybrid: engine and strength ─────────────────────────

/** WODs, HIIT and core work: the conditioning between the runs and the lifts. */
export const CONDITIONING_TYPES: readonly string[] = ['wod', 'hiit', 'core_training'];

export interface HybridRace { label: string; event: string | null; result: string | null; on: string }

export interface HybridInput {
  lifts: readonly LiftSessionItem[];
  runs: readonly RunItem[];
  conditioning: readonly { localDate: string }[];
  /** Attribute scores, 0–100, when assessed. */
  strengthScore: number | null;
  enduranceScore: number | null;
  bodyweightKg: number | null;
  /** Competition and event milestones (Hyrox, races). */
  races: readonly HybridRace[];
  today: string;
}

interface ComboDef { key: string; label: string; runKm: number; runSec: number; lift: 'deadlift' | 'total'; kg?: number; ratio?: number }

/** Both halves in the same calendar month. Bodyweight ones only with a bodyweight, and they stay private. */
const COMBOS: readonly ComboDef[] = [
  { key: 'combo_30_300', label: '5 km under 30 min and a 300 kg total', runKm: 5, runSec: 1800, lift: 'total', kg: 300 },
  { key: 'combo_25_2bw', label: '5 km under 25 min and a 2× bodyweight deadlift', runKm: 5, runSec: 1500, lift: 'deadlift', ratio: 2 },
  { key: 'combo_50_400', label: '10 km under 50 min and a 400 kg total', runKm: 10, runSec: 3000, lift: 'total', kg: 400 },
  { key: 'combo_20_500', label: '5 km under 20 min and a 500 kg total', runKm: 5, runSec: 1200, lift: 'total', kg: 500 },
];

export interface HybridSummary {
  /** Strength against endurance on the attribute scale. `behind` once one trails by 10 or more. */
  balance: { strength: number | null; endurance: number | null; behind: 'strength' | 'endurance' | null };
  /** Eight weeks, oldest first (week = its Monday). */
  weeks: { week: string; runKm: number; runs: number; liftSessions: number; conditioning: number }[];
  thisMonth: { runs: number; km: number; liftSessions: number; conditioning: number };
  /** Over the last four weeks, a side that got under a fifth of the run and lift sessions. */
  crowdedOut: 'lifting' | 'running' | null;
  milestones: HubMilestone[];
  races: HybridRace[];
}

export function hybridSummary(input: HybridInput): HybridSummary {
  const { today } = input;
  const days = liftDays(input.lifts);
  const liftSession = (d: LiftDay) => d.lifting || d.working > 0;
  const weeks = lastWeeks(today, 8).map((week) => {
    const runs = input.runs.filter((r) => weekOf(r.localDate) === week);
    return {
      week,
      runKm: round1(runs.reduce((n, r) => n + (r.distanceKm ?? 0), 0)),
      runs: runs.length,
      liftSessions: days.filter((d) => liftSession(d) && weekOf(d.localDate) === week).length,
      conditioning: input.conditioning.filter((c) => weekOf(c.localDate) === week).length,
    };
  });
  const recent = weeks.slice(-4);
  const runCount = recent.reduce((n, w) => n + w.runs, 0);
  const liftCount = recent.reduce((n, w) => n + w.liftSessions, 0);
  const both = runCount + liftCount;
  const crowdedOut = both >= 4 ? (liftCount / both < 0.2 ? 'lifting' : runCount / both < 0.2 ? 'running' : null) : null;

  const s = input.strengthScore;
  const e = input.enduranceScore;
  const behind = s !== null && e !== null && Math.abs(s - e) >= 10 ? (s < e ? 'strength' : 'endurance') : null;

  // Month by month: the best run time per distance and the best lifts, for the combos.
  const runBest = new Map<string, Map<string, number>>();
  for (const r of input.runs) {
    const month = monthOf(r.localDate);
    const m = runBest.get(month) ?? new Map<string, number>();
    for (const [key, sec] of runTimes(r)) m.set(key, Math.min(m.get(key) ?? Infinity, sec));
    runBest.set(month, m);
  }
  const liftBest = new Map<string, Map<string, number>>();
  for (const d of days) {
    const month = monthOf(d.localDate);
    const m = liftBest.get(month) ?? new Map<string, number>();
    for (const [key, v] of d.best) m.set(key, Math.max(m.get(key) ?? 0, v));
    liftBest.set(month, m);
  }
  const bw = input.bodyweightKg && input.bodyweightKg > 0 ? input.bodyweightKg : null;
  const monthsSeen = [...new Set([...runBest.keys(), ...liftBest.keys()])].sort();
  const milestones = COMBOS.filter((c) => !c.ratio || bw).map((c): HubMilestone => {
    const target = c.ratio ? bw! * c.ratio : c.kg!;
    let reachedOn: string | null = null;
    let progress = 0;
    for (const month of monthsSeen) {
      const runSec = runBest.get(month)?.get(recordKeyFor(c.runKm));
      const lifts = liftBest.get(month);
      const liftValue = c.lift === 'deadlift'
        ? lifts?.get('deadlift') ?? 0
        : (lifts?.get('back_squat') ?? 0) && (lifts?.get('bench_press') ?? 0) && (lifts?.get('deadlift') ?? 0)
          ? lifts!.get('back_squat')! + lifts!.get('bench_press')! + lifts!.get('deadlift')!
          : 0;
      const runPart = runSec ? clamp01(c.runSec / runSec) : 0;
      const liftPart = clamp01(liftValue / target);
      progress = Math.max(progress, Math.min(runPart, liftPart));
      if (runSec !== undefined && runSec < c.runSec && liftValue >= target) {
        reachedOn = `${month}-01`;
        break;
      }
    }
    return { key: c.key, label: c.label, reached: reachedOn !== null, reachedOn, progress: reachedOn ? 1 : progress };
  });

  const monthKey = monthOf(today);
  const runsThisMonth = input.runs.filter((r) => monthOf(r.localDate) === monthKey);
  return {
    balance: { strength: s, endurance: e, behind },
    weeks,
    thisMonth: {
      runs: runsThisMonth.length,
      km: round1(runsThisMonth.reduce((n, r) => n + (r.distanceKm ?? 0), 0)),
      liftSessions: days.filter((d) => liftSession(d) && monthOf(d.localDate) === monthKey).length,
      conditioning: input.conditioning.filter((c) => monthOf(c.localDate) === monthKey).length,
    },
    crowdedOut,
    milestones,
    races: [...input.races].sort((a, b) => b.on.localeCompare(a.on)).slice(0, 10),
  };
}

export interface PublicHybrid {
  balance: HybridSummary['balance'];
  thisMonth: HybridSummary['thisMonth'];
  milestones: { key: string; label: string; reachedOn: string }[];
  races: HybridRace[];
}

const BW_COMBOS = new Set(COMBOS.filter((c) => c.ratio).map((c) => c.key));

export function publicHybrid(s: HybridSummary): PublicHybrid {
  return {
    balance: { ...s.balance },
    thisMonth: { ...s.thisMonth },
    milestones: s.milestones.filter((m) => m.reached && !BW_COMBOS.has(m.key)).map((m) => ({ key: m.key, label: m.label, reachedOn: m.reachedOn! })),
    races: s.races.map((r) => ({ ...r })),
  };
}
