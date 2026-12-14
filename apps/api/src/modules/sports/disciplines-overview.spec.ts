import { describe, expect, it } from 'vitest';
import { composeOverview, destinationFor, type OverviewInput } from './disciplines-overview.js';

const base = (over: Partial<OverviewInput> = {}): OverviewInput => ({
  // Monday 2026-12-14, 00:30 in Lisbon winter time (UTC+0).
  now: new Date('2026-12-14T00:30:00Z'),
  utcOffsetMinutes: 0,
  enrollments: [],
  removedDisciplines: {},
  specializations: [],
  mastery: [],
  attributes: [],
  milestones: [],
  powerSnapshots: [],
  activities: [],
  ...over,
});

const act = (id: string, disciplineKey: string, localDate: string, startedAt = `${localDate}T10:00:00Z`) =>
  ({ id, disciplineKey, typeKey: disciplineKey, localDate, startedAt: new Date(startedAt) });

describe('destinationFor', () => {
  it('prefers a hub, then a belt ladder, then the detail view', () => {
    expect(destinationFor('bjj')).toEqual({ kind: 'hub', key: 'bjj' });
    expect(destinationFor('crossfit')).toEqual({ kind: 'hub', key: 'crossfit' });
    expect(destinationFor('judo')).toEqual({ kind: 'belt', key: 'judo' });
    expect(destinationFor('swimming')).toEqual({ kind: 'detail', key: 'swimming' });
  });
});

describe('composeOverview', () => {
  it('lists each active discipline once, primary first, and keeps empty metrics null', () => {
    const o = composeOverview(base({
      enrollments: [
        { disciplineKey: 'swimming', isPrimary: false, createdAt: new Date('2026-01-01') },
        { disciplineKey: 'bjj', isPrimary: true, createdAt: new Date('2026-02-01') },
      ],
    }));
    expect(o.active.map((a) => a.discipline)).toEqual(['bjj', 'swimming']);
    expect(o.active[0]).toMatchObject({ isPrimary: true, power: null, masteryHours: null, lastPracticedAt: null, sessionsThisWeek: 0, pathName: 'The Binding Art' });
    expect(o.other).toEqual([]);
    expect(o.recentProgression).toEqual([]);
  });

  it('counts sessions Monday to Sunday in the athlete\'s local week', () => {
    const activities = [act('a', 'running', '2026-12-13'), act('b', 'running', '2026-12-14'), act('c', 'running', '2026-12-20'), act('d', 'running', '2026-12-21')];
    const enrollments = [{ disciplineKey: 'running', isPrimary: true, createdAt: new Date('2026-01-01') }];
    // UTC+0: it is already Monday the 14th, a new week; Sunday's session is last week's.
    const lisbon = composeOverview(base({ enrollments, activities }));
    expect(lisbon.weekStart).toBe('2026-12-14');
    expect(lisbon.active[0]!.sessionsThisWeek).toBe(2);
    // UTC−5 at the same instant: still Sunday the 13th, so the week started Monday the 7th.
    const newYork = composeOverview(base({ utcOffsetMinutes: -300, enrollments, activities }));
    expect(newYork.today).toBe('2026-12-13');
    expect(newYork.weekStart).toBe('2026-12-07');
    expect(newYork.active[0]!.sessionsThisWeek).toBe(1);
  });

  it('puts removed and practised-only disciplines under other paths', () => {
    const o = composeOverview(base({
      enrollments: [{ disciplineKey: 'running', isPrimary: true, createdAt: new Date('2026-01-01') }],
      removedDisciplines: { football: '2026-10-01T00:00:00.000Z' },
      mastery: [{ disciplineKey: 'cycling', hours: 12, tier: 'Novice', lastActivityAt: '2026-05-01T00:00:00Z' }, { disciplineKey: 'running', hours: 3, tier: 'Novice', lastActivityAt: null }],
    }));
    expect(o.other.map((d) => d.discipline)).toEqual(['cycling', 'football']);
    expect(o.other.every((d) => d.isRemoved)).toBe(true);
    expect(o.other.find((d) => d.discipline === 'football')!.removedAt).toBe('2026-10-01T00:00:00.000Z');
    expect(o.other.find((d) => d.discipline === 'cycling')!.masteryHours).toBe(12);
  });

  it('shows at most five progression events from the last 30 local days, newest first', () => {
    const day = (n: number) => new Date(Date.UTC(2026, 11, 14 - n, 12));
    const milestones = [0, 1, 2, 3, 4, 5, 29, 31].map((n) => ({ id: `m${n}`, disciplineKey: n % 2 ? 'running' : 'bjj', kind: n === 2 ? 'belt' : 'race', label: `M${n}`, achievedAt: day(n) }));
    const o = composeOverview(base({ enrollments: [{ disciplineKey: 'bjj', isPrimary: true, createdAt: new Date('2026-01-01') }, { disciplineKey: 'running', isPrimary: false, createdAt: new Date('2026-01-01') }], now: new Date('2026-12-14T18:00:00Z'), milestones }));
    expect(o.recentProgression.map((e) => e.title)).toEqual(['M0', 'M1', 'M2', 'M3', 'M4']);
    expect(o.recentProgression[2]).toMatchObject({ eventType: 'belt', destination: { kind: 'belt', key: 'bjj' } });
    expect(o.recentProgression[1]).toMatchObject({ eventType: 'milestone', destination: { kind: 'milestone', key: 'm1' } });
    const window = composeOverview(base({ now: new Date('2026-12-14T18:00:00Z'), milestones: milestones.filter((m) => ['m29', 'm31'].includes(m.id)) }));
    expect(window.recentProgression.map((e) => e.title)).toEqual(['M29']);
  });

  it('reports a meaningful power change from existing snapshots, and ignores small ones', () => {
    const snap = (iso: string, running: number, bjj: number) => ({ createdAt: new Date(iso), specializations: [{ disciplineKey: 'running', power: running }, { disciplineKey: 'bjj', power: bjj }] });
    const o = composeOverview(base({
      enrollments: [{ disciplineKey: 'bjj', isPrimary: true, createdAt: new Date('2026-01-01') }, { disciplineKey: 'running', isPrimary: false, createdAt: new Date('2026-01-01') }], 
      specializations: [{ disciplineKey: 'running', power: 340 }, { disciplineKey: 'bjj', power: 210 }],
      powerSnapshots: [snap('2026-11-20T08:00:00Z', 300, 200), snap('2026-12-01T08:00:00Z', 320, 205), snap('2026-12-10T08:00:00Z', 340, 210)],
    }));
    expect(o.recentProgression).toEqual([expect.objectContaining({ discipline: 'running', eventType: 'power', delta: 40, occurredAt: '2026-12-10T08:00:00.000Z', destination: { kind: 'hub', key: 'running' } })]);
  });

  it('measures power from the snapshot before the window, and skips a path with no baseline', () => {
    const snap = (iso: string, running: number | null) => ({ createdAt: new Date(iso), specializations: running === null ? [] : [{ disciplineKey: 'running', power: running }] });
    // The jump happened in the window's first snapshot: still reported.
    const jumped = composeOverview(base({
      enrollments: [{ disciplineKey: 'bjj', isPrimary: true, createdAt: new Date('2026-01-01') }, { disciplineKey: 'running', isPrimary: false, createdAt: new Date('2026-01-01') }], 
      specializations: [{ disciplineKey: 'running', power: 360 }],
      powerSnapshots: [snap('2026-10-01T08:00:00Z', 300), snap('2026-12-04T08:00:00Z', 360)],
    }));
    expect(jumped.recentProgression).toEqual([expect.objectContaining({ eventType: 'power', delta: 60, occurredAt: '2026-12-04T08:00:00.000Z' })]);
    // No snapshot ever had this path: no "+100" for just having it.
    const none = composeOverview(base({ specializations: [{ disciplineKey: 'running', power: 100 }], powerSnapshots: [snap('2026-12-04T08:00:00Z', null)] }));
    expect(none.recentProgression).toEqual([]);
  });

  it('uses database week counts when given', () => {
    const o = composeOverview(base({ enrollments: [{ disciplineKey: 'running', isPrimary: true, createdAt: new Date('2026-01-01') }], sessionsThisWeek: { running: 7 } }));
    expect(o.active[0]!.sessionsThisWeek).toBe(7);
  });

  it('sends a removed path\'s recent belt to its read-only detail view', () => {
    const o = composeOverview(base({
      removedDisciplines: { judo: '2026-12-10T00:00:00.000Z' },
      milestones: [{ id: 'j1', disciplineKey: 'judo', kind: 'belt', label: 'Yellow belt', achievedAt: new Date('2026-12-05T10:00:00Z') }],
    }));
    expect(o.recentProgression[0]!.destination).toEqual({ kind: 'detail', key: 'judo', historical: true });
  });
});
