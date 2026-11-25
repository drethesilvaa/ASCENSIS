/**
 * Brazilian Jiu-Jitsu session details: the rolls of a class or open mat
 * (partner, the submissions you hit and the ones that caught you), gi or
 * no-gi, the technique of the day and competition matches. Stored on the
 * activity as `metrics.bjj`; nothing here changes XP.
 *
 * Etiquette rule: who tapped whom is the athlete's own journal. Anything
 * shown to other people (`publicBjj`) carries counts only, never a partner.
 */

export type BjjArea = 'neck' | 'shoulder' | 'elbow' | 'wrist' | 'knee' | 'ankle';
export type BjjGi = 'gi' | 'nogi';
export type BjjKind = 'class' | 'open_mat' | 'drilling' | 'competition';
export type BjjMedal = 'gold' | 'silver' | 'bronze';
export type BjjMatchMethod = 'submission' | 'points' | 'advantage' | 'decision' | 'dq';

export interface BjjSubmissionDef {
  key: string;
  name: string;
  area: BjjArea;
}

/** The finishes people log most, each with the joint or area it attacks. */
export const BJJ_SUBMISSIONS: readonly BjjSubmissionDef[] = [
  { key: 'rear_naked_choke', name: 'Rear naked choke', area: 'neck' },
  { key: 'triangle', name: 'Triangle', area: 'neck' },
  { key: 'guillotine', name: 'Guillotine', area: 'neck' },
  { key: 'arm_triangle', name: 'Arm triangle', area: 'neck' },
  { key: 'darce', name: 'D’Arce', area: 'neck' },
  { key: 'anaconda', name: 'Anaconda', area: 'neck' },
  { key: 'bow_and_arrow', name: 'Bow and arrow', area: 'neck' },
  { key: 'cross_collar', name: 'Cross collar choke', area: 'neck' },
  { key: 'ezekiel', name: 'Ezekiel', area: 'neck' },
  { key: 'loop_choke', name: 'Loop choke', area: 'neck' },
  { key: 'north_south_choke', name: 'North-south choke', area: 'neck' },
  { key: 'armbar', name: 'Armbar', area: 'elbow' },
  { key: 'bicep_slicer', name: 'Bicep slicer', area: 'elbow' },
  { key: 'kimura', name: 'Kimura', area: 'shoulder' },
  { key: 'americana', name: 'Americana', area: 'shoulder' },
  { key: 'omoplata', name: 'Omoplata', area: 'shoulder' },
  { key: 'wristlock', name: 'Wristlock', area: 'wrist' },
  { key: 'kneebar', name: 'Kneebar', area: 'knee' },
  { key: 'heel_hook', name: 'Heel hook', area: 'knee' },
  { key: 'calf_slicer', name: 'Calf slicer', area: 'knee' },
  { key: 'straight_ankle_lock', name: 'Straight ankle lock', area: 'ankle' },
  { key: 'toe_hold', name: 'Toe hold', area: 'ankle' },
  { key: 'estima_lock', name: 'Estima lock', area: 'ankle' },
];

export const BJJ_AREAS: readonly BjjArea[] = ['neck', 'shoulder', 'elbow', 'wrist', 'knee', 'ankle'];
export const BJJ_AREA_NAMES: Record<BjjArea, string> = { neck: 'Neck', shoulder: 'Shoulder', elbow: 'Elbow', wrist: 'Wrist', knee: 'Knee', ankle: 'Ankle' };
export const BJJ_KIND_NAMES: Record<BjjKind, string> = { class: 'Regular class', open_mat: 'Open mat', drilling: 'Drilling', competition: 'Competition' };

export const BJJ_LIMITS = { maxRolls: 30, maxSubsPerRoll: 10, maxMatches: 12, textMax: 80 } as const;

export const getBjjSubmission = (key: string): BjjSubmissionDef | undefined => BJJ_SUBMISSIONS.find((s) => s.key === key);
/** Catalogue name, or the athlete's own words for a finish that is not in it. */
export const bjjSubmissionName = (key: string): string => getBjjSubmission(key)?.name ?? key;

export interface BjjRoll {
  /** A friend in the app, when the partner is one. */
  partnerUserId?: string | null;
  /** Shown name, kept as logged (a friend's name at the time, or free text). */
  partnerName?: string | null;
  /** The partner's belt (step key on the BJJ ladder), for the chip colour. */
  partnerBelt?: string | null;
  /** Submissions you finished, as catalogue keys or free text. */
  subs?: string[];
  /** Submissions you tapped to. */
  taps?: string[];
  /** Won on position or points without a finish. */
  points?: boolean;
}

export interface BjjMatch {
  result: 'win' | 'loss';
  method: BjjMatchMethod;
  /** The submission, when the match ended in one. */
  technique?: string | null;
}

export interface BjjCompetition {
  event?: string | null;
  division?: string | null;
  medal?: BjjMedal | null;
  matches?: BjjMatch[];
}

export interface BjjSession {
  gi?: BjjGi | null;
  kind?: BjjKind | null;
  /** What the class worked on. */
  technique?: string | null;
  rolls?: BjjRoll[];
  competition?: BjjCompetition | null;
  /** The athlete's belt when the session was logged (written by the server). */
  belt?: { stepKey: string; stripes: number } | null;
}

export type BjjRollOutcome = 'win' | 'loss' | 'even';

/** How a roll went for the athlete: more finishes than taps wins; a points roll with no finish wins too. */
export function rollOutcome(roll: BjjRoll): BjjRollOutcome {
  const subs = roll.subs?.length ?? 0;
  const taps = roll.taps?.length ?? 0;
  if (subs > taps) return 'win';
  if (taps > subs) return 'loss';
  return roll.points && subs === 0 ? 'win' : 'even';
}

const count = <T extends string>(items: readonly T[]): Map<T, number> => {
  const out = new Map<T, number>();
  for (const item of items) out.set(item, (out.get(item) ?? 0) + 1);
  return out;
};
/** Most frequent first, ties by first seen. */
const ranked = <T extends string>(items: readonly T[]): { key: T; count: number }[] =>
  [...count(items).entries()].map(([key, n]) => ({ key, count: n })).sort((a, b) => b.count - a.count);

export function sessionSubs(s: BjjSession | null | undefined): string[] {
  return [...(s?.rolls ?? []).flatMap((r) => r.subs ?? []), ...(s?.competition?.matches ?? []).filter((m) => m.result === 'win' && m.method === 'submission' && m.technique).map((m) => m.technique!)];
}
export function sessionTaps(s: BjjSession | null | undefined): string[] {
  return [...(s?.rolls ?? []).flatMap((r) => r.taps ?? []), ...(s?.competition?.matches ?? []).filter((m) => m.result === 'loss' && m.method === 'submission' && m.technique).map((m) => m.technique!)];
}

export interface BjjAreaCounts { finish: Partial<Record<BjjArea, number>>; caught: Partial<Record<BjjArea, number>> }

/** Where the finishes landed and where the athlete got caught, by area. */
export function areaCounts(subs: readonly string[], taps: readonly string[]): BjjAreaCounts {
  const tally = (keys: readonly string[]) => {
    const out: Partial<Record<BjjArea, number>> = {};
    for (const key of keys) {
      const area = getBjjSubmission(key)?.area;
      if (area) out[area] = (out[area] ?? 0) + 1;
    }
    return out;
  };
  return { finish: tally(subs), caught: tally(taps) };
}

/** What friends see of a session: counts and the favourite finish, never a partner or a result against one. */
export interface PublicBjj {
  gi: BjjGi | null;
  kind: BjjKind | null;
  technique: string | null;
  rolls: number;
  subs: number;
  taps: number;
  favourite: string | null;
  /** Result per roll, in order, with the partner's belt colour only. */
  strip: { outcome: BjjRollOutcome; belt: string | null }[];
  belt: { stepKey: string; stripes: number } | null;
  competition: { event: string | null; division: string | null; medal: BjjMedal | null; won: number; lost: number } | null;
}

export function publicBjj(s: BjjSession | null | undefined): PublicBjj | null {
  if (!s || typeof s !== 'object') return null;
  const rolls = Array.isArray(s.rolls) ? s.rolls : [];
  const subs = sessionSubs(s);
  const comp = s.competition ?? null;
  const matches = comp?.matches ?? [];
  return {
    gi: s.gi ?? null,
    kind: s.kind ?? null,
    technique: s.technique ?? null,
    rolls: rolls.length,
    subs: subs.length,
    taps: sessionTaps(s).length,
    favourite: ranked(subs)[0]?.key ?? null,
    strip: rolls.map((r) => ({ outcome: rollOutcome(r), belt: r.partnerBelt ?? null })),
    belt: s.belt ?? null,
    competition: comp ? { event: comp.event ?? null, division: comp.division ?? null, medal: comp.medal ?? null, won: matches.filter((m) => m.result === 'win').length, lost: matches.filter((m) => m.result === 'loss').length } : null,
  };
}

/** Rolls a session lacks: a BJJ session with neither rolls nor a competition, worth a nudge after an import. */
export const bjjNeedsRolls = (typeKey: string, s: BjjSession | null | undefined): boolean =>
  typeKey === 'bjj' && !(s?.rolls?.length) && !(s?.competition?.matches?.length);

// ───────────── "Your game": the athlete's history in one view ─────────────

export interface BjjHistoryItem {
  id: string;
  startedAt: string;
  localDate: string;
  durationSec: number;
  source: string;
  bjj: BjjSession | null;
}

export const MAT_HOUR_MILESTONES = [10, 50, 100, 250, 500, 1000] as const;

export interface BjjGameSummary {
  sessions: number;
  matHours: number;
  rolls: number;
  subs: number;
  taps: number;
  /** Finishes per logged roll, 2 decimals. */
  subsPerRoll: number | null;
  gi: number;
  nogi: number;
  favourites: { key: string; name: string; count: number }[];
  caughtBy: { key: string; name: string; count: number }[];
  areas: BjjAreaCounts;
  /** Six calendar months, oldest first. */
  months: { month: string; sessions: number; hours: number; rolls: number; subs: number; subsPerRoll: number | null }[];
  /** The most-used finish this calendar month. */
  subOfTheMonth: { key: string; name: string; count: number } | null;
  milestones: { hours: number; reached: boolean; reachedOn: string | null }[];
  partners: { name: string; userId: string | null; belt: string | null; rolls: number; subs: number; taps: number }[];
  competitions: { events: number; gold: number; silver: number; bronze: number; won: number; lost: number };
  /** Imported or quick-logged sessions with no rolls yet (newest first, at most 5). */
  waitingForRolls: { id: string; startedAt: string; durationSec: number }[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const monthOf = (localDate: string) => localDate.slice(0, 7);
function lastMonths(today: string, n: number): string[] {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

/**
 * The athlete's BJJ history in one view. `today` is the athlete's local date.
 * Mat hours count every session's real time (the belt screen uses credited hours).
 */
export function bjjGameSummary(items: readonly BjjHistoryItem[], today: string): BjjGameSummary {
  const sorted = [...items].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const allSubs: string[] = [];
  const allTaps: string[] = [];
  const partners = new Map<string, BjjGameSummary['partners'][number]>();
  let rolls = 0;
  let gi = 0;
  let nogi = 0;
  let hours = 0;
  const milestones = MAT_HOUR_MILESTONES.map((h) => ({ hours: h, reached: false, reachedOn: null as string | null }));
  const comps = { events: 0, gold: 0, silver: 0, bronze: 0, won: 0, lost: 0 };

  for (const item of sorted) {
    const s = item.bjj;
    hours += item.durationSec / 3600;
    for (const ms of milestones) if (!ms.reached && hours >= ms.hours) { ms.reached = true; ms.reachedOn = item.localDate; }
    if (s?.gi === 'gi') gi++;
    if (s?.gi === 'nogi') nogi++;
    const r = s?.rolls ?? [];
    rolls += r.length;
    allSubs.push(...sessionSubs(s));
    allTaps.push(...sessionTaps(s));
    for (const roll of r) {
      const name = roll.partnerName?.trim();
      if (!name) continue;
      const key = roll.partnerUserId ?? name.toLocaleLowerCase();
      const p = partners.get(key) ?? { name, userId: roll.partnerUserId ?? null, belt: null, rolls: 0, subs: 0, taps: 0 };
      p.rolls++;
      p.subs += roll.subs?.length ?? 0;
      p.taps += roll.taps?.length ?? 0;
      p.belt = roll.partnerBelt ?? p.belt;
      p.name = name;
      partners.set(key, p);
    }
    if (s?.competition) {
      comps.events++;
      if (s.competition.medal) comps[s.competition.medal]++;
      for (const m of s.competition.matches ?? []) comps[m.result === 'win' ? 'won' : 'lost']++;
    }
  }

  const months = lastMonths(today, 6).map((month) => {
    const inMonth = sorted.filter((i) => monthOf(i.localDate) === month);
    const mr = inMonth.reduce((n, i) => n + (i.bjj?.rolls?.length ?? 0), 0);
    const ms = inMonth.reduce((n, i) => n + (i.bjj?.rolls ?? []).reduce((k, r) => k + (r.subs?.length ?? 0), 0), 0);
    return { month, sessions: inMonth.length, hours: round2(inMonth.reduce((n, i) => n + i.durationSec, 0) / 3600), rolls: mr, subs: ms, subsPerRoll: mr ? round2(ms / mr) : null };
  });
  const thisMonth = ranked(sorted.filter((i) => monthOf(i.localDate) === monthOf(today)).flatMap((i) => sessionSubs(i.bjj)))[0];
  const named = (list: { key: string; count: number }[]) => list.slice(0, 5).map((x) => ({ ...x, name: bjjSubmissionName(x.key) }));

  return {
    sessions: sorted.length,
    matHours: Math.round(hours * 10) / 10,
    rolls,
    subs: allSubs.length,
    taps: allTaps.length,
    subsPerRoll: rolls ? round2(sorted.reduce((n, i) => n + (i.bjj?.rolls ?? []).reduce((k, r) => k + (r.subs?.length ?? 0), 0), 0) / rolls) : null,
    gi,
    nogi,
    favourites: named(ranked(allSubs)),
    caughtBy: named(ranked(allTaps)),
    areas: areaCounts(allSubs, allTaps),
    months,
    subOfTheMonth: thisMonth ? { ...thisMonth, name: bjjSubmissionName(thisMonth.key) } : null,
    milestones,
    partners: [...partners.values()].sort((a, b) => b.rolls - a.rolls).slice(0, 8),
    competitions: comps,
    waitingForRolls: [...sorted].reverse().filter((i) => bjjNeedsRolls('bjj', i.bjj)).slice(0, 5).map((i) => ({ id: i.id, startedAt: i.startedAt, durationSec: i.durationSec })),
  };
}

// ───────────── What friends see of someone's game ─────────────

/**
 * "Your game" as friends see it: the positive side, in counts. Never a partner,
 * never what caught the athlete or where, and never the sessions still waiting
 * for rolls. Built from the athlete's own summary, so the two always agree.
 */
export interface PublicBjjGame {
  sessions: number;
  matHours: number;
  rolls: number;
  subs: number;
  subsPerRoll: number | null;
  gi: number;
  nogi: number;
  /** The athlete's most-used finishes, at most three. */
  favourites: { key: string; name: string; count: number }[];
  subOfTheMonth: { key: string; name: string; count: number } | null;
  /** Where their finishes land on the body. Where they get caught is theirs alone. */
  finishAreas: Partial<Record<BjjArea, number>>;
  /** The current calendar month so far. */
  thisMonth: { sessions: number; rolls: number; subs: number };
  /** The highest mat-hour milestone reached, if any. */
  matHoursMilestone: number | null;
  competitions: { events: number; gold: number; silver: number; bronze: number };
}

export function publicBjjGame(s: BjjGameSummary): PublicBjjGame {
  const month = s.months.at(-1);
  return {
    sessions: s.sessions,
    matHours: s.matHours,
    rolls: s.rolls,
    subs: s.subs,
    subsPerRoll: s.subsPerRoll,
    gi: s.gi,
    nogi: s.nogi,
    favourites: s.favourites.slice(0, 3).map(({ key, name, count }) => ({ key, name, count })),
    subOfTheMonth: s.subOfTheMonth,
    finishAreas: { ...s.areas.finish },
    thisMonth: { sessions: month?.sessions ?? 0, rolls: month?.rolls ?? 0, subs: month?.subs ?? 0 },
    matHoursMilestone: s.milestones.filter((m) => m.reached).at(-1)?.hours ?? null,
    competitions: { events: s.competitions.events, gold: s.competitions.gold, silver: s.competitions.silver, bronze: s.competitions.bronze },
  };
}
