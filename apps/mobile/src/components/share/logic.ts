import { isWorkingSet, setGround } from '@ascensis/engine';
/** The rules behind the share designs, kept free of React Native so they can be tested. */
import { getExercise, kgTo, kmTo, LIFTING_TYPES, metresTo, paceTo, type UnitPrefs, type WeightUnit } from '@ascensis/engine';

export type Stat = { label: string; value: string };
export type LastPart = { km: number; secPerKm: number };
/** Where a session happened, no finer than the town. */
export type Place = { town: string; area: string | null };

/**
 * The part kilometre after the last full split. The session's time includes any
 * stops and the splits do not, so it is only told when its pace is believable
 * beside the full kilometres.
 */
export function lastPartSplit(splits: number[] | null | undefined, distanceKm: number | null | undefined, durationSec: number | null | undefined): LastPart | null {
  if (!splits?.length || !distanceKm || !durationSec) return null;
  const km = distanceKm - splits.length;
  if (km < 0.05 || km >= 1) return null;
  const total = splits.reduce((a, b) => a + b, 0);
  const secPerKm = (durationSec - total) / km;
  const average = total / splits.length;
  return secPerKm >= average * 0.75 && secPerKm <= average * 1.35 ? { km, secPerKm } : null;
}

export type MapRegion = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
/** Where the route sits in a map image, as shares of its size: how wide and tall it may be, and where its middle goes (0 top, 1 bottom). */
export type MapFrame = { width: number; height: number; centerY: number };

/**
 * The area a map image must show so the route lands inside `frame`, leaving
 * the rest for the title and numbers. A very short route is not zoomed in past
 * about 400 m across, which would only show a rooftop.
 */
export function mapRegion(points: { latitude: number; longitude: number }[], size: { width: number; height: number }, frame: MapFrame): MapRegion | null {
  if (points.length < 2) return null;
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const south = Math.min(...lats), north = Math.max(...lats), west = Math.min(...lngs), east = Math.max(...lngs);
  const midLat = (south + north) / 2;
  const k = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
  // Degrees of latitude per point of the image.
  const scale = Math.max((north - south) / (frame.height * size.height), ((east - west) * k) / (frame.width * size.width), 0.0036 / Math.min(size.width, size.height));
  const latitudeDelta = scale * size.height;
  return { latitude: midLat + (frame.centerY - 0.5) * latitudeDelta, longitude: (west + east) / 2, latitudeDelta, longitudeDelta: (scale * size.width) / k };
}

/** A reverse-geocoded address, as far as the town sticker reads it. */
type Address = { city?: string | null; subregion?: string | null; region?: string | null; country?: string | null };

/**
 * The town and the wider area it is in. Districts, streets and postcodes are
 * left out on purpose: a shared image says which town, never which corner of it.
 */
export function placeOf(addresses: Address[]): Place | null {
  for (const a of addresses) {
    const town = a.city?.trim() || a.subregion?.trim();
    if (!town) continue;
    const area = [a.region, a.country].map((v) => v?.trim()).find((v) => v && v.toLowerCase() !== town.toLowerCase()) ?? null;
    return { town, area };
  }
  return null;
}

/** How each sport reads a distance over time. Sports not listed (team and racket sports, snow, surf) get no rate: a pace over a match says nothing. */
const RATES: Record<string, 'pace' | 'speed' | 'swim' | 'row'> = {
  running: 'pace', walking: 'pace', wheelchair_racing: 'pace',
  cycling: 'speed', handcycling: 'speed',
  swimming: 'swim', para_swimming: 'swim',
  rowing: 'row',
};

const clock = (seconds: number) => {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};
/** A row's time per 500 m, as the machine shows it: "2:00". */
export const rowSplit = (distanceKm: number, durationSec: number): string => clock(durationSec / (distanceKm * 2));
/** Whether a session screen has a pace or speed tile: the sports images give one, except swims, which read per 100. */
export const showsRate = (typeKey: string): boolean => !!RATES[typeKey] && RATES[typeKey] !== 'swim';
const fixed = (n: number, digits: number, locale: string) => n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** A session's distance and the rate that suits its sport, in the athlete's units: swims in metres or yards, rows in metres. */
export function distanceStats(typeKey: string, distanceKm: number | null | undefined, durationSec: number | null | undefined, units: UnitPrefs, locale: string): Stat[] {
  if (!distanceKm) return [];
  const rate = RATES[typeKey];
  const swum = metresTo(distanceKm * 1000, units.swim);
  // Rowers count metres whatever their other units are, as the machine does.
  const distance = rate === 'swim' ? `${Math.round(swum).toLocaleString(locale)} ${units.swim}`
    : rate === 'row' ? `${Math.round(distanceKm * 1000).toLocaleString(locale)} m`
    : `${fixed(kmTo(distanceKm, units.distance), 2, locale)} ${units.distance}`;
  const out: Stat[] = [{ label: 'Distance', value: distance }];
  if (!rate || !durationSec) return out;
  if (rate === 'speed') out.push({ label: 'Avg speed', value: `${fixed(kmTo(distanceKm, units.distance) / (durationSec / 3600), 1, locale)} ${units.distance === 'mi' ? 'mph' : 'km/h'}` });
  else if (rate === 'swim') out.push({ label: 'Pace', value: `${clock(durationSec / (swum / 100))} /100 ${units.swim}` });
  else if (rate === 'row') out.push({ label: 'Pace', value: `${rowSplit(distanceKm, durationSec)} /500 m` });
  else out.push({ label: 'Pace', value: `${clock(paceTo(durationSec / distanceKm, units.distance))} /${units.distance}` });
  return out;
}

/** Whether there is anything to put on an image: numbers, a route or a photo. */
export const canShare = (data: { stats: Stat[]; route?: string | null; photoId?: string | null }): boolean => data.stats.length > 0 || !!data.route || !!data.photoId;

/** A stat's name where a card gives it a narrow tile. */
export const tileLabel = (label: string): string => (label === 'Avg speed' ? 'Speed' : label === 'Avg power' ? 'Power' : label);

/** Letter size and spacing that keep a capitals label inside `room`: spacing goes first, then size. */
export function fitLabel(text: string, size: number, spacing: number, room: number): { size: number; spacing: number } {
  const ems = 0.66 * text.length;
  if (ems * size + spacing * text.length <= room) return { size, spacing };
  const tight = spacing * 0.3;
  return { size: Math.min(size, (room - tight * text.length) / ems), spacing: tight };
}

/**
 * The one number that sums up an exercise's sets. Rows, bikes and carries count the ground
 * covered (their `reps` is only a marker), then lifts their volume, holds their seconds.
 */
export function exerciseTotal(sets: { reps: number; weightKg: number; holdSec?: number | null; distanceM?: number | null; calories?: number | null }[]): { kind: 'metres' | 'calories' | 'volume' | 'seconds' | 'reps'; value: number } {
  const sum = (of: (set: (typeof sets)[number]) => number) => sets.reduce((n, set) => n + of(set), 0);
  const metres = sum((s) => s.distanceM ?? 0);
  if (metres) return { kind: 'metres', value: metres };
  const calories = sum((s) => s.calories ?? 0);
  if (calories) return { kind: 'calories', value: calories };
  const volume = sum((s) => (s.weightKg > 0 ? s.reps * s.weightKg : 0));
  if (volume) return { kind: 'volume', value: volume };
  const seconds = sum((s) => s.holdSec ?? 0);
  return seconds ? { kind: 'seconds', value: seconds } : { kind: 'reps', value: sum((s) => s.reps) };
}

export type LiftExercise = { exerciseKey: string; sets: { reps: number; weightKg: number; holdSec?: number | null; distanceM?: number | null; calories?: number | null }[] };
/** One exercise on a lift sheet. `top` is the best set; when the sets differ it is marked as such. */
export type LiftRow = { key: string; name: string; sets: number; top: string; varied: boolean };

/** Sessions whose image lists the exercises. */
export const hasLiftSheet = (typeKey: string): boolean => LIFTING_TYPES.includes(typeKey) || typeKey === 'core_training';

/** Working sets grouped by exercise, in logged order. */
export function groupSets(sets: (LiftExercise['sets'][number] & { exerciseKey: string; isWarmup?: boolean | null; style?: string | null })[]): LiftExercise[] {
  const out = new Map<string, LiftExercise['sets']>();
  for (const s of sets) {
    if (!isWorkingSet(s)) continue;
    const list = out.get(s.exerciseKey) ?? [];
    list.push({ reps: s.reps, weightKg: s.weightKg, holdSec: s.holdSec, ...(s.distanceM ? { distanceM: s.distanceM } : {}), ...(s.calories ? { calories: s.calories } : {}) });
    out.set(s.exerciseKey, list);
  }
  return [...out].map(([exerciseKey, list]) => ({ exerciseKey, sets: list }));
}

/** Each exercise as one line: its sets, and the best of them (heaviest, else most reps, else longest hold). */
export function liftRows(exercises: LiftExercise[], unit: WeightUnit, locale: string, showWeights: boolean): LiftRow[] {
  return exercises.filter((e) => e.sets.length > 0).map((e) => {
    const def = getExercise(e.exerciseKey);
    const weighed = (s: LiftExercise['sets'][number]) => (showWeights ? s.weightKg || 0 : 0);
    const best = [...e.sets].sort((a, b) => weighed(b) - weighed(a) || (b.holdSec ?? 0) - (a.holdSec ?? 0) || b.reps - a.reps)[0]!;
    const text = (s: LiftExercise['sets'][number]) => {
      const load = weighed(s) > 0 ? `${def?.mode === 'load' ? '' : '+'}${(Math.round(kgTo(s.weightKg, unit) * 10) / 10).toLocaleString(locale)} ${unit}` : null;
      if (s.holdSec) return load ? `${clock(s.holdSec)} · ${load}` : clock(s.holdSec);
      // Metres and calories say more than the single rep such a set is stored as.
      const ground = setGround(s);
      if (ground) return load ? `${ground} · ${load}` : ground;
      return load ? `${s.reps} × ${load}` : `${s.reps} reps`;
    };
    const varied = e.sets.some((s) => text(s) !== text(best));
    return { key: e.exerciseKey, name: def?.name ?? e.exerciseKey, sets: e.sets.length, top: text(best), varied };
  });
}

/** The lines that fit, and how many exercises are left over (never just one hidden behind "+1 more"). */
export function capRows<T>(rows: T[], max: number): { shown: T[]; hidden: number } {
  return rows.length <= max ? { shown: rows, hidden: 0 } : { shown: rows.slice(0, max - 1), hidden: rows.length - max + 1 };
}

/** A workout of the day: its own name, when it has one, and its movements in logged order. */
export type Wod = { name: string | null; movements: LiftExercise[] };
/** Sessions whose image is a board of movements. */
export const hasWodBoard = (typeKey: string): boolean => ['wod', 'crossfit', 'hiit'].includes(typeKey);

/** One movement as written on a whiteboard: the rep scheme, the movement, the load. */
export type WodRow = { key: string; name: string; scheme: string; load: string | null };

/** Schemes longer than this are given as a total instead. */
const SCHEME_MAX = 5;

export function wodRows(movements: LiftExercise[], unit: WeightUnit, locale: string, showWeights: boolean): WodRow[] {
  return movements.filter((e) => e.sets.length > 0).map((e) => {
    const def = getExercise(e.exerciseKey);
    const done = e.sets.map((s) => (s.holdSec ? clock(s.holdSec) : setGround(s) || String(s.reps)));
    const same = done.every((d) => d === done[0]);
    const total = e.sets.reduce((sum, s) => sum + (s.holdSec ?? s.reps), 0);
    const scheme = same
      ? done.length > 1 ? `${done.length} × ${done[0]}` : done[0]!
      : done.length <= SCHEME_MAX ? done.join(e.sets.some((s) => setGround(s)) ? ', ' : '-') : e.sets.some((s) => setGround(s)) ? setGround({ distanceM: e.sets.reduce((n, s) => n + (s.distanceM ?? 0), 0), calories: e.sets.reduce((n, s) => n + (s.calories ?? 0), 0) }) : e.sets.every((s) => s.holdSec) ? clock(total) : String(e.sets.reduce((sum, s) => sum + (s.holdSec ? 0 : s.reps), 0));
    const loads = showWeights ? e.sets.map((s) => s.weightKg || 0).filter((w) => w > 0) : [];
    const written = (kg: number) => (Math.round(kgTo(kg, unit) * 10) / 10).toLocaleString(locale);
    const [low, high] = [Math.min(...loads), Math.max(...loads)];
    const load = loads.length ? `${def?.mode === 'load' ? '' : '+'}${low === high ? written(low) : `${written(low)}–${written(high)}`} ${unit}` : null;
    return { key: e.exerciseKey, name: def?.name ?? e.exerciseKey, scheme, load };
  });
}

/** Whether any set on the image has a weight, so the switch is worth showing. */
export const hasWeights = (data: { lifts?: LiftExercise[] | null; wod?: Wod | null }): boolean =>
  [...(data.lifts ?? []), ...(data.wod?.movements ?? [])].some((e) => e.sets.some((s) => s.weightKg > 0));

/** The data an image is drawn from when weights are switched off: no loads on the lines and no volume. */
export function withWeights<T extends { stats: Stat[]; lifts?: LiftExercise[] | null; wod?: Wod | null; hideWeights?: boolean }>(data: T, on: boolean): T {
  return on || !hasWeights(data) ? data : { ...data, hideWeights: true, stats: data.stats.filter((s) => s.label !== 'Volume') };
}

/** The sticker designs, in the order the picker shows them. */
/** A record the session set, its value already written in the athlete's units. */
export type RecordLine = { label: string; value: string; /** The value is a load, so it follows the weights switch. */ weight: boolean };

/** A record's name as what was done and how it is measured: "Back squat" and "est. 1RM". */
export function recordName(label: string): { subject: string; measure: string | null } {
  const dot = label.indexOf(' · ');
  if (dot > 0) return { subject: label.slice(0, dot), measure: label.slice(dot + 3) };
  const match = /^(.+?) (est\. 1RM|max reps|longest hold)$/.exec(label);
  return match ? { subject: match[1]!, measure: match[2]! } : { subject: label, measure: null };
}

/** A record's value as a large number and its small unit. A load is left out with weights switched off. */
export function recordFigure(record: RecordLine, hideWeights = false): { value: string; unit: string } | null {
  if (record.weight && hideWeights) return null;
  const match = /^(-?\d[\d.,:]*(?:[\s\u00a0\u202f]\d{3})*)\s*(.*)$/.exec(record.value);
  return match ? { value: match[1]!, unit: match[2]! } : { value: record.value, unit: '' };
}

/** Fight sports logged with rounds, which lead their images. BJJ has its own designs. */
export const hasRoundTally = (typeKey: string): boolean => ['judo', 'wrestling', 'karate', 'martial_arts'].includes(typeKey);
/** Rounds drawn as tally marks; more than this would not fit and the number says it anyway. */
export const TALLY_MAX = 40;
/** The marks of a tally, five to a group: 12 rounds are 5, 5 and 2. */
export function tallyGroups(rounds: number): number[] {
  if (!(rounds > 0) || rounds > TALLY_MAX) return [];
  return Array.from({ length: Math.ceil(rounds / 5) }, (_, i) => Math.min(5, Math.floor(rounds) - i * 5));
}

export const STICKER_NAMES = {
  trophy: 'Trophy',
  legs: 'Legs',
  wod: 'Whiteboard',
  lifts: 'Lift sheet',
  splits: 'Splits',
  podium: 'Competition',
  tape: 'Roll tape',
  rounds: 'Round tally',
  record: 'Record',
  bold: 'Bold',
  sport: 'Name and sport',
  belt: 'Belt',
  technique: 'Technique',
  routeRow: 'Route and numbers',
  big: 'Big numbers',
  route: 'Route',
  row: 'One line',
  grid: 'Grid',
  stack: 'Column',
  capsules: 'Capsules',
  edge: 'Side',
  routeEdge: 'Route and side',
  routeTable: 'Route and table',
  table: 'Table',
  routeStack: 'Route behind',
  startTime: 'Start time',
  place: 'Town',
  receipt: 'Ticket',
  // Extra trophy designs come last: the session's own stickers lead.
  shelf: 'Trophy shelf',
  pick: 'One medal',
  versus: 'Head to head',
} as const;
export type StickerId = keyof typeof STICKER_NAMES;

type Shareable = { rivalry?: unknown | null; legs?: unknown[] | null; kind?: 'activity' | 'assessment' | 'trophy' | 'rivalry'; trophies?: unknown[] | null; shelf?: { trophies: unknown[] } | null; stats: Stat[]; route?: string | null; splits?: number[] | null; place?: Place | null; lifts?: LiftExercise[] | null; wod?: Wod | null; records?: RecordLine[] | null; typeKey?: string; bjj?: { strip: unknown[]; belt: unknown; technique: string | null; competition: unknown } | null };

/** Which designs a session has the data for. A design that would be empty or repeat another is left out. */
export function availableStickers(data: Shareable): StickerId[] {
  // A shelf needs two medals; the one-medal sticker needs a choice to make.
  const shelf = (data.shelf?.trophies.length ?? data.trophies?.length ?? 0) > 1;
  const choices = Math.max(data.shelf?.trophies.length ?? 0, data.trophies?.length ?? 0);
  // A trophy card has no session numbers: only the medal stickers.
  if (data.kind === 'trophy') return ['trophy', ...(shelf ? ['shelf' as const] : []), ...(choices > 1 ? ['pick' as const] : [])];
  // A rivalry card has the two athletes, not session numbers.
  if (data.kind === 'rivalry') return ['versus'];
  const n = data.stats.length;
  const route = !!data.route;
  const activity = data.kind !== 'assessment';
  const has: Record<StickerId, boolean> = {
    trophy: !!data.trophies?.length,
    shelf,
    pick: choices > 1,
    versus: !!data.rivalry,
    legs: (data.legs?.length ?? 0) > 1,
    // A board needs more than the time: a name, movements or rounds.
    wod: !!data.wod && (!!data.wod.name || data.wod.movements.length > 0 || data.stats.some((s) => s.label === 'Rounds')),
    lifts: !!data.lifts?.length,
    splits: !!data.splits?.length,
    podium: !!data.bjj?.competition,
    tape: !!data.bjj?.strip.length,
    rounds: !!data.typeKey && hasRoundTally(data.typeKey) && data.stats.some((s) => s.label === 'Rounds'),
    record: !!data.records?.length,
    bold: true,
    sport: activity && !!data.typeKey && n >= 1,
    belt: !!data.bjj?.belt,
    technique: !!data.bjj?.technique?.trim(),
    routeRow: route && n >= 1,
    big: n >= 2 || route,
    route,
    row: n >= 2,
    grid: n >= 4,
    stack: n >= 2,
    capsules: n >= 1,
    edge: n >= 2,
    routeEdge: route && n >= 2,
    routeTable: route && n >= 2,
    table: n >= 2,
    routeStack: route && n >= 2,
    startTime: activity,
    place: !!data.place,
    receipt: activity,
  };
  return (Object.keys(STICKER_NAMES) as StickerId[]).filter((id) => has[id]);
}

/** The data a sticker is drawn from: average heart rate joins the stats only when switched on. */
export function withHeartRate<T extends { stats: Stat[]; heartRate?: Stat | null }>(data: T, on: boolean): T {
  return on && data.heartRate ? { ...data, stats: [...data.stats, data.heartRate] } : data;
}

/** Numbers that say nothing about the session beyond how long it took. */
const TIME_ONLY = ['Time', 'Calories', 'Avg heart rate'];

/**
 * The design the sheet opens on: the session's own sheet or board when there is
 * one, else a record, and for a session that only has its time, its name and sport.
 */
export function defaultSticker(data: Shareable): StickerId {
  const has = availableStickers(data);
  // A brick opens on its legs (that design carries the trophy line too); otherwise
  // a trophy the session unlocked is the biggest news on it, so it leads.
  return (['versus', 'legs', 'trophy', 'splits', 'lifts', 'wod', 'podium', 'tape', 'rounds', 'record'] as const).find((id) => has.includes(id)) ?? (has.includes('sport') && data.stats.every((s) => TIME_ONLY.includes(s.label)) ? 'sport' : 'bold');
}
