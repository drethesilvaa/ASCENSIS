import { isWorkingSet } from '@ascensis/engine';
import { bjjSubmissionName, friendVisibleRoute, getActivityType, METRIC_UNITS, publicBjj, type PublicBjj, type UnitPrefs, type WeightUnit } from '@ascensis/engine';
import type { ActivityDetail, ActivityPhoto } from '@/api/types';
import { photoStats } from '@/components/game/ActivityPost';
import { MEDAL_NAMES } from '@/components/game/Bjj';
import { formatAssessmentValue } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { dateRange, groupRows, legClock, type GroupSession, type ShareLeg } from './group';
import { groupSets, hasLiftSheet, hasWodBoard, lastPartSplit, type LastPart, type LiftExercise, type Place, type RecordLine, type Wod } from './logic';

export type { GroupSession, ShareLeg } from './group';
/** What goes on a share card. Built from your own session only. */
export interface ShareCardData {
  /** `assessment`: a test result (R9); `typeKey` is then the test's key. `trophy`: one trophy on its own (`trophies[0]`). `rivalry`: a finished 1v1 (`rivalry`). */
  kind?: 'activity' | 'assessment' | 'trophy' | 'rivalry';
  typeKey: string;
  title: string;
  startedAt: string;
  stats: { label: string; value: string }[];
  photoId?: string | null;
  caption?: string | null;
  /** Encoded polyline with its ends trimmed (friendVisibleRoute), never the full route. */
  route?: string | null;
  xp?: number | null;
  /** One line of pride, e.g. "New record · 5 km". */
  highlight?: string | null;
  athlete?: { name: string; rank?: string | null } | null;
  /** Session length, for the big time numeral. */
  durationSec?: number | null;
  /** BJJ: counts, roll strip and belt (never a partner). */
  bjj?: PublicBjj | null;
  /** Moving time of each full kilometre (runs and walks with a GPS route, or entered by hand). */
  splits?: number[] | null;
  /** The part kilometre after the last full one, when its pace can be told from the session. */
  lastPart?: LastPart | null;
  /** The town of the route, looked up on the device while the share sheet is open. */
  place?: Place | null;
  /** Average heart rate, kept apart from `stats`: stickers add it only when the athlete switches it on. */
  heartRate?: { label: string; value: string } | null;
  /** Lifting sessions: working sets by exercise, for the lift sheet. */
  lifts?: LiftExercise[] | null;
  /** WODs and circuits: the name and movements, for the whiteboard. */
  wod?: Wod | null;
  /** Records this session set, for the record sticker. */
  records?: RecordLine[] | null;
  /** Trophies this session unlocked, or the one trophy of a trophy card. Painted medals where the app has art. */
  trophies?: ShareTrophy[] | null;
  /** The trophy's section in the trophy room (earned ones), for the shelf sticker: on a session, the trophies it unlocked. */
  shelf?: { title: string; trophies: ShareTrophy[]; /** How many the section holds; null when there is no fixed set (challenge medals). */ of: number | null } | null;
  /** A finished rivalry or test duel, for the head-to-head card and sticker. */
  rivalry?: ShareRivalry | null;
  /** Which trophy the one-medal sticker shows, as a key from `shelf` or `trophies`. */
  pick?: string | null;
  /** A brick session or a logged week: its sessions in order, each with its distance (when it has one) and time. */
  legs?: ShareLeg[] | null;
  /** What the legs make up: one brick session, or a week of separate ones. */
  group?: 'brick' | 'week' | null;
  /** The days a card covers, in place of `startedAt`'s one day (a week). */
  dateLabel?: string | null;
  weightUnit?: WeightUnit;
  /** Weights switched off on the share sheet (see withWeights). */
  hideWeights?: boolean;
}


/**
 * A finished 1v1 as a card draws it. Names, scores and the measure are already
 * in the app's language. Only what both athletes see on the rivalry screen.
 */
export interface ShareRivalry {
  outcome: 'won' | 'lost' | 'draw';
  /** A test duel (both take one test) rather than a rivalry over days. */
  duel: boolean;
  /** What was measured: the metric's or the test's name. */
  measure: string;
  days: number;
  me: { name: string; score: string; value: number };
  rival: { name: string; score: string; value: number };
  /** "won by 3 days", "finished level". */
  margin: string;
  xp: number;
  /** All meetings between the two, this one included. */
  record: { won: number; lost: number; drawn: number };
}

/** A trophy as a card draws it: the key finds its painted medal. */
/** A trophy on a share card. `medal` says what it is: an achievement (absent), a challenge medal or a progression badge. */
export interface ShareTrophy { key: string; title: string; description: string; category: string; icon: string; medal?: 'challenge' | 'profile' | 'class' }

/** The line over a shared medal: what kind of win it was. */
export function medalEyebrow(t: Pick<ShareTrophy, 'medal'>): string {
  return t.medal === 'challenge' ? 'Challenge completed' : t.medal === 'profile' || t.medal === 'class' ? 'Badge earned' : 'Trophy unlocked';
}

/**
 * A trophy's own card: the medal large, its name and what it took, dated the
 * day it was earned. `typeKey` is a placeholder (no sport) so the shared
 * helpers keep working.
 */
export function shareDataFromTrophy(t: ShareTrophy & { unlockedAt: string }, athlete?: ShareCardData['athlete'], shelf?: ShareCardData['shelf']): ShareCardData {
  return {
    kind: 'trophy',
    typeKey: 'trophy',
    title: t.title,
    startedAt: t.unlockedAt,
    stats: [],
    trophies: [{ key: t.key, title: t.title, description: t.description, category: t.category, icon: t.icon, ...(t.medal ? { medal: t.medal } : {}) }],
    athlete: athlete ?? null,
    shelf: shelf ?? null,
  };
}

/** The trophies the one-medal sticker can show: the section's, else the session's. */
export function trophyChoices(data: Pick<ShareCardData, 'shelf' | 'trophies'>): ShareTrophy[] {
  return data.shelf?.trophies.length ? data.shelf.trophies : data.trophies ?? [];
}

/** The line of pride for a session that unlocked trophies: the first, and how many more. */
function trophyHighlight(trophies: ShareTrophy[]): string | null {
  const [first, ...rest] = trophies;
  if (!first) return null;
  return `${tr('Trophy unlocked')} · ${trMaybe(first.title)}${rest.length ? ` ${tr('+{0} more', { 0: rest.length })}` : ''}`;
}

/** Never on a card: they describe the athlete's body, not the session. */
const PRIVATE_STATS = new Set(['Avg heart rate', 'Max heart rate', 'Effort']);
/** Every stat that may be shared; each design takes as many as it has room for. */
const publicStats = (stats: ShareCardData['stats']) => stats.filter((s) => !PRIVATE_STATS.has(s.label));
/** Energy the recording device measured, last among the numbers. Your own share only: friends are never sent it. */
const calorieStats = (kcal: number | null | undefined) => (kcal ? [{ label: 'Calories', value: `${Math.round(kcal)} kcal` }] : []);
/** The one body number an athlete may add to a sticker, by switching it on. */
const heartRateStat = (bpm: number | null | undefined) => (bpm ? { label: 'Avg heart rate', value: `${Math.round(bpm)} bpm` } : null);

/**
 * A test result's card (R9): the score leads, then the measured value; the
 * attribute it feeds and any age-graded score go on the highlight line. The
 * athlete's rank sits in the footer as on every card.
 */
export function shareDataFromAssessment(r: {
  typeKey: string; name: string; score: number; value: string; measuredAt: string; xp?: number | null;
  attribute?: string | null; ageGraded?: { gradedScore: number; bracket: { label: string } } | null;
}, athlete?: ShareCardData['athlete']): ShareCardData {
  const graded = r.ageGraded ? `${tr('Age-graded')} ${Math.round(r.ageGraded.gradedScore)} · ${r.ageGraded.bracket.label}` : null;
  return {
    kind: 'assessment',
    typeKey: r.typeKey,
    title: r.name,
    startedAt: r.measuredAt,
    stats: [{ label: 'Score', value: String(Math.round(r.score)) }, { label: 'Result', value: r.value }],
    xp: r.xp ?? null,
    highlight: [r.attribute ? trMaybe(r.attribute) : null, graded].filter(Boolean).join(' · ') || null,
    athlete: athlete ?? null,
  };
}

/** The baseline summary's card: its best three scores, the best leading. */
export function shareDataFromBaseline(results: { name: string; score: number }[], xp: number, at: string, athlete?: ShareCardData['athlete']): ShareCardData {
  const best = [...results].sort((a, b) => b.score - a.score).slice(0, 3);
  return {
    kind: 'assessment',
    typeKey: 'baseline',
    title: 'My baseline',
    startedAt: at,
    stats: best.map((r) => ({ label: r.name, value: String(Math.round(r.score)) })),
    xp,
    highlight: tr(`${results.length} tests`),
    athlete: athlete ?? null,
  };
}

/** BJJ: time, rolls and subs instead of the generic numbers. Never a partner. */
function bjjStats(stats: ShareCardData['stats'], bjj: PublicBjj): ShareCardData['stats'] {
  return [
    ...stats.filter((s) => s.label === 'Time'),
    ...(bjj.rolls ? [{ label: 'Rolls', value: String(bjj.rolls) }] : []),
    ...(bjj.rolls || bjj.subs ? [{ label: 'Subs', value: String(bjj.subs) }] : []),
  ];
}

/** BJJ's line of pride: the medal, or the favourite finish. */
function bjjHighlight(bjj: PublicBjj | null): string | null {
  if (bjj?.competition?.medal) return `${tr(MEDAL_NAMES[bjj.competition.medal])}${bjj.competition.event ? ` · ${bjj.competition.event}` : ''}`;
  return bjj?.favourite ? `${tr('Favourite finish')} · ${tr(bjjSubmissionName(bjj.favourite))}` : null;
}

/** The decimal mark of the app's language, as the lift sheet writes it: "178,8 kg". */
const localDecimal = (text: string) => text.replace(/(\d)\.(\d)/g, `$1${(1.5).toLocaleString(dateLocale()).charAt(1)}$2`);

/** What a lifting session or a WOD carries beyond its totals. */
function trainingData(typeKey: string, label: string | null | undefined, exercises: LiftExercise[] | undefined, units: UnitPrefs) {
  if (hasWodBoard(typeKey)) return { wod: { name: label?.trim() || null, movements: exercises ?? [] }, weightUnit: units.weight };
  return hasLiftSheet(typeKey) && exercises?.length ? { lifts: exercises, weightUnit: units.weight } : {};
}

/** The card from the activity screen, where the full session is known. */
export function shareDataFromDetail(a: ActivityDetail, athlete?: ShareCardData['athlete'], units: UnitPrefs = METRIC_UNITS): ShareCardData {
  const m = a.metrics ?? {};
  const sets = (a.sets ?? []).filter(isWorkingSet);
  const volume = sets.reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0);
  const stats = photoStats({
    typeKey: a.typeKey, startedAt: a.startedAt, localDate: a.localDate, durationSec: a.durationSec,
    stats: {
      distanceKm: m.distanceKm ?? null, elevationGainM: m.elevationGainM ?? null, avgPowerW: m.avgPowerW ?? null,
      steps: m.steps ?? null, rounds: m.rounds ?? null, rpe: null, label: m.label ?? null,
      avgHeartRate: null, maxHeartRate: null, sets: sets.length || null, volumeKg: volume || null,
    },
  }, units);
  const records = a.records.filter((r) => r.isRecord).map((r) => ({ label: r.label, value: localDecimal(formatAssessmentValue(r.value, r.unit, units)), weight: r.unit === 'kg' }));
  const record = records[0];
  const bjj = a.typeKey === 'bjj' ? publicBjj(m.bjj) : null;
  const trophies = a.trophies ?? [];
  return {
    typeKey: a.typeKey,
    title: m.label ?? getActivityType(a.typeKey)?.name ?? a.typeKey,
    startedAt: a.startedAt,
    stats: [...publicStats(bjj ? bjjStats(stats, bjj) : stats), ...calorieStats(m.caloriesKcal)],
    ...trainingData(a.typeKey, m.label, groupSets(a.sets ?? []), units),
    photoId: a.photos?.[0]?.id ?? null,
    caption: a.photos?.[0]?.caption ?? null,
    // Ends trimmed, as friends see it, on every card style: a shared route never points at a front door.
    route: friendVisibleRoute(a.route),
    records: records.length ? records : null,
    xp: a.xp ?? null,
    // A record says the most about the session; else a trophy it unlocked; else the BJJ line.
    highlight: record ? `${tr('New record')} · ${record.label}` : trophyHighlight(trophies) ?? bjjHighlight(bjj),
    trophies: trophies.length ? trophies : null,
    athlete,
    durationSec: a.durationSec,
    bjj,
    splits: m.splitsSecPerKm?.length ? m.splitsSecPerKm : null,
    lastPart: lastPartSplit(m.splitsSecPerKm, m.distanceKm, a.durationSec),
    heartRate: heartRateStat(m.avgHeartRate),
  };
}

/** The card from a photo on your profile. */
export function shareDataFromPhoto(photo: ActivityPhoto, athlete?: ShareCardData['athlete'], units: UnitPrefs = METRIC_UNITS): ShareCardData {
  const a = photo.activity;
  const bjj = a.bjj ?? null;
  const stats = photoStats(a, units);
  return {
    typeKey: a.typeKey,
    title: a.stats?.label ?? getActivityType(a.typeKey)?.name ?? a.typeKey,
    startedAt: a.startedAt,
    stats: publicStats(bjj ? bjjStats(stats, bjj) : stats),
    ...trainingData(a.typeKey, a.stats?.label, a.exercises, units),
    highlight: bjjHighlight(bjj),
    photoId: photo.photoId,
    caption: photo.caption,
    athlete,
    durationSec: a.durationSec ?? null,
    bjj,
    heartRate: heartRateStat(a.stats?.avgHeartRate),
  };
}

const fromDetail = (a: ActivityDetail): GroupSession => ({ typeKey: a.typeKey, startedAt: a.startedAt, durationSec: a.durationSec, distanceKm: a.metrics?.distanceKm, caloriesKcal: a.metrics?.caloriesKcal });

/**
 * A brick session's card: every leg in order, under the total time. The legs
 * are separate activities, so the records, trophies and XP are gathered from
 * all of them. No route or photo: one leg's would misdescribe the session.
 */
export function shareDataFromBrick(legs: ActivityDetail[], athlete?: ShareCardData['athlete'], units: UnitPrefs = METRIC_UNITS, sessionXp?: number): ShareCardData {
  const ordered = [...legs].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const rows = groupRows(ordered.map(fromDetail), { week: false, units, locale: dateLocale() });
  const records = ordered.flatMap((a) => a.records.filter((r) => r.isRecord).map((r) => ({ label: r.label, value: localDecimal(formatAssessmentValue(r.value, r.unit, units)), weight: r.unit === 'kg' })));
  const trophies = ordered.flatMap((a) => a.trophies ?? []);
  const xp = sessionXp ?? ordered.reduce((sum, a) => sum + (a.xp ?? 0), 0);
  return {
    typeKey: ordered[0]!.typeKey,
    title: 'Brick',
    group: 'brick',
    startedAt: ordered[0]!.startedAt,
    stats: [{ label: 'Time', value: legClock(rows.total) }, ...calorieStats(rows.kcal)],
    legs: rows.legs,
    records: records.length ? records : null,
    xp: xp || null,
    highlight: records[0] ? `${tr('New record')} · ${records[0].label}` : trophyHighlight(trophies),
    trophies: trophies.length ? trophies : null,
    athlete,
    durationSec: rows.total,
  };
}

/**
 * A logged week's card, built from what was just logged (no request per
 * session): every timed session in order under the week's total time, dated
 * with the days it covers. `trophies` are the ones the batch unlocked.
 */
export function shareDataFromWeek(sessions: GroupSession[], trophies: ShareTrophy[], athlete?: ShareCardData['athlete'], units: UnitPrefs = METRIC_UNITS, weekXp?: number): ShareCardData | null {
  const rows = groupRows(sessions, { week: true, units, locale: dateLocale() });
  const first = rows.ordered[0];
  const last = rows.ordered[rows.ordered.length - 1];
  // A week of meals or sleep has no timed session to list.
  if (!first || !last) return null;
  return {
    typeKey: last.typeKey,
    title: 'My week',
    group: 'week',
    startedAt: last.startedAt,
    dateLabel: dateRange(first.startedAt, last.startedAt, dateLocale()),
    stats: [{ label: 'Time', value: legClock(rows.total) }, ...calorieStats(rows.kcal)],
    legs: rows.legs,
    xp: weekXp || null,
    highlight: trophyHighlight(trophies),
    trophies: trophies.length ? trophies : null,
    athlete,
    durationSec: rows.total,
  };
}
