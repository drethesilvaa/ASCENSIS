import { describe, expect, it } from 'vitest';
import { cleanMatch, parseSetScores, setsWon } from './match.js';

describe('set scores', () => {
  it('reads what an athlete types', () => {
    expect(parseSetScores('6-4, 3-6  7–5')).toEqual([[6, 4], [3, 6], [7, 5]]);
    expect(parseSetScores('')).toEqual([]);
    expect(parseSetScores('6-4, 3')).toBeNull();
  });

  it('decides the score from the sets, in set sports only', () => {
    expect(setsWon([[6, 4], [3, 6], [7, 5]])).toEqual([2, 1]);
    expect(cleanMatch('padel', { sets: [[6, 4], [6, 2]] })).toMatchObject({ result: 'win', scoreFor: 2, scoreAgainst: 0, sets: [[6, 4], [6, 2]] });
    expect(cleanMatch('football', { scoreFor: 1, scoreAgainst: 0, sets: [[6, 4]] })).not.toHaveProperty('sets');
  });

  it('keeps the typed score when a stopped match has level sets', () => {
    expect(cleanMatch('tennis', { scoreFor: 1, scoreAgainst: 0, sets: [[6, 4], [2, 6]] })).toMatchObject({ result: 'win', scoreFor: 1, scoreAgainst: 0 });
  });
});
