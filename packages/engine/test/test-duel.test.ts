import { describe, expect, it } from 'vitest';
import { countsForDuel, duelScore, duelWinner, TEST_DUEL, type DuelResult } from '../src/fairness/compare.js';

const result = (over: Partial<DuelResult> = {}): DuelResult => ({ typeKey: 'max_pushups', score: 50, source: 'standardized_test', status: 'accepted', localDate: '2026-12-03', ...over });
const START = '2026-12-03';
const END = '2026-12-09';

describe('test duel', () => {
  it('runs for a week', () => {
    expect(TEST_DUEL.days).toBe(7);
    expect(TEST_DUEL.metric).toBe('test');
  });

  it('takes the best whole-number score of the test inside the window', () => {
    const results = [result({ score: 41.4 }), result({ score: 57.6, localDate: '2026-12-06' }), result({ score: 49 })];
    expect(duelScore(results, 'max_pushups', START, END)).toBe(58);
  });

  it('picks the winner by score, and a tie when the scores match', () => {
    const a = duelScore([result({ score: 62 })], 'max_pushups', START, END);
    const b = duelScore([result({ score: 55 })], 'max_pushups', START, END);
    expect(duelWinner(a, b)).toBe('a');
    expect(duelWinner(b, a)).toBe('b');
    // 61.6 and 62.4 both show as 62: what both athletes see is what decides it.
    expect(duelWinner(duelScore([result({ score: 61.6 })], 'max_pushups', START, END), duelScore([result({ score: 62.4 })], 'max_pushups', START, END))).toBeNull();
  });

  it('scores 0 with no result, so showing up beats not testing, and two no-shows draw', () => {
    expect(duelScore([], 'max_pushups', START, END)).toBe(0);
    expect(duelWinner(0, duelScore([result({ score: 12 })], 'max_pushups', START, END))).toBe('b');
    expect(duelWinner(0, 0)).toBeNull();
  });

  it('ignores other tests and results outside the window', () => {
    const results = [result({ typeKey: 'plank_hold', score: 90 }), result({ score: 80, localDate: '2026-12-02' }), result({ score: 80, localDate: '2026-12-10' })];
    expect(duelScore(results, 'max_pushups', START, END)).toBe(0);
  });

  it('never counts training-derived, self-reported, held or rejected results', () => {
    for (const source of ['workout_record', 'manual_activity', 'wearable_import', 'self_reported'] as const) {
      expect(countsForDuel({ source, status: 'accepted' })).toBe(false);
      expect(duelScore([result({ source, score: 90 })], 'max_pushups', START, END)).toBe(0);
    }
    for (const status of ['pending', 'flagged', 'rejected'] as const) expect(countsForDuel({ source: 'standardized_test', status })).toBe(false);
    expect(countsForDuel({ source: 'verified_competition', status: 'verified' })).toBe(true);
    expect(countsForDuel({ source: 'standardized_test', status: 'verified' })).toBe(true);
  });
});
