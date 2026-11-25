import { describe, expect, it } from 'vitest';
import { areaCounts, bjjGameSummary, bjjNeedsRolls, publicBjj, publicBjjGame, rollOutcome, type BjjHistoryItem } from '../src/index.js';

describe('rollOutcome', () => {
  it('wins on more finishes, loses on more taps, and a points roll with no finish wins', () => {
    expect(rollOutcome({ subs: ['armbar', 'triangle'], taps: ['kimura'] })).toBe('win');
    expect(rollOutcome({ subs: [], taps: ['heel_hook'] })).toBe('loss');
    expect(rollOutcome({ points: true })).toBe('win');
    expect(rollOutcome({ subs: ['armbar'], taps: ['armbar'] })).toBe('even');
    expect(rollOutcome({})).toBe('even');
  });
});

describe('publicBjj', () => {
  it('keeps counts and belt colours but never a partner', () => {
    const out = publicBjj({
      gi: 'gi',
      rolls: [
        { partnerName: 'Rui', partnerUserId: '00000000-0000-0000-0000-000000000001', partnerBelt: 'purple', subs: ['armbar'], taps: [] },
        { partnerName: 'Ana', partnerBelt: 'blue', subs: ['armbar'], taps: ['triangle'] },
      ],
    })!;
    expect(out).toMatchObject({ gi: 'gi', rolls: 2, subs: 2, taps: 1, favourite: 'armbar' });
    expect(out.strip).toEqual([{ outcome: 'win', belt: 'purple' }, { outcome: 'even', belt: 'blue' }]);
    expect(JSON.stringify(out)).not.toMatch(/Rui|Ana|0000-0001/);
  });
  it('summarises a competition', () => {
    const out = publicBjj({ kind: 'competition', competition: { event: 'Lisbon Open', medal: 'silver', matches: [{ result: 'win', method: 'submission', technique: 'triangle' }, { result: 'loss', method: 'points' }] } })!;
    expect(out.competition).toEqual({ event: 'Lisbon Open', division: null, medal: 'silver', won: 1, lost: 1 });
    expect(out.subs).toBe(1);
  });
  it('returns null without details', () => {
    expect(publicBjj(null)).toBeNull();
  });
});

describe('areaCounts', () => {
  it('maps catalogue finishes to their area and skips free text', () => {
    expect(areaCounts(['rear_naked_choke', 'armbar', 'armbar', 'my secret move'], ['heel_hook'])).toEqual({ finish: { neck: 1, elbow: 2 }, caught: { knee: 1 } });
  });
});

describe('bjjGameSummary', () => {
  const item = (id: string, localDate: string, hours: number, bjj: BjjHistoryItem['bjj']): BjjHistoryItem => ({ id, startedAt: `${localDate}T19:00:00.000Z`, localDate, durationSec: hours * 3600, source: 'manual', bjj });
  const items = [
    item('a', '2026-09-02', 6, { gi: 'gi', rolls: [{ partnerName: 'Rui', subs: ['armbar'] }, { partnerName: 'Rui', taps: ['kimura'] }] }),
    item('b', '2026-10-10', 5, { gi: 'nogi', rolls: [{ partnerName: 'Ana', subs: ['rear_naked_choke', 'armbar'] }] }),
    item('c', '2026-11-20', 1.5, { gi: 'gi', rolls: [{ partnerName: 'rui', subs: ['armbar'] }] }),
    item('d', '2026-11-22', 1, null),
  ];
  const s = bjjGameSummary(items, '2026-11-25');

  it('totals sessions, hours and rolls', () => {
    expect(s).toMatchObject({ sessions: 4, matHours: 13.5, rolls: 4, subs: 4, taps: 1, subsPerRoll: 1, gi: 2, nogi: 1 });
    expect(s.favourites[0]).toEqual({ key: 'armbar', name: 'Armbar', count: 3 });
  });
  it('marks mat-hour milestones on the day they were reached', () => {
    expect(s.milestones.find((m) => m.hours === 10)).toEqual({ hours: 10, reached: true, reachedOn: '2026-10-10' });
    expect(s.milestones.find((m) => m.hours === 50)?.reached).toBe(false);
  });
  it('groups partners by name regardless of case', () => {
    expect(s.partners[0]).toMatchObject({ name: 'rui', rolls: 3, subs: 2, taps: 1 });
  });
  it('picks the sub of the month and the sessions waiting for rolls', () => {
    expect(s.subOfTheMonth?.key).toBe('armbar');
    expect(s.waitingForRolls.map((w) => w.id)).toEqual(['d']);
    expect(s.months).toHaveLength(6);
    expect(s.months.at(-1)).toMatchObject({ month: '2026-11', sessions: 2, rolls: 1 });
  });
  it('knows which sessions need rolls', () => {
    expect(bjjNeedsRolls('bjj', null)).toBe(true);
    expect(bjjNeedsRolls('bjj', { kind: 'competition', competition: { matches: [{ result: 'win', method: 'points' }] } })).toBe(false);
    expect(bjjNeedsRolls('running', null)).toBe(false);
  });
  it('shows friends the counts and finishes, never partners, taps or what caught you', () => {
    const pub = publicBjjGame(s);
    expect(pub).toMatchObject({ sessions: 4, matHours: 13.5, rolls: 4, subs: 4, matHoursMilestone: 10, thisMonth: { sessions: 2, rolls: 1, subs: 1 } });
    expect(pub.favourites[0]).toEqual({ key: 'armbar', name: 'Armbar', count: 3 });
    const text = JSON.stringify(pub);
    for (const secret of ['Rui', 'rui', 'Ana', 'kimura', 'caught', 'taps', 'partner', 'waiting']) expect(text).not.toContain(secret);
  });
});
