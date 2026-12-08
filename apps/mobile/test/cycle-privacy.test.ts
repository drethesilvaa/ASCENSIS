import { describe, expect, it } from 'vitest';
import { mentionsCycle, scrubCycleEvent, withoutCycleData } from '../src/lib/cyclePrivacy';

describe('cycle privacy', () => {
  it('recognises cycle routes and API URLs, and nothing else', () => {
    expect(mentionsCycle('/cycle')).toBe(true);
    expect(mentionsCycle('/cycle/settings')).toBe(true);
    expect(mentionsCycle('https://api.example/api/v1/cycle/days/2026-12-01')).toBe(true);
    expect(mentionsCycle('/bicycle')).toBe(false);
    expect(mentionsCycle('/quests')).toBe(false);
    expect(mentionsCycle(undefined)).toBe(false);
  });

  it('keeps only the error type of a crash on a cycle screen', () => {
    const event = scrubCycleEvent({
      transaction: '/cycle',
      tags: { edition: 'reality', route: '/cycle' },
      contexts: { route: { name: '/cycle' } },
      breadcrumbs: [{ message: 'tap' }],
      exception: { values: [{ type: 'TypeError', value: 'cannot read note "tired"' }] },
    });
    expect(event).toEqual({ transaction: 'app', tags: { edition: 'reality' }, breadcrumbs: [], exception: { values: [{ type: 'TypeError', value: 'TypeError' }] } });
  });

  it('scrubs an event whose route is only in its context', () => {
    const event = scrubCycleEvent({ transaction: '/', contexts: { app: { screen: '/cycle/settings' } }, exception: { values: [{ type: 'Error', value: 'x' }] } });
    expect(event.transaction).toBe('app');
    expect(event.contexts).toBeUndefined();
  });

  it('leaves other crash reports untouched', () => {
    const event = { transaction: '/quests', tags: { route: '/quests' }, exception: { values: [{ type: 'Error', value: 'boom' }] } };
    expect(scrubCycleEvent({ ...event })).toEqual(event);
  });

  it('never writes gentle quests to the offline copy', () => {
    expect(withoutCycleData('quests', { today: '2026-12-08', daily: [], gentle: [{ id: 'g' }] })).toEqual({ today: '2026-12-08', daily: [] });
    const other = { gentle: 'kept' };
    expect(withoutCycleData('overview', other)).toBe(other);
  });
});
