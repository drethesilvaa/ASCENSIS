import { describe, expect, it } from 'vitest';
import { failureOutcome, queueAfter } from '../src/stores/outbox-rules';

describe('outbox rules (A13)', () => {
  const items = [
    { localId: '1', kind: 'log' as const, path: '/activities' },
    { localId: '2', kind: 'edit' as const, path: '/activities/a' },
    { localId: '3', kind: 'claim' as const, path: '/quests/q/claim' },
    { localId: '4', kind: 'edit' as const, path: '/activities/b', rejection: 'nope' },
  ];

  it('replaces queued edits of the same record, keeps everything else', () => {
    expect(queueAfter(items, { kind: 'edit', path: '/activities/a' }).map((i) => i.localId)).toEqual(['1', '3', '4']);
    expect(queueAfter(items, { kind: 'delete', path: '/activities/a' }).map((i) => i.localId)).toEqual(['1', '3', '4']);
    expect(queueAfter(items, { kind: 'claim', path: '/quests/q/claim' }).map((i) => i.localId)).toEqual(['1', '2', '4']);
    // A refused edit stays visible until the athlete discards it.
    expect(queueAfter(items, { kind: 'edit', path: '/activities/b' }).map((i) => i.localId)).toContain('4');
  });

  it('keeps on network failure, drops what already happened, rejects the rest', () => {
    expect(failureOutcome({ kind: 'log' }, { isNetwork: true, status: 0 })).toBe('keep');
    expect(failureOutcome({ kind: 'log' }, { isNetwork: false, status: 409, code: 'duplicate_activity' })).toBe('done');
    expect(failureOutcome({ kind: 'delete' }, { isNetwork: false, status: 404 })).toBe('done');
    expect(failureOutcome({ kind: 'edit' }, { isNetwork: false, status: 404 })).toBe('reject');
    expect(failureOutcome({ kind: 'claim' }, { isNetwork: false, status: 409 })).toBe('reject');
  });

  it('keeps items the server could not take right now (deploys, maintenance, rate limits)', () => {
    for (const status of [429, 502, 503, 504]) expect(failureOutcome({ kind: 'log' }, { isNetwork: false, status })).toBe('keep');
    expect(failureOutcome({ kind: 'log' }, { isNetwork: false, status: 500 })).toBe('reject');
    expect(failureOutcome({ kind: 'log' }, { isNetwork: false, status: 422 })).toBe('reject');
  });

  it('treats a game result the server already has as done', () => {
    expect(failureOutcome({ kind: 'game' }, { isNetwork: false, status: 409, code: 'game_duplicate' })).toBe('done');
    expect(failureOutcome({ kind: 'game' }, { isNetwork: true, status: 0 })).toBe('keep');
    expect(failureOutcome({ kind: 'game' }, { isNetwork: false, status: 422, code: 'game_rejected' })).toBe('reject');
  });
});
