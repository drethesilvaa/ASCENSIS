import { hasOneRepMax, isWorkingSet } from '../config/exercises.js';
/**
 * Signature trophies: one per sport feat (first marathon, a 100 kg bench,
 * a hundred open mats), counted from what the athlete already logs. IDs
 * match docs/plan/reward-art.md section 3.2 and the art in
 * apps/mobile/assets/badges/signature/<ID>.webp.
 *
 * Every trophy is 0 XP: a backfill after an upgrade must never move a level.
 * Each is either a single medal (`sig_<ID>`) or a ladder of tiers
 * (`sig_<ID>_<tier>`, bronze to platinum).
 */
import { RIEGEL_RUN } from '../activities/derive.js';
import { estimateOneRepMax, getExercise } from '../config/exercises.js';
import { sportFamilyOf } from '../config/sportFamilies.js';
import { hybridSummary, type LiftSessionItem, type RunItem } from '../sports/hubs.js';
import type { ActivityRecord } from '../types.js';

export type SignatureMetric =
  | 'run_longest_km' | 'run_km' | 'run_5k_sec' | 'run_10k_sec'
  | 'walk_km' | 'foot_climb_m' | 'step_days_10k'
  | 'ride_longest_km' | 'ride_km' | 'ride_climb_m'
  | 'wheel_longest_km' | 'swim_longest_km' | 'swim_km' | 'row_km'
  | 'bench_kg' | 'squat_kg' | 'deadlift_kg' | 'total_kg' | 'tonnage_t'
  | 'pullups' | 'pushups' | 'plank_sec'
  | 'hybrid_combos' | 'benchmark_results' | 'wods'
  | 'mat_hours' | 'bjj_rolls' | 'bjj_subs' | 'open_mats' | 'competitions' | 'podium'
  | 'brick_sessions' | 'sports_practised'
  | `hours_${string}`;

export interface SignatureDef {
  /** Art file name and the stable part of the key. */
  id: string;
  /** Sport family the trophy belongs to (shelf in the sport hub); null for multi-sport ones. */
  sport: string | null;
  metric: SignatureMetric;
  /** True when a lower value is better (a time). */
  lower?: boolean;
  title: [en: string, pt: string];
  /** Thresholds, easiest first. One value: a single medal. */
  values: readonly number[];
  /** Description of one threshold, [en, pt]. */
  describe: (v: number) => [en: string, pt: string];
}

const km = (v: number) => (Number.isInteger(v) ? v.toLocaleString('en-US') : String(v));
const kmPt = (v: number) => (Number.isInteger(v) ? v.toLocaleString('en-US').replace(/,/g, ' ') : String(v).replace('.', ','));
const min = (sec: number) => sec / 60;

export const SIGNATURE_TIER_LABELS: readonly [en: string, pt: string][] = [['Bronze', 'Bronze'], ['Silver', 'Prata'], ['Gold', 'Ouro'], ['Platinum', 'Platina']];

/** Hours for the family hours ladders, bronze to platinum. */
const HOURS = [10, 50, 150, 400] as const;

export const SIGNATURE_DEFS: readonly SignatureDef[] = [
  { id: 'R1', sport: 'running', metric: 'run_longest_km', title: ['First 5K', 'Primeiros 5 km'], values: [5], describe: () => ['Ran 5 km in one run.', 'Correste 5 km numa só corrida.'] },
  { id: 'R2', sport: 'running', metric: 'run_longest_km', title: ['First 10K', 'Primeiros 10 km'], values: [10], describe: () => ['Ran 10 km in one run.', 'Correste 10 km numa só corrida.'] },
  { id: 'R3', sport: 'running', metric: 'run_longest_km', title: ['First Half Marathon', 'Primeira Meia Maratona'], values: [21.0975], describe: () => ['Ran a half marathon in one run.', 'Correste uma meia maratona numa só corrida.'] },
  { id: 'R4', sport: 'running', metric: 'run_longest_km', title: ['First Marathon', 'Primeira Maratona'], values: [42.195], describe: () => ['Ran a marathon in one run.', 'Correste uma maratona numa só corrida.'] },
  { id: 'R5', sport: 'running', metric: 'run_km', title: ['Road Miles', 'Quilómetros de Estrada'], values: [100, 500, 1000, 2500], describe: (v) => [`Ran ${km(v)} km in total.`, `Correste ${kmPt(v)} km no total.`] },
  { id: 'R6', sport: 'running', metric: 'run_5k_sec', lower: true, title: ['Quick Five', 'Cinco Rápidos'], values: [2100, 1800, 1500, 1200], describe: (v) => [`Ran 5 km in under ${min(v)} minutes.`, `Correste 5 km em menos de ${min(v)} minutos.`] },
  { id: 'R7', sport: 'running', metric: 'run_10k_sec', lower: true, title: ['Fast Ten', 'Dez Velozes'], values: [4200, 3600, 3000, 2400], describe: (v) => [`Ran 10 km in under ${min(v)} minutes.`, `Correste 10 km em menos de ${min(v)} minutos.`] },
  { id: 'W1', sport: 'walking_hiking', metric: 'walk_km', title: ['Long Walker', 'Grande Caminhante'], values: [100, 500, 1000, 2500], describe: (v) => [`Walked ${km(v)} km in total.`, `Caminhaste ${kmPt(v)} km no total.`] },
  { id: 'W2', sport: 'walking_hiking', metric: 'foot_climb_m', title: ['Everest on Foot', 'Everest a Pé'], values: [1000, 4000, 8849, 25000], describe: (v) => [`Climbed ${km(v)} m on foot, walking or running.`, `Subiste ${kmPt(v)} m a pé, a caminhar ou a correr.`] },
  { id: 'W3', sport: 'walking_hiking', metric: 'step_days_10k', title: ['Ten Thousand', 'Dez Mil'], values: [10, 50, 200, 500], describe: (v) => [`Walked 10,000 steps on ${v} days.`, `Deste 10 000 passos em ${v} dias.`] },
  { id: 'C1', sport: 'cycling', metric: 'ride_longest_km', title: ['Century', 'Centenário'], values: [50, 100, 160, 200], describe: (v) => [`Rode ${v} km outdoors in one ride.`, `Pedalaste ${v} km ao ar livre numa só volta.`] },
  { id: 'C2', sport: 'cycling', metric: 'ride_km', title: ['Long Haul', 'Longo Curso'], values: [500, 2000, 5000, 10000], describe: (v) => [`Rode ${km(v)} km in total.`, `Pedalaste ${kmPt(v)} km no total.`] },
  { id: 'C3', sport: 'cycling', metric: 'ride_climb_m', title: ['Climber', 'Trepador'], values: [1000, 8849, 25000, 50000], describe: (v) => [`Climbed ${km(v)} m on a bike or handcycle.`, `Subiste ${kmPt(v)} m de bicicleta ou handbike.`] },
  { id: 'A1', sport: 'wheelchair_racing', metric: 'wheel_longest_km', title: ['Road on Wheels', 'Estrada sobre Rodas'], values: [5, 10, 21.0975, 42.195], describe: (v) => [`Covered ${v === 21.0975 ? 'a half marathon' : v === 42.195 ? 'a marathon' : `${v} km`} in one push or ride.`, `Fizeste ${v === 21.0975 ? 'uma meia maratona' : v === 42.195 ? 'uma maratona' : `${v} km`} numa só saída de cadeira ou handbike.`] },
  { id: 'S1', sport: 'swimming', metric: 'swim_longest_km', title: ['Distance Swim', 'Nado de Fundo'], values: [1, 1.9, 3.8, 5], describe: (v) => [`Swam ${v} km in one swim.`, `Nadaste ${kmPt(v)} km numa só sessão.`] },
  { id: 'S2', sport: 'swimming', metric: 'swim_km', title: ['Lane Miles', 'Quilómetros de Pista'], values: [25, 100, 250, 500], describe: (v) => [`Swam ${v} km in total.`, `Nadaste ${v} km no total.`] },
  { id: 'O1', sport: 'rowing', metric: 'row_km', title: ['Metres Club', 'Clube dos Metros'], values: [100, 250, 500, 1000], describe: (v) => [`Rowed ${km(v)} km in total.`, `Remaste ${kmPt(v)} km no total.`] },
  { id: 'L1', sport: 'strength', metric: 'bench_kg', title: ['Bench', 'Supino'], values: [40, 60, 100, 140], describe: (v) => [`Benched an estimated ${v} kg one-rep max.`, `Chegaste a um máximo estimado de ${v} kg no supino.`] },
  { id: 'L2', sport: 'strength', metric: 'squat_kg', title: ['Squat', 'Agachamento'], values: [60, 100, 140, 180], describe: (v) => [`Squatted an estimated ${v} kg one-rep max.`, `Chegaste a um máximo estimado de ${v} kg no agachamento.`] },
  { id: 'L3', sport: 'strength', metric: 'deadlift_kg', title: ['Deadlift', 'Peso Morto'], values: [80, 140, 200, 250], describe: (v) => [`Deadlifted an estimated ${v} kg one-rep max.`, `Chegaste a um máximo estimado de ${v} kg no peso morto.`] },
  { id: 'L4', sport: 'strength', metric: 'total_kg', title: ['The Total', 'O Total'], values: [200, 300, 500, 700], describe: (v) => [`Squat, bench and deadlift add up to ${v} kg.`, `Agachamento, supino e peso morto somam ${v} kg.`] },
  { id: 'L5', sport: 'strength', metric: 'tonnage_t', title: ['Tonnage', 'Tonelagem'], values: [100, 500, 1000, 2500], describe: (v) => [`Moved ${km(v)} tonnes in working sets.`, `Moveste ${kmPt(v)} toneladas em séries de trabalho.`] },
  { id: 'L6', sport: 'strength', metric: 'pullups', title: ['Pull-up Bar', 'Barra Fixa'], values: [1, 5, 10, 20], describe: (v) => [v === 1 ? 'Did a pull-up.' : `Did ${v} pull-ups in one set.`, v === 1 ? 'Fizeste uma elevação.' : `Fizeste ${v} elevações numa série.`] },
  { id: 'L7', sport: 'strength', metric: 'pushups', title: ['Push-up', 'Flexões'], values: [10, 25, 40, 60], describe: (v) => [`Did ${v} push-ups in one set.`, `Fizeste ${v} flexões numa série.`] },
  { id: 'L8', sport: 'conditioning', metric: 'plank_sec', title: ['Hold the Line', 'Segura a Linha'], values: [60, 120, 180, 300], describe: (v) => [`Held a plank for ${min(v)} ${v === 60 ? 'minute' : 'minutes'}.`, `Aguentaste a prancha ${min(v)} ${v === 60 ? 'minuto' : 'minutos'}.`] },
  { id: 'H1', sport: null, metric: 'hybrid_combos', title: ['Both Worlds', 'Dois Mundos'], values: [1, 2, 3], describe: (v) => [v === 1 ? 'Reached a hybrid combo: a fast run and a big total in one month.' : `Reached ${v} hybrid combos.`, v === 1 ? 'Chegaste a um combo híbrido: uma corrida rápida e um grande total no mesmo mês.' : `Chegaste a ${v} combos híbridos.`] },
  { id: 'H2', sport: 'crossfit', metric: 'benchmark_results', title: ['Benchmarked', 'Referência'], values: [1, 3, 6, 10], describe: (v) => [v === 1 ? 'Recorded a benchmark result.' : `Recorded ${v} benchmark results.`, v === 1 ? 'Registaste um resultado de referência.' : `Registaste ${v} resultados de referência.`] },
  { id: 'H3', sport: 'crossfit', metric: 'wods', title: ['WOD Logbook', 'Diário de WODs'], values: [10, 50, 150, 400], describe: (v) => [`Logged ${v} WODs.`, `Registaste ${v} WODs.`] },
  { id: 'B1', sport: 'bjj', metric: 'mat_hours', title: ['Mat Hours', 'Horas de Tatami'], values: [10, 50, 250, 1000], describe: (v) => [`Spent ${km(v)} hours on the mat (jiu-jitsu, judo, wrestling).`, `Passaste ${kmPt(v)} horas no tatami (jiu-jitsu, judo, luta livre).`] },
  { id: 'B2', sport: 'bjj', metric: 'bjj_rolls', title: ['Rounds In', 'Rondas Feitas'], values: [100, 500, 1000, 2500], describe: (v) => [`Logged ${km(v)} rolls.`, `Registaste ${kmPt(v)} rolas.`] },
  { id: 'B3', sport: 'bjj', metric: 'bjj_subs', title: ['Toolbox', 'Caixa de Ferramentas'], values: [3, 6, 10, 15], describe: (v) => [`Finished ${v} different submissions.`, `Finalizaste com ${v} submissões diferentes.`] },
  { id: 'B4', sport: 'bjj', metric: 'open_mats', title: ['Open Mat', 'Open Mat'], values: [5, 25, 100, 250], describe: (v) => [`Went to ${v} open mats.`, `Foste a ${v} open mats.`] },
  { id: 'K1', sport: 'bjj', metric: 'competitions', title: ['First Competition', 'Primeira Competição'], values: [1], describe: () => ['Recorded a competition.', 'Registaste uma competição.'] },
  { id: 'K2', sport: 'bjj', metric: 'podium', title: ['Podium', 'Pódio'], values: [1, 2, 3], describe: (v) => [[`Won bronze at a competition.`, `Won silver at a competition.`, `Won gold at a competition.`][v - 1]!, [`Ganhaste bronze numa competição.`, `Ganhaste prata numa competição.`, `Ganhaste ouro numa competição.`][v - 1]!] },
  { id: 'X1', sport: null, metric: 'brick_sessions', title: ['Brick', 'Tijolo'], values: [1, 5, 15, 40], describe: (v) => [v === 1 ? 'Did a multi-sport session.' : `Did ${v} multi-sport sessions.`, v === 1 ? 'Fizeste uma sessão multidesporto.' : `Fizeste ${v} sessões multidesporto.`] },
  { id: 'X2', sport: null, metric: 'sports_practised', title: ['Explorer', 'Explorador'], values: [3, 5, 8, 12], describe: (v) => [`Practised ${v} different sports.`, `Praticaste ${v} desportos diferentes.`] },
  // Hours ladders for the sports with no feat of their own (engine 1.8.0).
  { id: 'T1', sport: 'football', metric: 'hours_football', title: ['Pitch Hours', 'Horas de Relvado'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing football.`, `Passaste ${kmPt(v)} horas a jogar futebol.`] },
  { id: 'T2', sport: 'basketball', metric: 'hours_basketball', title: ['Court Hours', 'Horas de Campo'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing basketball.`, `Passaste ${kmPt(v)} horas a jogar basquetebol.`] },
  { id: 'T3', sport: 'volleyball', metric: 'hours_volleyball', title: ['Net Hours', 'Horas de Rede'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing volleyball.`, `Passaste ${kmPt(v)} horas a jogar voleibol.`] },
  { id: 'T4', sport: 'rugby', metric: 'hours_rugby', title: ['Scrum Hours', 'Horas de Formação'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing rugby.`, `Passaste ${kmPt(v)} horas a jogar râguebi.`] },
  { id: 'T5', sport: 'handball', metric: 'hours_handball', title: ['Handball Hours', 'Horas de Andebol'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing handball.`, `Passaste ${kmPt(v)} horas a jogar andebol.`] },
  { id: 'T6', sport: 'wheelchair_basketball', metric: 'hours_wheelchair_basketball', title: ['Wheelchair Court Hours', 'Horas de Basquetebol em Cadeira de Rodas'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing wheelchair basketball.`, `Passaste ${kmPt(v)} horas a jogar basquetebol em cadeira de rodas.`] },
  { id: 'T7', sport: 'wheelchair_rugby', metric: 'hours_wheelchair_rugby', title: ['Wheelchair Rugby Hours', 'Horas de Râguebi em Cadeira de Rodas'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing wheelchair rugby.`, `Passaste ${kmPt(v)} horas a jogar râguebi em cadeira de rodas.`] },
  { id: 'T8', sport: 'sitting_volleyball', metric: 'hours_sitting_volleyball', title: ['Sitting Volleyball Hours', 'Horas de Voleibol Sentado'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing sitting volleyball.`, `Passaste ${kmPt(v)} horas a jogar voleibol sentado.`] },
  { id: 'T9', sport: 'boccia', metric: 'hours_boccia', title: ['Boccia Hours', 'Horas de Boccia'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing boccia.`, `Passaste ${kmPt(v)} horas a jogar boccia.`] },
  { id: 'P1', sport: 'tennis', metric: 'hours_tennis', title: ['Baseline Hours', 'Horas de Fundo de Campo'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing tennis.`, `Passaste ${kmPt(v)} horas a jogar ténis.`] },
  { id: 'P2', sport: 'padel', metric: 'hours_padel', title: ['Glass Wall Hours', 'Horas de Vidro'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours playing padel.`, `Passaste ${kmPt(v)} horas a jogar padel.`] },
  { id: 'M1', sport: 'karate', metric: 'hours_karate', title: ['Dojo Hours', 'Horas de Dojo'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours training karate.`, `Passaste ${kmPt(v)} horas a treinar karaté.`] },
  { id: 'M2', sport: 'striking', metric: 'hours_striking', title: ['Striking Hours', 'Horas de Combate'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours training striking arts.`, `Passaste ${kmPt(v)} horas a treinar artes de combate.`] },
  { id: 'G1', sport: 'climbing', metric: 'hours_climbing', title: ['Wall Hours', 'Horas de Parede'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours climbing.`, `Passaste ${kmPt(v)} horas a escalar.`] },
  { id: 'U1', sport: 'surfing', metric: 'hours_surfing', title: ['Lineup Hours', 'Horas no Pico'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours surfing.`, `Passaste ${kmPt(v)} horas a surfar.`] },
  { id: 'U2', sport: 'snow_sports', metric: 'hours_snow_sports', title: ['Snow Hours', 'Horas na Neve'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours on snow.`, `Passaste ${kmPt(v)} horas na neve.`] },
  { id: 'D1', sport: 'dance', metric: 'hours_dance', title: ['Floor Hours', 'Horas de Pista'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours dancing.`, `Passaste ${kmPt(v)} horas a dançar.`] },
  { id: 'Y1', sport: 'mobility_yoga', metric: 'hours_mobility_yoga', title: ['Mat Flow Hours', 'Horas de Tapete'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours on mobility and yoga.`, `Passaste ${kmPt(v)} horas em mobilidade e ioga.`] },
  { id: 'Q1', sport: 'seated_strength', metric: 'hours_seated_strength', title: ['Seated Strength Hours', 'Horas de Força Sentada'], values: HOURS, describe: (v) => [`Spent ${km(v)} hours training seated strength.`, `Passaste ${kmPt(v)} horas a treinar força sentada.`] },
];

/** One generated trophy: key, English text, pt-PT text and where it came from. */
export interface SignatureTrophy {
  key: string;
  id: string;
  /** 1–4, or 0 for a single medal. */
  tier: number;
  sport: string | null;
  metric: SignatureMetric;
  value: number;
  lower: boolean;
  title: string;
  description: string;
  titlePt: string;
  descriptionPt: string;
}

export const SIGNATURE_TROPHIES: readonly SignatureTrophy[] = SIGNATURE_DEFS.flatMap((d) =>
  d.values.map((value, i): SignatureTrophy => {
    const single = d.values.length === 1;
    const [en, pt] = d.describe(value);
    const [tierEn, tierPt] = SIGNATURE_TIER_LABELS[i]!;
    return {
      key: single ? `sig_${d.id}` : `sig_${d.id}_${i + 1}`,
      id: d.id,
      tier: single ? 0 : i + 1,
      sport: d.sport,
      metric: d.metric,
      value,
      lower: !!d.lower,
      title: single ? d.title[0] : `${d.title[0]}: ${tierEn}`,
      description: en,
      titlePt: single ? d.title[1] : `${d.title[1]}: ${tierPt}`,
      descriptionPt: pt,
    };
  }),
);

const SINGLE_RANK: Record<string, number> = { R1: 1, R2: 2, R3: 3, R4: 4, K1: 1 };
const rankOf = (t: SignatureTrophy) => (t.tier || SINGLE_RANK[t.id] || 1);
const BY_KEY = new Map(SIGNATURE_TROPHIES.map((t, i) => [t.key, { t, i }]));

/**
 * How much a trophy says, for ordering what a session earned: a signature
 * trophy by its tier (a single "first" wins a tie, being the bigger moment),
 * any other trophy below them all.
 */
export function trophyWeight(key: string): number {
  const e = BY_KEY.get(key);
  return e ? rankOf(e.t) * 2 + (e.t.tier === 0 ? 1 : 0) : 0;
}

/**
 * The signature trophy an athlete shows as their profile badge: the highest
 * tier earned (a marathon counts as platinum), ties to the later trophy in the
 * catalogue. Null when they hold none.
 */
export function bestSignatureTrophy(keys: Iterable<string>): string | null {
  let best: { t: SignatureTrophy; i: number } | null = null;
  for (const k of keys) {
    const e = BY_KEY.get(k);
    if (e && (!best || rankOf(e.t) > rankOf(best.t) || (rankOf(e.t) === rankOf(best.t) && e.i > best.i))) best = e;
  }
  return best?.t.key ?? null;
}

/** Inputs that are not sessions: they come from assessments and the hybrid hub. */
export interface SignatureExtras {
  /** Benchmark test results recorded (Cindy, Helen, 2 km row, burpees); named benchmark WODs are added by signatureMetrics. */
  benchmarkResults?: number;
}

/** The ladder a tiered trophy belongs to (`sig_R5`, `practice_running`), or null for a single trophy. */
export function trophyLadder(key: string): string | null {
  const m = /^(practice_[a-z_]+|sig_[A-Z][0-9])_[1-4]$/.exec(key);
  return m ? m[1]! : null;
}

/** Only the highest tier of each ladder, so a session that took two tiers at once shows the top one. Keeps order. */
export function topTiers<T extends { key: string }>(trophies: readonly T[]): T[] {
  const top = new Map<string, string>();
  for (const t of trophies) {
    const ladder = trophyLadder(t.key);
    if (ladder && (!top.has(ladder) || t.key > top.get(ladder)!)) top.set(ladder, t.key);
  }
  return trophies.filter((t) => { const ladder = trophyLadder(t.key); return !ladder || top.get(ladder) === t.key; });
}

/** Session types that are a WOD (H3), and whose benchmark name counts for H2. */
const WOD_TYPES = new Set(['wod', 'crossfit']);

/** The named benchmark workouts: a WOD logged under one of these names is a benchmark result (H2). */
export const BENCHMARK_WODS: readonly string[] = [
  'amanda', 'angie', 'annie', 'barbara', 'chelsea', 'cindy', 'diane', 'elizabeth', 'eva', 'fran', 'grace', 'helen', 'isabel',
  'jackie', 'karen', 'kelly', 'linda', 'lynne', 'mary', 'murph', 'nancy', 'nicole', 'dt', 'filthy fifty', 'fight gone bad',
];

/** Whether a WOD's name is a benchmark ("Fran", "fran rx", "Murph (vest)"). */
export function isBenchmarkWod(label: string | null | undefined): boolean {
  const name = (label ?? '').trim().toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return BENCHMARK_WODS.some((b) => name === b || name.startsWith(`${b} `));
}

/** Assessment keys that count as a benchmark result for H2. */
export const BENCHMARK_ASSESSMENTS: readonly string[] = ['crossfit_cindy_rounds', 'crossfit_helen_time', 'row_2k', 'burpees_5min'];

const STANDARD_RUNS = [5, 10, 21.0975, 42.195];
/** A distance within 1% of a standard one counts as it (a watch reading 4.97 km is a 5K), as personal records do. */
const snap = (d: number) => STANDARD_RUNS.find((s) => d < s && d >= s * 0.99) ?? d;
const MEDAL_RANK: Record<string, number> = { bronze: 1, silver: 2, gold: 3 };
const HOURS_FAMILIES = new Set(SIGNATURE_DEFS.filter((d) => d.metric.startsWith('hours_')).map((d) => d.sport!));
const MAT_TYPES = new Set(['bjj', 'judo', 'wrestling']);

/**
 * Every signature metric, from accepted sessions. Assisted sessions (e-bikes,
 * assisted machines) never count, and indoor rides have no real distance.
 */
export function signatureMetrics(activities: readonly ActivityRecord[], extras: SignatureExtras = {}): Partial<Record<SignatureMetric, number>> {
  const out: Partial<Record<SignatureMetric, number>> = {};
  const max = (k: SignatureMetric, v: number) => { if (v > (out[k] ?? 0)) out[k] = v; };
  const add = (k: SignatureMetric, v: number) => { if (v > 0) out[k] = (out[k] ?? 0) + v; };
  const best = (k: SignatureMetric, v: number) => { if (v > 0 && v < (out[k] ?? Infinity)) out[k] = v; };
  const lifts = new Map<string, number>();
  const stepDays = new Set<string>();
  const families = new Set<string>();
  const familySec = new Map<string, number>();
  const subs = new Set<string>();
  const groups = new Map<string, number>();
  const liftItems: LiftSessionItem[] = [];
  const runItems: RunItem[] = [];
  let tonnageKg = 0;
  let matSec = 0;
  let wods = 0;
  let benchmarkWods = 0;

  for (const a of activities) {
    if (a.validationStatus !== 'accepted') continue;
    const m = a.metrics ?? {};
    const family = sportFamilyOf(a.typeKey);
    if (family) { families.add(family); familySec.set(family, (familySec.get(family) ?? 0) + Math.max(0, a.durationSec)); }
    if (a.sessionGroupId) groups.set(a.sessionGroupId, (groups.get(a.sessionGroupId) ?? 0) + 1);
    if (a.typeKey === 'steps' && (m.steps ?? 0) >= 10000) stepDays.add(a.localDate);
    if (MAT_TYPES.has(a.typeKey)) matSec += Math.max(0, a.durationSec);
    if (WOD_TYPES.has(a.typeKey)) { wods += 1; if (isBenchmarkWod(m.label)) benchmarkWods += 1; }
    if (a.assisted) continue;

    const d = m.distanceKm && m.distanceKm > 0 ? m.distanceKm : 0;
    if (a.typeKey === 'running') runItems.push({ id: a.id, startedAt: a.startedAt, localDate: a.localDate, durationSec: a.durationSec, distanceKm: d || null });
    if (m.sets?.length) liftItems.push({ id: a.id, startedAt: a.startedAt, localDate: a.localDate, durationSec: a.durationSec, typeKey: a.typeKey, sets: m.sets.filter((x) => !x.fromWod).map((x) => ({ exerciseKey: x.exerciseKey, reps: x.reps, weightKg: x.weightKg, isWarmup: !!x.isWarmup, style: x.style })) });
    const climb = m.elevationGainM && m.elevationGainM > 0 ? m.elevationGainM : 0;
    switch (a.typeKey) {
      case 'running':
        add('run_km', d);
        add('foot_climb_m', climb);
        max('run_longest_km', snap(d));
        if (d >= 5 * 0.99 && a.durationSec > 0) best('run_5k_sec', a.durationSec * (5 / d) ** RIEGEL_RUN);
        if (d >= 10 * 0.99 && a.durationSec > 0) best('run_10k_sec', a.durationSec * (10 / d) ** RIEGEL_RUN);
        break;
      case 'walking':
        add('walk_km', d);
        add('foot_climb_m', climb);
        break;
      case 'cycling':
        add('ride_climb_m', climb);
        if (!a.indoor) { add('ride_km', d); max('ride_longest_km', d); }
        break;
      case 'handcycling':
        add('ride_climb_m', climb);
        if (!a.indoor) max('wheel_longest_km', snap(d));
        break;
      case 'wheelchair_racing':
        if (!a.indoor) max('wheel_longest_km', snap(d));
        break;
      case 'swimming':
      case 'para_swimming':
        add('swim_km', d);
        max('swim_longest_km', d);
        break;
      case 'rowing':
        add('row_km', d);
        break;
    }

    for (const s of m.sets ?? []) {
      if (!isWorkingSet(s)) continue;
      tonnageKg += Math.max(0, s.weightKg) * Math.max(0, s.reps);
      // Volume yes, a best no: these were not done as one set.
      if (s.fromWod) continue;
      if (s.exerciseKey === 'pull_up') max('pullups', s.reps);
      if (s.exerciseKey === 'push_up') max('pushups', s.reps);
      if (s.exerciseKey === 'plank') max('plank_sec', s.holdSec ?? 0);
      if (!hasOneRepMax(getExercise(s.exerciseKey))) continue;
      const e1rm = estimateOneRepMax(s.weightKg, s.reps);
      if (e1rm && e1rm > (lifts.get(s.exerciseKey) ?? 0)) lifts.set(s.exerciseKey, e1rm);
    }

    const bjj = m.bjj;
    if (bjj) {
      add('bjj_rolls', bjj.rolls?.length ?? 0);
      for (const r of bjj.rolls ?? []) for (const sub of r.subs ?? []) if (sub.trim()) subs.add(sub.trim().toLowerCase());
      if (bjj.kind === 'open_mat') add('open_mats', 1);
      if (bjj.kind === 'competition' || bjj.competition) add('competitions', 1);
      max('podium', MEDAL_RANK[bjj.competition?.medal ?? ''] ?? 0);
    }
  }

  const squat = lifts.get('back_squat') ?? 0;
  const bench = lifts.get('bench_press') ?? 0;
  const dead = lifts.get('deadlift') ?? 0;
  max('squat_kg', squat);
  max('bench_kg', bench);
  max('deadlift_kg', dead);
  if (squat && bench && dead) max('total_kg', squat + bench + dead);
  max('tonnage_t', tonnageKg / 1000);
  max('mat_hours', matSec / 3600);
  max('step_days_10k', stepDays.size);
  max('bjj_subs', subs.size);
  max('brick_sessions', [...groups.values()].filter((n) => n >= 2).length);
  max('sports_practised', families.size);
  for (const [f, sec] of familySec) if (HOURS_FAMILIES.has(f)) max(`hours_${f}`, sec / 3600);
  // Benchmark tests recorded plus WODs logged under a benchmark name.
  max('benchmark_results', (extras.benchmarkResults ?? 0) + benchmarkWods);
  max('wods', wods);
  if (runItems.length && liftItems.length) {
    // Without a bodyweight the hub keeps only the absolute combos: exactly the three H1 counts.
    const today = [...runItems, ...liftItems].reduce((t, x) => (x.localDate > t ? x.localDate : t), '');
    const hybrid = hybridSummary({ lifts: liftItems, runs: runItems, conditioning: [], strengthScore: null, enduranceScore: null, bodyweightKg: null, races: [], today });
    max('hybrid_combos', hybrid.milestones.filter((x) => x.reached).length);
  }
  return out;
}

/** pt-PT for every signature trophy title and description, keyed by the English text. */
export const PT_SIGNATURE: Record<string, string> = Object.fromEntries(
  SIGNATURE_TROPHIES.flatMap((t) => [[t.title, t.titlePt], [t.description, t.descriptionPt]]),
);

/** Trophy-room sections for sport trophies, in display order. Titles are English; pt-PT lives in i18n/pt.ts. */
export const SPORT_SECTIONS: readonly { key: string; title: string; families: readonly string[] }[] = [
  { key: 'endurance', title: 'Endurance', families: ['running', 'walking_hiking', 'cycling', 'swimming', 'rowing', 'wheelchair_racing', 'handcycling', 'para_swimming'] },
  { key: 'strength', title: 'Strength and conditioning', families: ['strength', 'conditioning', 'crossfit', 'seated_strength'] },
  { key: 'combat', title: 'Combat sports', families: ['bjj', 'judo', 'wrestling', 'karate', 'striking'] },
  { key: 'team', title: 'Team sports', families: ['football', 'rugby', 'basketball', 'volleyball', 'handball', 'wheelchair_basketball', 'wheelchair_rugby', 'sitting_volleyball', 'boccia'] },
  { key: 'racket', title: 'Racket sports', families: ['tennis', 'padel'] },
  { key: 'outdoor', title: 'Outdoor and board sports', families: ['climbing', 'surfing', 'snow_sports'] },
  { key: 'movement', title: 'Dance and mobility', families: ['dance', 'mobility_yoga'] },
  { key: 'multisport', title: 'Multi-sport', families: [] },
];

const SECTION_OF_FAMILY = new Map(SPORT_SECTIONS.flatMap((s) => s.families.map((f) => [f, s.key] as const)));
const SIG_SPORT = new Map(SIGNATURE_DEFS.map((d) => [d.id, d.sport]));

/** The sport section of a practice (`practice_<family>_<tier>`) or signature (`sig_<ID>…`) trophy, or null for any other key. */
export function sportSectionOf(key: string): string | null {
  const p = /^practice_([a-z_]+)_[1-4]$/.exec(key);
  if (p) return SECTION_OF_FAMILY.get(p[1]!) ?? 'multisport';
  const s = /^sig_([A-Z][0-9])(?:_[1-4])?$/.exec(key);
  if (!s || !SIG_SPORT.has(s[1]!)) return null;
  const sport = SIG_SPORT.get(s[1]!);
  return (sport && SECTION_OF_FAMILY.get(sport)) || 'multisport';
}
