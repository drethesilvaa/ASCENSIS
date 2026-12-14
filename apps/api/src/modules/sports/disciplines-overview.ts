/**
 * The Disciplines overview: one read model over what already exists (enrolments,
 * the progression snapshot, milestones, power snapshots, activities). It stores
 * nothing of its own. Pure, so the week and window rules are unit-tested.
 */
import { addDays, DISCIPLINES, localDateFor, weekStart } from '@ascensis/engine';

/** Disciplines with a dedicated hub, and where it lives. */
const HUBS: Record<string, string> = { bjj: 'bjj', strength: 'strength', running: 'running', hybrid: 'hybrid', crossfit: 'crossfit' };

/** How far back recent progression looks, in local days, and how many items it shows. */
export const RECENT_DAYS = 30;
export const RECENT_LIMIT = 5;
/** A specialization power change smaller than this is noise, not progression. */
export const MEANINGFUL_POWER_CHANGE = 25;
const RECENT_ACTIVITY_PER_DISCIPLINE = 5;

export type DestinationKind = 'hub' | 'belt' | 'milestone' | 'detail';
/** `historical`: the path is not active; open it read-only. */
export interface Destination { kind: DestinationKind; key: string; historical?: boolean }

export interface OverviewInput {
  now: Date;
  utcOffsetMinutes: number;
  enrollments: { disciplineKey: string; isPrimary: boolean; createdAt: Date }[];
  removedDisciplines: Record<string, string>;
  specializations: { disciplineKey: string; power: number }[];
  mastery: { disciplineKey: string; hours: number; tier: string; lastActivityAt: string | null }[];
  attributes: { key: string; name: string; disciplineKey?: string | null; current: number | null }[];
  milestones: { id: string; disciplineKey: string; kind: string; label: string; achievedAt: Date }[];
  /** Power snapshots from the recent window plus the latest one before it (the baseline), any order. */
  powerSnapshots: { createdAt: Date; specializations: unknown }[];
  /** Sessions this week by discipline, counted by the database. When absent, counted from `activities`. */
  sessionsThisWeek?: Record<string, number>;
  /** Accepted, not deleted; only the fields used. */
  activities: { id: string; disciplineKey: string | null; typeKey: string; localDate: string; startedAt: Date }[];
}

export interface DisciplineEntry {
  discipline: string;
  name: string;
  pathName: string;
  isPrimary: boolean;
  isRemoved: boolean;
  removedAt: string | null;
  /** null: no measured power yet (never shown as 0). */
  power: number | null;
  masteryHours: number | null;
  masteryTier: string | null;
  lastPracticedAt: string | null;
  sessionsThisWeek: number;
  attributes: { key: string; name: string; current: number | null }[];
  hasBeltLadder: boolean;
  beltProgress: { label: string; achievedAt: string } | null;
  milestones: { id: string; kind: string; label: string; achievedAt: string }[];
  recentActivity: { id: string; typeKey: string; localDate: string }[];
  destination: Destination;
}

export interface RecentProgressionItem {
  eventId: string;
  discipline: string;
  eventType: 'belt' | 'milestone' | 'power';
  occurredAt: string;
  title: string;
  /** Power change, signed; only on `power` items. */
  delta?: number;
  destination: Destination;
}

export interface DisciplinesOverview {
  today: string;
  weekStart: string;
  active: DisciplineEntry[];
  other: DisciplineEntry[];
  recentProgression: RecentProgressionItem[];
}

export function destinationFor(disciplineKey: string): Destination {
  if (HUBS[disciplineKey]) return { kind: 'hub', key: HUBS[disciplineKey] };
  if (DISCIPLINES.find((d) => d.key === disciplineKey)?.milestoneLadder) return { kind: 'belt', key: disciplineKey };
  return { kind: 'detail', key: disciplineKey };
}

const specPower = (value: unknown, key: string): number | null => {
  if (!Array.isArray(value)) return null;
  const hit = (value as { disciplineKey?: string; power?: number }[]).find((s) => s.disciplineKey === key);
  return typeof hit?.power === 'number' ? hit.power : null;
};

export function composeOverview(input: OverviewInput): DisciplinesOverview {
  const off = input.utcOffsetMinutes;
  const today = localDateFor(input.now, off);
  const monday = weekStart(today);
  const sunday = addDays(monday, 6);
  const since = addDays(today, -RECENT_DAYS);
  const enrolled = new Map(input.enrollments.map((e) => [e.disciplineKey, e]));
  const masteryBy = new Map(input.mastery.map((m) => [m.disciplineKey, m]));
  const powerBy = new Map(input.specializations.map((s) => [s.disciplineKey, s.power]));

  const entry = (key: string): DisciplineEntry | null => {
    const def = DISCIPLINES.find((d) => d.key === key);
    if (!def) return null;
    const mastery = masteryBy.get(key);
    const own = input.activities.filter((a) => a.disciplineKey === key);
    const milestones = input.milestones.filter((m) => m.disciplineKey === key).sort((a, b) => b.achievedAt.getTime() - a.achievedAt.getTime());
    const belt = milestones.find((m) => m.kind === 'belt');
    const isRemoved = !enrolled.has(key);
    return {
      discipline: key,
      name: def.name,
      pathName: def.pathName,
      isPrimary: enrolled.get(key)?.isPrimary ?? false,
      isRemoved,
      removedAt: isRemoved ? (input.removedDisciplines[key] ?? null) : null,
      power: powerBy.get(key) ?? null,
      masteryHours: mastery && mastery.hours > 0 ? Math.round(mastery.hours * 10) / 10 : null,
      masteryTier: mastery && mastery.hours > 0 ? mastery.tier : null,
      lastPracticedAt: mastery?.lastActivityAt ?? null,
      sessionsThisWeek: input.sessionsThisWeek ? (input.sessionsThisWeek[key] ?? 0) : own.filter((a) => a.localDate >= monday && a.localDate <= sunday).length,
      attributes: input.attributes.filter((a) => a.disciplineKey === key).map((a) => ({ key: a.key, name: a.name, current: a.current })),
      hasBeltLadder: !!def.milestoneLadder,
      beltProgress: belt ? { label: belt.label, achievedAt: belt.achievedAt.toISOString() } : null,
      milestones: milestones.map((m) => ({ id: m.id, kind: m.kind, label: m.label, achievedAt: m.achievedAt.toISOString() })),
      recentActivity: [...own].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).slice(0, RECENT_ACTIVITY_PER_DISCIPLINE).map((a) => ({ id: a.id, typeKey: a.typeKey, localDate: a.localDate })),
      destination: destinationFor(key),
    };
  };

  // Active: primary first, then in the order they joined. Each once.
  const active = [...input.enrollments]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.getTime() - b.createdAt.getTime())
    .map((e) => entry(e.disciplineKey))
    .filter((e): e is DisciplineEntry => e !== null);
  // Other paths: removed, or practised (history) without being enrolled now.
  const otherKeys = new Set([...Object.keys(input.removedDisciplines), ...input.mastery.filter((m) => m.hours > 0).map((m) => m.disciplineKey)]);
  const other = DISCIPLINES.map((d) => d.key)
    .filter((key) => otherKeys.has(key) && !enrolled.has(key))
    .map(entry)
    .filter((e): e is DisciplineEntry => e !== null);

  // Recent progression: existing milestones and power snapshots only.
  const recent: RecentProgressionItem[] = [];
  for (const m of input.milestones) {
    if (localDateFor(m.achievedAt, off) < since || m.achievedAt > input.now) continue;
    const belt = m.kind === 'belt';
    recent.push({
      eventId: `milestone:${m.id}`,
      discipline: m.disciplineKey,
      eventType: belt ? 'belt' : 'milestone',
      occurredAt: m.achievedAt.toISOString(),
      title: m.label,
      // A removed path's belt opens its read-only detail view, like the path itself.
      destination: !enrolled.has(m.disciplineKey) ? { kind: 'detail', key: m.disciplineKey, historical: true }
        : belt && destinationFor(m.disciplineKey).kind !== 'detail' ? { kind: 'belt', key: m.disciplineKey } : { kind: 'milestone', key: m.id },
    });
  }
  // Baseline: the latest snapshot before the window, else the first one in it. No baseline: no change to report.
  const ordered = [...input.powerSnapshots].sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime());
  const inWindow = ordered.filter((s) => localDateFor(s.createdAt, off) >= since);
  const before = ordered.filter((s) => localDateFor(s.createdAt, off) < since).at(-1);
  if (inWindow.length) {
    for (const [key, current] of powerBy) {
      const series = (before ? [before, ...inWindow] : inWindow).map((s) => ({ at: s.createdAt, power: specPower(s.specializations, key) }));
      const start = series.find((s) => s.power !== null)?.power ?? null;
      if (start === null) continue;
      const delta = Math.round(current - start);
      if (Math.abs(delta) < MEANINGFUL_POWER_CHANGE) continue;
      // When it last changed, within the window.
      let changedAt = series[series.length - 1]!.at;
      for (let i = series.length - 1; i > 0; i--) {
        if (series[i]!.power !== series[i - 1]!.power) { changedAt = series[i]!.at; break; }
      }
      recent.push({
        eventId: `power:${key}:${changedAt.toISOString()}`,
        discipline: key,
        eventType: 'power',
        occurredAt: changedAt.toISOString(),
        title: 'Power',
        delta,
        destination: enrolled.has(key) ? destinationFor(key) : { kind: 'detail', key, historical: true },
      });
    }
  }
  recent.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  return { today, weekStart: monday, active, other, recentProgression: recent.slice(0, RECENT_LIMIT) };
}
