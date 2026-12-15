import { describe, expect, it } from 'vitest';
import { cleanMatch, hasMatch, matchCanDraw, matchScoreUnit } from '../src/activities/match.js';

describe('match details', () => {
  it('knows which sports are matches and which can end level', () => {
    expect(hasMatch('football')).toBe(true);
    expect(hasMatch('running')).toBe(false);
    expect(matchCanDraw('football')).toBe(true);
    expect(matchCanDraw('tennis')).toBe(false);
    expect(matchScoreUnit('padel')).toBe('sets');
  });
  it('takes the result from the score', () => {
    expect(cleanMatch('football', { scoreFor: 3, scoreAgainst: 1 })).toMatchObject({ result: 'win', scoreFor: 3, scoreAgainst: 1 });
    expect(cleanMatch('football', { scoreFor: 2, scoreAgainst: 2 })?.result).toBe('draw');
  });
  it('rejects results that cannot happen', () => {
    expect(() => cleanMatch('football', { result: 'loss', scoreFor: 3, scoreAgainst: 1 })).toThrow(/score/);
    expect(() => cleanMatch('tennis', { result: 'draw' })).toThrow(/draws/);
    expect(() => cleanMatch('running', { result: 'win' })).toThrow();
  });
  it('keeps a bare result and drops half a score', () => {
    expect(cleanMatch('basketball', { result: 'win', scoreFor: 80 })).toEqual({ result: 'win', scoreFor: null, scoreAgainst: null, opponent: null });
    expect(cleanMatch('football', { opponent: '  Rivals FC  ' })?.opponent).toBe('Rivals FC');
    expect(cleanMatch('football', {})).toBeNull();
    expect(cleanMatch('football', { scoreFor: 1.5, scoreAgainst: -1 })).toBeNull();
  });
});

import { matchRecord } from '../src/activities/match.js';

describe('match record', () => {
  const at = (day: number) => `2026-12-${String(day).padStart(2, '0')}T18:00:00Z`;
  it('counts results, form and the current streak, and leaves unrecorded sessions out', () => {
    const record = matchRecord([
      { startedAt: at(1), match: { result: 'win', scoreFor: 2, scoreAgainst: 0 } },
      { startedAt: at(5), match: { result: 'loss', scoreFor: 1, scoreAgainst: 4 } },
      { startedAt: at(9), match: { result: 'win' } },
      { startedAt: at(12), match: { result: 'win', scoreFor: 3, scoreAgainst: 3 - 1 } },
      { startedAt: at(14) },
      { startedAt: at(15), match: null },
    ]);
    expect(record).toMatchObject({ played: 4, wins: 3, draws: 0, losses: 1, withoutResult: 2 });
    expect(record.winRate).toBe(0.75);
    expect(record.form).toEqual(['win', 'win', 'loss', 'win']);
    expect(record.streak).toEqual({ result: 'win', length: 2 });
    expect(record.scored).toEqual({ matches: 3, for: 6, against: 6 });
  });
  it('is empty before the first result', () => {
    expect(matchRecord([])).toMatchObject({ played: 0, winRate: null, streak: null, form: [], withoutResult: 0 });
    expect(matchRecord([{ startedAt: at(1) }]).withoutResult).toBe(1);
  });
});
